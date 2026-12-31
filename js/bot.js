// Бот: альфа-бета пошук з ітеративним поглибленням.
// Рівні налаштовуються тут: depth = глибина, ms = ліміт часу, noise = випадковість у сотих пішака.
function createBot(engine) {
  const { from, to, promo, uci } = engine;
  const LEVELS = {
    1: { depth: 1, ms: 300, noise: 140 },
    2: { depth: 3, ms: 900, noise: 30 },
    3: { depth: 30, ms: 1500, noise: 0 },
  };
  const VALUE = [0, 100, 320, 335, 500, 950, 0];
  const MATE = 30000, INF = 32000;
  const STOP = { stop: true };

  // Бонуси за клітинку, з погляду білих, верхній рядок = 8-ма горизонталь
  const T = [
    null,
    [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
  ];
  const center = s => Math.abs((s & 7) * 2 - 7) + Math.abs((s >> 4) * 2 - 7);

  function evaluate(pos) {
    const b = pos.b;
    let score = 0, force = [0, 0];
    const bishops = [0, 0], pawns = [new Int8Array(8), new Int8Array(8)];
    const far = [new Int8Array(8).fill(-1), new Int8Array(8).fill(-1)]; // найдальший пішак на вертикалі
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s];
      if (!p) continue;
      const side = p > 0 ? 1 : -1, c = p > 0 ? 0 : 1, k = p * side, file = s & 7;
      if (k === 6) continue;
      const row = p > 0 ? 7 - (s >> 4) : s >> 4;
      score += side * (VALUE[k] + T[k][row * 8 + file]);
      if (k === 1) { pawns[c][file]++; far[c][file] = Math.max(far[c][file], 7 - row); }
      else force[c] += VALUE[k];
      if (k === 3) bishops[c]++;
    }
    for (let c = 0; c < 2; c++) {
      const side = c ? -1 : 1, e = 1 - c;
      if (bishops[c] > 1) score += side * 30;
      for (let f = 0; f < 8; f++) {
        if (!pawns[c][f]) continue;
        if (pawns[c][f] > 1) score -= side * 15 * (pawns[c][f] - 1);
        if (!(f && pawns[c][f - 1]) && !(f < 7 && pawns[c][f + 1])) score -= side * 12;
        // Прохідний: попереду на трьох вертикалях немає чужих пішаків
        let passed = true;
        for (let g = Math.max(0, f - 1); g <= Math.min(7, f + 1); g++) {
          for (let r = far[c][f] + 1; r < 7; r++) {
            if (b[(c ? 7 - r : r) * 16 + g] === -side) passed = false;
          }
        }
        if (passed) score += side * far[c][f] * far[c][f] * 3;
      }
      const king = pos.kings[c];
      if (force[e] > 1400) {
        score += side * T[6][(c ? king >> 4 : 7 - (king >> 4)) * 8 + (king & 7)];
      } else {
        score -= side * center(king) * 3;
      }
    }
    // Виграшний ендшпіль: тіснимо чужого короля до краю
    if (Math.min(...force) === 0 && Math.max(...force) >= 500) {
      const side = force[0] > force[1] ? 1 : -1;
      const [w, l] = side > 0 ? pos.kings : [pos.kings[1], pos.kings[0]];
      const dist = Math.max(Math.abs((w & 7) - (l & 7)), Math.abs((w >> 4) - (l >> 4)));
      score += side * (center(l) * 8 - dist * 6);
    }
    return score * pos.turn + 8;
  }

  function search(pos, { depth: maxDepth, ms, noise }) {
    const end = Date.now() + ms, base = pos.stack.length;
    const tt = new Map(), history = new Int32Array(128 * 128);
    const killers = Array.from({ length: 128 }, () => [0, 0]);
    let nodes = 0;
    const tick = () => { if (!(++nodes & 511) && Date.now() > end) throw STOP; };

    const order = (moves, hash, ply) => {
      const b = pos.b, k = killers[ply];
      const rank = m => {
        if (m === hash) return 1e9;
        const v = Math.abs(b[to(m)]);
        if (v || promo(m)) return 1e8 + (VALUE[v] + VALUE[promo(m)]) * 10 - Math.abs(b[from(m)]);
        if (m === k[0]) return 9e7;
        if (m === k[1]) return 8e7;
        return history[from(m) * 128 + to(m)];
      };
      return moves.map(m => [rank(m), m]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
    };

    const quiet = (alpha, beta, ply) => {
      tick();
      const stand = evaluate(pos);
      if (stand >= beta || ply > 100) return stand;
      let best = stand;
      alpha = Math.max(alpha, stand);
      for (const m of order(pos.gen(true), 0, ply)) {
        if (stand + VALUE[Math.abs(pos.b[to(m)])] + VALUE[promo(m)] + 200 < alpha) continue;
        if (!pos.make(m)) continue;
        const v = -quiet(-beta, -alpha, ply + 1);
        pos.unmake();
        if (v > best) best = v;
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      return best;
    };

    const walk = (depth, alpha, beta, ply, canNull) => {
      tick();
      if (pos.half >= 100 || pos.repeats() > 1 || pos.deadDraw()) {
        // Мат на сотому півході важливіший за правило 50 ходів
        if (!(pos.half >= 100 && pos.inCheck() && !pos.legal().length)) return 0;
      }
      const check = pos.inCheck();
      if (check) depth++;
      if (depth <= 0 || ply > 90) return quiet(alpha, beta, ply);
      const key = pos.key, hit = tt.get(key);
      if (hit && hit.depth >= depth) {
        const v = hit.v > MATE - 200 ? hit.v - ply : hit.v < 200 - MATE ? hit.v + ply : hit.v;
        if (hit.type === 0 || (hit.type === 1 && v >= beta) || (hit.type === 2 && v <= alpha)) return v;
      }
      if (canNull && !check && depth > 2 && beta < MATE - 200) {
        let heavy = false;
        for (let s = 0; s < 120 && !heavy; s++) if (!(s & 0x88) && pos.b[s] * pos.turn > 1 && pos.b[s] * pos.turn < 6) heavy = true;
        if (heavy) {
          pos.makeNull();
          const v = -walk(depth - 3, -beta, -beta + 1, ply + 1, false);
          pos.unmake();
          if (v >= beta) return beta;
        }
      }
      let best = -INF, move = 0, n = 0;
      const first = alpha;
      for (const m of order(pos.gen(), hit ? hit.m : 0, ply)) {
        const calm = !pos.b[to(m)] && !promo(m);
        if (!pos.make(m)) continue;
        n++;
        let v;
        if (n === 1) v = -walk(depth - 1, -beta, -alpha, ply + 1, true);
        else {
          const cut = calm && !check && depth > 2 && n > 4 ? 1 : 0;
          v = -walk(depth - 1 - cut, -alpha - 1, -alpha, ply + 1, true);
          if (v > alpha && (cut || v < beta)) v = -walk(depth - 1, -beta, -alpha, ply + 1, true);
        }
        pos.unmake();
        if (v > best) { best = v; move = m; }
        if (v > alpha) alpha = v;
        if (alpha >= beta) {
          if (calm) {
            if (killers[ply][0] !== m) killers[ply] = [m, killers[ply][0]];
            history[from(m) * 128 + to(m)] += depth * depth;
          }
          break;
        }
      }
      if (!n) return check ? ply - MATE : 0;
      if (tt.size > 400000) tt.clear();
      const v = best > MATE - 200 ? best + ply : best < 200 - MATE ? best - ply : best;
      tt.set(key, { depth, v, m: move, type: best >= beta ? 1 : best <= first ? 2 : 0 });
      return best;
    };

    let root = pos.legal().map(m => ({ m, v: 0 }));
    if (!root.length) return null;
    let done = 0;
    try {
      for (let d = 1; d <= maxDepth; d++) {
        let alpha = -INF;
        const next = [];
        for (const { m } of root) {
          pos.make(m);
          // Із шумом потрібні точні оцінки всіх ходів, тому вікно не звужуємо
          let v = noise || !next.length ? -walk(d - 1, -INF, INF, 1, true) : -walk(d - 1, -alpha - 1, -alpha, 1, true);
          if (!noise && next.length && v > alpha) v = -walk(d - 1, -INF, -alpha, 1, true);
          pos.unmake();
          next.push({ m, v });
          if (v > alpha) {
            alpha = v;
            // Перерваний пошук теж корисний, якщо перевірено попередній найкращий хід
            if (!noise) root = [{ m, v }, ...root.filter(x => x.m !== m)];
          }
        }
        if (noise) root = next.sort((x, y) => y.v - x.v);
        done = d;
        if (Math.abs(alpha) > MATE - 200) break;
      }
    } catch (e) {
      if (e !== STOP) throw e;
      while (pos.stack.length > base) pos.unmake();
    }
    let pick = root[0];
    if (noise && Math.abs(pick.v) < MATE - 200) {
      let top = -Infinity;
      for (const x of root) {
        const v = x.v + (Math.random() - 0.5) * 2 * noise;
        if (v > top) { top = v; pick = x; }
      }
    }
    return { move: uci(pick.m), score: pick.v, depth: done, nodes };
  }

  // moves = усі ходи партії, щоб бот бачив повторення позицій
  function think(moves, level, ms) {
    const pos = new engine.Position();
    for (const m of moves) pos.play(m);
    const opt = LEVELS[level];
    return search(pos, { ...opt, ms: Math.min(opt.ms, ms || opt.ms) });
  }

  return { think, search, evaluate, LEVELS };
}

if (typeof module !== 'undefined') module.exports = createBot;
