const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../js/engine.js')();
const bot = require('../js/bot.js')(engine);
const { Position } = engine;

const perft = (p, d) => {
  if (!d) return 1;
  let n = 0;
  for (const m of p.gen()) if (p.make(m)) { n += perft(p, d - 1); p.unmake(); }
  return n;
};
const play = (moves, fen) => {
  const p = new Position(fen);
  for (const m of moves.split(' ')) assert.ok(p.play(m), 'нелегальний хід ' + m);
  return p;
};

// Загальновідомі еталонні кількості позицій
for (const [fen, depth, nodes] of [
  [engine.START, 4, 197281],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422333],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
]) {
  test(`perft ${depth}: ${fen}`, () => {
    const p = new Position(fen);
    const key = p.key;
    assert.equal(perft(p, depth), nodes);
    assert.equal(p.fen(), fen);
    assert.equal(p.key, key);
  });
}

test('хеш після ходів збігається з хешем із FEN', () => {
  const p = play('e2e4 g8f6 e4e5 d7d5 e5d6 e7d6 g1f3 f8e7 f1e2 e8g8 e1g1');
  assert.equal(p.key, new Position(p.fen()).key);
});
test('дитячий мат', () => {
  const p = play('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7');
  assert.deepEqual(p.result(), { winner: 1, reason: 'mate' });
});
test('пат', () => assert.equal(new Position('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').result().reason, 'stalemate'));
test('триразове повторення', () => {
  const p = play('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1');
  assert.equal(p.result(), null);
  p.play('f6g8');
  assert.equal(p.result().reason, 'repetition');
});
test('правило 50 ходів', () => {
  const p = new Position('8/8/4k3/8/8/4K3/7R/8 w - - 99 90');
  assert.equal(p.result(), null);
  p.play('h2h3');
  assert.equal(p.result().reason, 'fifty');
});
test('недостатньо фігур', () => {
  const dead = f => new Position(f + ' w - - 0 1').deadDraw();
  assert.ok(dead('8/8/4k3/8/8/4K3/8/8'));
  assert.ok(dead('8/8/4k3/8/8/4KN2/8/8'));
  assert.ok(!dead('8/8/4k3/8/8/4KNN1/8/8'));
  assert.ok(!dead('8/8/4k3/8/8/4KBB1/8/8'));
  assert.ok(!dead('8/8/4k3/8/8/4KP2/8/8'));
});
test('запис ходів', () => {
  const san = (fen, m) => { const p = new Position(fen); return p.san(p.find(m)); };
  assert.equal(san('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1c1'), 'O-O-O');
  assert.equal(san('4k3/8/8/8/8/8/4K3/R6R w - - 0 1', 'a1d1'), 'Rad1');
  assert.equal(san('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7a8n'), 'a8=N');
  assert.equal(san('6k1/5ppp/8/8/8/8/8/K6R w - - 0 1', 'h1h7'), 'Rxh7');
  assert.equal(san('6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', 'e1e8'), 'Re8#');
  assert.equal(san('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6'), 'exd6');
});
test('бот знаходить мат', () => {
  const best = (fen, l) => bot.search(new Position(fen), bot.LEVELS[l]).move;
  for (const l of [1, 2, 3]) assert.equal(best('6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', l), 'e1e8');
  // Мат у два ходи
  const r = bot.search(new Position('kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1'), bot.LEVELS[3]);
  assert.equal(r.move, 'a1a6');
  assert.ok(r.score > 29000);
});
test('складний бот перемагає легкого', () => {
  const moves = [], p = new Position();
  while (!p.result() && moves.length < 160) {
    const r = bot.think(moves, p.turn > 0 ? 3 : 1, 60);
    assert.ok(p.play(r.move));
    moves.push(r.move);
  }
  assert.equal(p.result()?.winner, 1);
});

// --- Супер гра 12x12 ---
const big = require('../js/engine.js')('super');
const bigBot = require('../js/bot.js')(big);
const empty = n => Array(n).fill('12').join('/');

test('12x12: початкова позиція', () => {
  const p = new big.Position();
  assert.equal(p.fen(), big.START);
  // 8 пішаків по 3 ходи, 4 елітні, 2 коні, 2 списоносці, 2 брамці
  assert.equal(p.legal().length, 8 * 3 + (3 + 2) * 2 + 2 * 2 + 3 * 2 + 4 * 2);
  for (const [n, k] of [['b2', 7], ['c2', 7], ['j2', 7], ['k2', 7], ['c1', 8], ['j1', 8], ['b1', 9], ['k1', 9]]) {
    assert.equal(p.b[big.square(n)], k, n);
    assert.equal(p.b[big.square(n[0] + (13 - n.slice(1)))], -k, n);
  }
  assert.equal(big.name(big.square('l12')), 'l12');
  assert.equal(p.b.filter(x => x > 0).length, 24);
  assert.equal(p.b.filter(x => x === 6).length, 1);
});
test('12x12: ходи не виходять за край', () => {
  // Ферзь і кінь у кожному куті: кількість ходів рахується вручну
  for (const [rows, q] of [[`Q11/${empty(11)}`, 33], [`11Q/${empty(11)}`, 33], [`${empty(11)}/Q11`, 33], [`${empty(11)}/11Q`, 33],
    [`N11/${empty(11)}`, 2], [`11N/${empty(11)}`, 2], [`${empty(11)}/N11`, 2], [`${empty(11)}/11N`, 2]]) {
    assert.equal(new big.Position(rows + ' w - - 0 1').gen().length, q, rows);
  }
});
test('12x12: взяття на проході будь-де на шляху пішака', () => {
  // Чорний пішак g11 проходить g10, g9 і стає на g8
  for (const [rank, target] of [[9, 'g10'], [8, 'g9']]) {
    const rows = Array(12).fill('12');
    rows[0] = '11k'; rows[1] = '6p5'; rows[12 - rank] = '5P6'; rows[11] = 'K11';
    const p = new big.Position(rows.join('/') + ' b - - 0 1');
    const before = p.fen();
    assert.ok(p.play('g11g8'));
    assert.ok(p.play('f' + rank + target), target);
    assert.equal(p.b[big.square('g8')], 0);
    assert.equal(p.key, new big.Position(p.fen()).key);
    p.unmake(); p.unmake();
    assert.equal(p.fen(), before);
  }
});
test('12x12: рокіровка в обидва боки', () => {
  const fen = `r5k4r/${empty(10)}/R5K4R w KQkq - 0 1`;
  const p = new big.Position(fen);
  assert.equal(p.san(p.find('g1i1')), 'O-O');
  p.play('g1i1');
  assert.equal(p.b[big.square('h1')], 4);
  p.play('g12e12');
  assert.equal(p.b[big.square('f12')], -4);
  assert.equal(p.castle, 0);
  p.unmake(); p.unmake();
  assert.equal(p.fen(), fen);
});
test('12x12: перетворення на 12-й горизонталі', () => {
  const p = new big.Position(`12/P10k/${empty(9)}/K11 w - - 0 1`);
  assert.equal(p.san(p.find('a11a12q')), 'a12=Q');
});

// Клітинки, куди фігура з f6 може стати, коли на дошці крім неї лише чужі пішаки foes
const reach = (piece, foes = []) => {
  const p = new big.Position(`${empty(12)} w - - 0 1`);
  p.kings = [big.square('l1'), big.square('l12')];
  p.b[big.square('f6')] = piece * 1;
  if (piece < 0) p.turn = -1;
  for (const n of foes) p.b[big.square(n)] = piece > 0 ? -1 : 1;
  return p.gen().filter(m => big.from(m) === big.square('f6')).map(m => big.name(big.to(m))).sort();
};
const list = s => s.split(' ').sort();

test('елітний пішак: вперед, навскіс, убік; убік не б\'є', () => {
  assert.deepEqual(reach(7), list('e7 f7 g7 e6 g6'));
  assert.deepEqual(reach(-7), list('e5 f5 g5 e6 g6'));
  assert.deepEqual(reach(7, ['e7', 'f7', 'g7', 'e6', 'g6', 'e5']), list('e7 f7 g7'));
});
test('списоносець: рівно 2 клітинки в 8 напрямках, стрибком', () => {
  const all = list('d8 f8 h8 d6 h6 d4 f4 h4');
  assert.deepEqual(reach(8), all);
  assert.deepEqual(reach(8, ['e7', 'f7', 'g7', 'e6', 'g6', 'd8', 'h4']), all);
});
test('брамець: 16 клітинок із фото, стрибком', () => {
  const all = list('d8 e8 g8 h8 d7 e7 g7 h7 d5 e5 g5 h5 d4 e4 g4 h4');
  assert.deepEqual(reach(9), all);
  assert.deepEqual(reach(9, ['e7', 'g7', 'd8', 'f7', 'e6']), all);
});
test('шах від нових фігур збігається з їхніми ударами', () => {
  for (const k of [7, 8, 9, -7, -8, -9]) {
    const p = new big.Position(`${empty(12)} w - - 0 1`);
    p.b[big.square('f6')] = k;
    const hits = [];
    for (let s = 0; s < big.S; s++) if (!big.off(s) && p.attacked(s, Math.sign(k))) hits.push(big.name(s));
    const sideways = Math.abs(k) === 7 ? ['e6', 'g6'] : [];
    assert.deepEqual(hits.sort(), reach(k).filter(n => !sideways.includes(n)));
  }
});
test('елітний пішак перетворюється, відкат повертає саме його', () => {
  const fen = `12/1E9k/${empty(9)}/K11 w - - 0 1`;
  const p = new big.Position(fen);
  assert.deepEqual(p.legal().filter(m => big.name(big.to(m)) === 'c12').map(m => big.promo(m)), big.PROMOS);
  assert.equal(p.san(p.find('b11b12g')), 'Eb12=G');
  p.play('b11c12q');
  p.unmake();
  assert.equal(p.fen(), fen);
});
test('брамець сам ставить мат у кутку', () => {
  assert.deepEqual(new big.Position(`11K/${empty(8)}/2G9/12/k11 b - - 0 1`).result(), { winner: 1, reason: 'mate' });
});

test('випадкові партії: відкат, хеш і FEN узгоджені', () => {
  let seed = 7;
  const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  for (const e of [engine, big]) for (let g = 0; g < 15; g++) {
    const p = new e.Position(), fens = [];
    while (fens.length < 200) {
      const moves = p.legal();
      if (!moves.length) break;
      fens.push(p.fen());
      p.make(moves[rnd(moves.length)]);
      const q = new e.Position(p.fen());
      assert.equal(p.key, q.key);
      assert.deepEqual(p.kings, q.kings);
    }
    while (fens.length) { p.unmake(); assert.equal(p.fen(), fens.pop()); }
  }
});
test('12x12: складний бот перемагає легкого', () => {
  const moves = [], p = new big.Position();
  while (!p.result() && moves.length < 400) {
    const r = bigBot.think(moves, p.turn > 0 ? 3 : 1, 60);
    assert.ok(p.play(r.move));
    moves.push(r.move);
  }
  assert.equal(p.result()?.winner, 1, p.fen());
});
