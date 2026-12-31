// Правила шахів. Жодної залежності від інтерфейсу: цей файл працює в браузері,
// у воркері бота та в Node (тести).
// Дошка N x N, клітинка = горизонталь * W + вертикаль, a1 = 0. W удвічі більше за степінь двійки,
// куди вміщається N, тож off() ловить вихід за край без меж циклу; для 8x8 це відома схема 0x88.
// Фігури: 1 пішак, 2 кінь, 3 слон, 4 тура, 5 ферзь, 6 король; чорні зі знаком мінус.
// Лише в супер грі: 7 елітний пішак, 8 списоносець, 9 брамець.
function createEngine(variant = 'classic') {
  // Режими гри. rooks = вертикалі тур для короткої та довгої рокіровки,
  // step = найдовший перший хід пішака, quiet = півходи без взяття до нічиєї.
  const VARIANTS = {
    classic: {
      size: 8, king: 4, rooks: [7, 0], step: 2, quiet: 100,
      start: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      promos: [5, 4, 3, 2], extra: false,
    },
    super: {
      size: 12, king: 6, rooks: [11, 0], step: 3, quiet: 150,
      start: 'rgsnbqkbnsgr/peeppppppeep/12/12/12/12/12/12/12/12/PEEPPPPPPEEP/RGSNBQKBNSGR w KQkq - 0 1',
      promos: [5, 9, 4, 3, 8, 2], extra: true,
    },
  };
  const { size: N, king: KING, rooks: ROOKS, step: STEP, quiet: QUIET, start: START, promos: PROMOS, extra: EXTRA } = VARIANTS[variant];
  const P = N > 8 ? 16 : 8, W = 2 * P, S = W * N, FILE = P - 1, SH = Math.log2(W);
  const OFF = P | (W * P), PAD = (P - N) * (W + 1);
  const off = s => ((s | (s + PAD)) & OFF) !== 0;
  const LETTERS = '.pnbrqkesg';
  const KNIGHT = [2 * W + 1, 2 * W - 1, W + 2, W - 2, -2 * W - 1, 1 - 2 * W, -W - 2, 2 - W];
  const DIAG = [W + 1, W - 1, -W - 1, 1 - W];
  const LINE = [W, 1, -W, -1];
  const ALL = [...DIAG, ...LINE];
  // Списоносець стрибає рівно на 2 клітинки прямо або по діагоналі
  const SPEAR = ALL.map(d => 2 * d);
  // Брамець: 1 або 2 клітинки вбік і водночас 1 або 2 вперед чи назад, теж стрибком
  const GATE = [...DIAG, ...DIAG.map(d => 2 * d), ...KNIGHT];
  // Елітний пішак: вперед і вперед навскіс ходить та б'є, вбік лише ходить
  const ELITE = [W - 1, W, W + 1];
  const STEPS = [null, null, KNIGHT, DIAG, LINE, ALL, ALL, null, SPEAR, GATE];
  const EP = 1, CASTLE = 2, DOUBLE = 3;

  // Права на рокіровку: 1 K, 2 Q, 4 k, 8 q
  const MASK = new Uint8Array(S).fill(15);
  const TOP = S - W;
  MASK[KING] = 12; MASK[ROOKS[0]] = 14; MASK[ROOKS[1]] = 13;
  MASK[TOP + KING] = 3; MASK[TOP + ROOKS[0]] = 11; MASK[TOP + ROOKS[1]] = 7;

  // Хеш Зобриста з фіксованим зерном, щоб результати відтворювались
  let seed = 20261231;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) | 0;
  };
  const table = n => Int32Array.from({ length: n }, rnd);
  const Z1 = table(19 * S), Z2 = table(19 * S);
  const C1 = table(16), C2 = table(16), E1 = table(S), E2 = table(S);
  const T1 = rnd(), T2 = rnd();

  const name = s => 'abcdefghijkl'[s & FILE] + ((s >> SH) + 1);
  const square = n => (n.slice(1) - 1) * W + n.charCodeAt(0) - 97;
  // Хід в одному числі: звідки 10 біт, куди 10 біт, перетворення 4 біти, вид ходу
  const pack = (f, t, p = 0, fl = 0) => f | (t << 10) | (p << 20) | (fl << 24);
  const from = m => m & 1023;
  const to = m => (m >> 10) & 1023;
  const promo = m => (m >> 20) & 15;
  const flag = m => m >> 24;
  const uci = m => name(from(m)) + name(to(m)) + (promo(m) ? LETTERS[promo(m)] : '');

  class Position {
    constructor(fen = START) {
      this.b = new Int8Array(S);
      this.load(fen);
    }

    load(fen) {
      const [rows, turn, castle, ep, half, full] = fen.split(' ');
      this.b.fill(0);
      this.kings = [0, 0];
      rows.split('/').forEach((row, i) => {
        let s = (N - 1 - i) * W;
        for (const c of row.match(/\d+|\D/g)) {
          if (+c) { s += +c; continue; }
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
      for (let s = 0; s < S; s++) if (!off(s) && this.b[s]) this.toggle(this.b[s], s);
      if (this.turn < 0) { this.h1 ^= T1; this.h2 ^= T2; }
      this.toggleState();
      return this;
    }

    fen() {
      let out = '';
      for (let r = N - 1; r >= 0; r--) {
        let gap = 0;
        for (let f = 0; f < N; f++) {
          const p = this.b[r * W + f];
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
      const i = (p + 9) * S + s;
      this.h1 ^= Z1[i]; this.h2 ^= Z2[i];
    }

    // Клітинки, які пішак щойно перескочив: там його можна взяти на проході.
    // ep = перша з них, решта тягнеться до самого пішака
    passed() {
      const out = [];
      if (this.ep >= 0) for (let s = this.ep; !off(s) && !this.b[s]; s -= W * this.turn) out.push(s);
      return out;
    }

    // Взяття на проході входить у хеш, лише коли є пішак, який може бити
    toggleState() {
      this.h1 ^= C1[this.castle]; this.h2 ^= C2[this.castle];
      if (this.ep < 0) return;
      const can = this.passed().some(t => [-1, 1].some(d => {
        const s = t - W * this.turn + d;
        return !off(s) && this.b[s] === this.turn;
      }));
      if (can) { this.h1 ^= E1[this.ep]; this.h2 ^= E2[this.ep]; }
    }

    get key() { return (this.h1 >>> 0) * 2097152 + (this.h2 >>> 11); }

    attacked(s, side) {
      const b = this.b;
      for (const d of [W - 1, W + 1]) {
        const q = s - d * side;
        if (!off(q) && b[q] === side) return true;
      }
      if (EXTRA) {
        for (const d of ELITE) {
          const q = s - d * side;
          if (!off(q) && b[q] === 7 * side) return true;
        }
        for (const d of SPEAR) if (!off(s + d) && b[s + d] === 8 * side) return true;
        for (const d of GATE) if (!off(s + d) && b[s + d] === 9 * side) return true;
      }
      for (let i = 0; i < 8; i++) {
        let q = s + KNIGHT[i];
        if (!off(q) && b[q] === 2 * side) return true;
        const d = ALL[i], slider = i < 4 ? 3 : 4;
        q = s + d;
        if (!off(q) && b[q] === 6 * side) return true;
        while (!off(q)) {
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
      const end = me > 0 ? N - 1 : 0, home = me > 0 ? 1 : N - 2, passed = this.passed();
      const pawn = (f, t, fl) => {
        if (t >> SH === end) for (const p of PROMOS) out.push(pack(f, t, p));
        else out.push(pack(f, t, 0, fl));
      };
      for (let s = 0; s < S; s++) {
        if (off(s)) { s += W - N - 1; continue; }
        const p = b[s] * me;
        if (p <= 0) continue;
        if (p === 1) {
          const one = s + W * me;
          if (!off(one) && !b[one]) {
            if (!loud || one >> SH === end) pawn(s, one, 0);
            if (!loud && s >> SH === home) {
              for (let k = 2, t = one + W * me; k <= STEP && !b[t]; k++, t += W * me) pawn(s, t, DOUBLE);
            }
          }
          for (const t of [one - 1, one + 1]) {
            if (off(t)) continue;
            if (b[t] * me < 0) pawn(s, t, 0);
            else if (passed.length && passed.includes(t)) pawn(s, t, EP);
          }
          continue;
        }
        if (p === 7) {
          for (const d of ELITE) {
            const t = s + d * me;
            if (off(t) || b[t] * me > 0) continue;
            if (!loud || b[t] || t >> SH === end) pawn(s, t, 0);
          }
          if (!loud) for (const t of [s - 1, s + 1]) if (!off(t) && !b[t]) out.push(pack(s, t));
          continue;
        }
        const dirs = STEPS[p];
        const slides = p > 2 && p < 6;
        for (const d of dirs) {
          for (let t = s + d; !off(t); t += d) {
            const v = b[t] * me;
            if (v > 0) break;
            if (v < 0 || !loud) out.push(pack(s, t));
            if (v < 0 || !slides) break;
          }
        }
        if (p === 6 && !loud) {
          const rights = me > 0 ? this.castle : this.castle >> 2;
          if (rights && !this.attacked(s, -me)) {
            // Король іде на дві клітинки до тури, тура стає за ним
            for (const i of [0, 1]) {
              if (!(rights & (1 << i))) continue;
              const d = i ? -1 : 1, rook = s - KING + ROOKS[i];
              let free = !this.attacked(s + d, -me);
              for (let q = s + d; q !== rook; q += d) if (b[q]) free = false;
              if (free) out.push(pack(s, s + 2 * d, 0, CASTLE));
            }
          }
        }
      }
      return out;
    }

    // Робить хід. Повертає false (і відкочує), якщо власний король під шахом
    make(m) {
      const b = this.b, me = this.turn, f = from(m), t = to(m), fl = flag(m), p = b[f];
      let capSq = t;
      if (fl === EP) do capSq -= W * me; while (!b[capSq]);
      const cap = b[capSq];
      this.stack.push({ m, p, cap, capSq, castle: this.castle, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2, key: this.key });
      this.toggleState();
      if (cap) { this.toggle(cap, capSq); b[capSq] = 0; }
      const placed = promo(m) ? promo(m) * me : p;
      this.toggle(p, f); this.toggle(placed, t);
      b[f] = 0; b[t] = placed;
      if (p * me === 6) this.kings[me > 0 ? 0 : 1] = t;
      if (fl === CASTLE) {
        const [rf, rt] = t > f ? [f - KING + ROOKS[0], f + 1] : [f - KING + ROOKS[1], f - 1];
        b[rf] = 0; b[rt] = 4 * me;
        this.toggle(4 * me, rf); this.toggle(4 * me, rt);
      }
      this.castle &= MASK[f] & MASK[t];
      this.ep = fl === DOUBLE ? f + W * me : -1;
      // Крок елітного пішака вбік можна повторити назад, тому лічильник він не скидає
      const forward = p === me || (p === 7 * me && f >> SH !== t >> SH);
      this.half = forward || cap ? 0 : this.half + 1;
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
      const p = u.p;
      b[t] = 0; b[f] = p;
      if (u.cap) b[u.capSq] = u.cap;
      if (p * me === 6) this.kings[me > 0 ? 0 : 1] = f;
      if (fl === CASTLE) {
        const [rf, rt] = t > f ? [f - KING + ROOKS[0], f + 1] : [f - KING + ROOKS[1], f - 1];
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
      for (let s = 0; s < S; s++) {
        if (off(s)) continue;
        const p = Math.abs(this.b[s]);
        // Брамець сам ставить мат королю в кутку, списоносець ні
        if (p && ![2, 3, 6, 8].includes(p)) return false;
        if (p === 2 || p === 8) knights++;
        if (p === 3) ((s >> SH) + s) & 1 ? light++ : dark++;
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
      if (this.half >= QUIET) return { winner: 0, reason: 'fifty' };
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
            if (twins.every(x => (from(x) & FILE) !== (f & FILE))) out += name(f)[0];
            else if (twins.every(x => from(x) >> SH !== f >> SH)) out += name(f).slice(1);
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

  return { variant, PROMOS, N, W, S, off, FILE, SH, QUIET, Position, START, LETTERS, name, square, from, to, promo, flag, uci };
}

if (typeof module !== 'undefined') module.exports = createEngine;
