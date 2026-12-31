// Правила шахів. Жодної залежності від інтерфейсу: цей файл працює в браузері,
// у воркері бота та в Node (тести).
// Клітинка = горизонталь * 16 + вертикаль (схема 0x88), a1 = 0, h8 = 119.
// Фігури: 1 пішак, 2 кінь, 3 слон, 4 тура, 5 ферзь, 6 король; чорні зі знаком мінус.
function createEngine() {
  const LETTERS = '.pnbrqk';
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const KNIGHT = [33, 31, 18, 14, -33, -31, -18, -14];
  const DIAG = [17, 15, -17, -15];
  const LINE = [16, 1, -16, -1];
  const ALL = [...DIAG, ...LINE];
  const EP = 1, CASTLE = 2, DOUBLE = 3;

  // Права на рокіровку: 1 K, 2 Q, 4 k, 8 q
  const MASK = new Uint8Array(128).fill(15);
  MASK[0] = 13; MASK[4] = 12; MASK[7] = 14;
  MASK[112] = 7; MASK[116] = 3; MASK[119] = 11;

  // Хеш Зобриста з фіксованим зерном, щоб результати відтворювались
  let seed = 20261231;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) | 0;
  };
  const table = n => Int32Array.from({ length: n }, rnd);
  const Z1 = table(13 * 128), Z2 = table(13 * 128);
  const C1 = table(16), C2 = table(16), E1 = table(128), E2 = table(128);
  const T1 = rnd(), T2 = rnd();

  const name = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
  const square = n => (n.charCodeAt(1) - 49) * 16 + n.charCodeAt(0) - 97;
  const from = m => m & 127;
  const to = m => (m >> 7) & 127;
  const promo = m => (m >> 14) & 7;
  const flag = m => (m >> 17) & 3;
  const uci = m => name(from(m)) + name(to(m)) + (promo(m) ? LETTERS[promo(m)] : '');

  class Position {
    constructor(fen = START) {
      this.b = new Int8Array(128);
      this.load(fen);
    }

    load(fen) {
      const [rows, turn, castle, ep, half, full] = fen.split(' ');
      this.b.fill(0);
      this.kings = [0, 0];
      rows.split('/').forEach((row, i) => {
        let s = (7 - i) * 16;
        for (const c of row) {
          if (c >= '1' && c <= '8') { s += +c; continue; }
          const t = LETTERS.indexOf(c.toLowerCase());
          const white = c !== c.toLowerCase();
          this.b[s] = white ? t : -t;
          if (t === 6) this.kings[white ? 0 : 1] = s;
          s++;
        }
      });
      this.turn = turn === 'b' ? -1 : 1;
      this.castle = [...'KQkq'].reduce((v, c, i) => v | ((castle || '').includes(c) ? 1 << i : 0), 0);
      this.ep = ep && ep !== '-' ? square(ep) : -1;
      this.half = +half || 0;
      this.full = +full || 1;
      this.stack = [];
      this.h1 = this.h2 = 0;
      for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.b[s]) this.toggle(this.b[s], s);
      if (this.turn < 0) { this.h1 ^= T1; this.h2 ^= T2; }
      this.toggleState();
      return this;
    }

    fen() {
      let out = '';
      for (let r = 7; r >= 0; r--) {
        let gap = 0;
        for (let f = 0; f < 8; f++) {
          const p = this.b[r * 16 + f];
          if (!p) { gap++; continue; }
          if (gap) { out += gap; gap = 0; }
          out += p > 0 ? LETTERS[p].toUpperCase() : LETTERS[-p];
        }
        if (gap) out += gap;
        if (r) out += '/';
      }
      const c = [...'KQkq'].filter((_, i) => this.castle & (1 << i)).join('') || '-';
      return `${out} ${this.turn > 0 ? 'w' : 'b'} ${c} ${this.ep < 0 ? '-' : name(this.ep)} ${this.half} ${this.full}`;
    }

    toggle(p, s) {
      const i = (p + 6) * 128 + s;
      this.h1 ^= Z1[i]; this.h2 ^= Z2[i];
    }

    // Взяття на проході входить у хеш, лише коли поруч є пішак, який може бити
    toggleState() {
      this.h1 ^= C1[this.castle]; this.h2 ^= C2[this.castle];
      if (this.ep >= 0) {
        const r = this.ep - 16 * this.turn;
        for (const s of [r - 1, r + 1]) {
          if (!(s & 0x88) && this.b[s] === this.turn) {
            this.h1 ^= E1[this.ep]; this.h2 ^= E2[this.ep];
            break;
          }
        }
      }
    }

    get key() { return (this.h1 >>> 0) * 2097152 + (this.h2 >>> 11); }

    attacked(s, side) {
      const b = this.b;
      for (const d of [15, 17]) {
        const q = s - d * side;
        if (!(q & 0x88) && b[q] === side) return true;
      }
      for (let i = 0; i < 8; i++) {
        let q = s + KNIGHT[i];
        if (!(q & 0x88) && b[q] === 2 * side) return true;
        const d = ALL[i], slider = i < 4 ? 3 : 4;
        q = s + d;
        if (!(q & 0x88) && b[q] === 6 * side) return true;
        while (!(q & 0x88)) {
          const p = b[q] * side;
          if (b[q]) {
            if (p === slider || p === 5) return true;
            break;
          }
          q += d;
        }
      }
      return false;
    }

    inCheck(side = this.turn) { return this.attacked(this.kings[side > 0 ? 0 : 1], -side); }

    // Псевдолегальні ходи; loud = лише взяття та перетворення
    gen(loud = false) {
      const out = [], b = this.b, me = this.turn;
      const pawn = (f, t, fl) => {
        if (t >> 4 === (me > 0 ? 7 : 0)) for (let p = 5; p > 1; p--) out.push(f | (t << 7) | (p << 14));
        else out.push(f | (t << 7) | (fl << 17));
      };
      for (let s = 0; s < 120; s++) {
        if (s & 0x88) { s += 7; continue; }
        const p = b[s] * me;
        if (p <= 0) continue;
        if (p === 1) {
          const one = s + 16 * me;
          if (!(one & 0x88) && !b[one]) {
            const last = one >> 4 === (me > 0 ? 7 : 0);
            if (!loud || last) pawn(s, one, 0);
            const two = one + 16 * me;
            if (!loud && s >> 4 === (me > 0 ? 1 : 6) && !b[two]) pawn(s, two, DOUBLE);
          }
          for (const t of [one - 1, one + 1]) {
            if (t & 0x88) continue;
            if (b[t] * me < 0) pawn(s, t, 0);
            else if (t === this.ep) pawn(s, t, EP);
          }
          continue;
        }
        const dirs = p === 2 ? KNIGHT : p === 3 ? DIAG : p === 4 ? LINE : ALL;
        const slides = p > 2 && p < 6;
        for (const d of dirs) {
          for (let t = s + d; !(t & 0x88); t += d) {
            const v = b[t] * me;
            if (v > 0) break;
            if (v < 0 || !loud) out.push(s | (t << 7));
            if (v < 0 || !slides) break;
          }
        }
        if (p === 6 && !loud) {
          const rights = me > 0 ? this.castle : this.castle >> 2;
          if (rights && !this.attacked(s, -me)) {
            if (rights & 1 && !b[s + 1] && !b[s + 2] && !this.attacked(s + 1, -me)) out.push(s | ((s + 2) << 7) | (CASTLE << 17));
            if (rights & 2 && !b[s - 1] && !b[s - 2] && !b[s - 3] && !this.attacked(s - 1, -me)) out.push(s | ((s - 2) << 7) | (CASTLE << 17));
          }
        }
      }
      return out;
    }

    // Робить хід. Повертає false (і відкочує), якщо власний король під шахом
    make(m) {
      const b = this.b, me = this.turn, f = from(m), t = to(m), fl = flag(m), p = b[f];
      const capSq = fl === EP ? t - 16 * me : t;
      const cap = b[capSq];
      this.stack.push({ m, cap, castle: this.castle, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2, key: this.key });
      this.toggleState();
      if (cap) { this.toggle(cap, capSq); b[capSq] = 0; }
      const placed = promo(m) ? promo(m) * me : p;
      this.toggle(p, f); this.toggle(placed, t);
      b[f] = 0; b[t] = placed;
      if (p * me === 6) this.kings[me > 0 ? 0 : 1] = t;
      if (fl === CASTLE) {
        const [rf, rt] = t > f ? [f + 3, f + 1] : [f - 4, f - 1];
        b[rf] = 0; b[rt] = 4 * me;
        this.toggle(4 * me, rf); this.toggle(4 * me, rt);
      }
      this.castle &= MASK[f] & MASK[t];
      this.ep = fl === DOUBLE ? f + 16 * me : -1;
      this.half = p * me === 1 || cap ? 0 : this.half + 1;
      if (me < 0) this.full++;
      this.turn = -me;
      this.h1 ^= T1; this.h2 ^= T2;
      this.toggleState();
      if (this.attacked(this.kings[me > 0 ? 0 : 1], -me)) { this.unmake(); return false; }
      return true;
    }

    makeNull() {
      this.stack.push({ m: 0, cap: 0, castle: this.castle, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2, key: this.key });
      this.toggleState();
      this.ep = -1;
      this.half++;
      if (this.turn < 0) this.full++;
      this.turn = -this.turn;
      this.h1 ^= T1; this.h2 ^= T2;
      this.toggleState();
    }

    unmake() {
      const u = this.stack.pop(), b = this.b, m = u.m;
      this.turn = -this.turn;
      const me = this.turn;
      if (me < 0) this.full--;
      this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.h1 = u.h1; this.h2 = u.h2;
      if (!m) return;
      const f = from(m), t = to(m), fl = flag(m);
      const p = promo(m) ? me : b[t];
      b[t] = 0; b[f] = p;
      if (u.cap) b[fl === EP ? t - 16 * me : t] = u.cap;
      if (p * me === 6) this.kings[me > 0 ? 0 : 1] = f;
      if (fl === CASTLE) {
        const [rf, rt] = t > f ? [f + 3, f + 1] : [f - 4, f - 1];
        b[rt] = 0; b[rf] = 4 * me;
      }
    }

    legal() {
      return this.gen().filter(m => this.make(m) && (this.unmake(), true));
    }

    find(text) { return this.legal().find(m => uci(m) === text); }

    play(text) {
      const m = this.find(text);
      return m !== undefined && this.make(m);
    }

    // Скільки разів поточна позиція вже траплялась, разом із поточною
    repeats() {
      const k = this.key;
      let n = 1;
      const stop = Math.max(0, this.stack.length - this.half);
      for (let i = this.stack.length - 2; i >= stop; i -= 2) if (this.stack[i].key === k) n++;
      return n;
    }

    // Обом сторонам бракує фігур для мату
    deadDraw() {
      let knights = 0, light = 0, dark = 0;
      for (let s = 0; s < 120; s++) {
        if (s & 0x88) continue;
        const p = Math.abs(this.b[s]);
        if (p === 1 || p === 4 || p === 5) return false;
        if (p === 2) knights++;
        if (p === 3) ((s >> 4) + s) & 1 ? light++ : dark++;
      }
      return knights ? knights === 1 && !light && !dark : !light || !dark;
    }

    // null, якщо гра триває; інакше { winner: 1 | -1 | 0, reason }
    result() {
      if (!this.legal().length) {
        return this.inCheck() ? { winner: -this.turn, reason: 'mate' } : { winner: 0, reason: 'stalemate' };
      }
      if (this.deadDraw()) return { winner: 0, reason: 'material' };
      if (this.repeats() >= 3) return { winner: 0, reason: 'repetition' };
      if (this.half >= 100) return { winner: 0, reason: 'fifty' };
      return null;
    }

    // Стандартний запис ходу, наприклад Nf3 або exd6
    san(m) {
      const f = from(m), t = to(m), p = Math.abs(this.b[f]);
      let out;
      if (flag(m) === CASTLE) out = t > f ? 'O-O' : 'O-O-O';
      else {
        const takes = this.b[t] || flag(m) === EP;
        if (p === 1) out = takes ? name(f)[0] : '';
        else {
          out = LETTERS[p].toUpperCase();
          const twins = this.legal().filter(x => to(x) === t && from(x) !== f && Math.abs(this.b[from(x)]) === p);
          if (twins.length) {
            if (twins.every(x => (from(x) & 7) !== (f & 7))) out += name(f)[0];
            else if (twins.every(x => from(x) >> 4 !== f >> 4)) out += name(f)[1];
            else out += name(f);
          }
        }
        out += (takes ? 'x' : '') + name(t);
        if (promo(m)) out += '=' + LETTERS[promo(m)].toUpperCase();
      }
      this.make(m);
      if (this.inCheck()) out += this.legal().length ? '+' : '#';
      this.unmake();
      return out;
    }
  }

  return { Position, START, LETTERS, name, square, from, to, promo, flag, uci };
}

if (typeof module !== 'undefined') module.exports = createEngine;
