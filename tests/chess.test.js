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

// --- Супер гра 16x16 ---
const big = require('../js/engine.js')('super');
const bigBot = require('../js/bot.js')(big);
const empty = n => Array(n).fill('16').join('/');

test('16x16: початкова позиція', () => {
  const p = new big.Position();
  assert.equal(p.fen(), big.START);
  assert.equal(p.legal().length, 16 * 4 + 4 * 2);
  assert.equal(big.name(big.square('p16')), 'p16');
  // Розстановка дзеркальна, у кожного по 32 фігури та один король
  assert.equal(p.b.filter(x => x > 0).length, 32);
  assert.equal(p.b.filter(x => x === 6).length, 1);
});
test('16x16: взяття на проході будь-де на шляху пішака', () => {
  // Чорний пішак g15 проходить g14, g13, g12 і стає на g11
  for (const [rank, target] of [[13, 'g14'], [12, 'g13'], [11, 'g12']]) {
    const rows = Array(16).fill('16');
    rows[0] = '15k'; rows[1] = '6p9'; rows[16 - rank] = '5P10'; rows[15] = 'K15';
    const p = new big.Position(rows.join('/') + ' b - - 0 1');
    const before = p.fen();
    assert.ok(p.play('g15g11'));
    assert.ok(p.play('f' + rank + target), target);
    assert.equal(p.b[big.square('g11')], 0);
    assert.equal(p.key, new big.Position(p.fen()).key);
    p.unmake(); p.unmake();
    assert.equal(p.fen(), before);
  }
});
test('16x16: рокіровка в обидва боки', () => {
  const fen = `3r4k3r3/${empty(14)}/3R4K3R3 w KQkq - 0 1`;
  const p = new big.Position(fen);
  assert.equal(p.san(p.find('i1k1')), 'O-O');
  p.play('i1k1');
  assert.equal(p.b[big.square('j1')], 4);
  p.play('i16g16');
  assert.equal(p.b[big.square('h16')], -4);
  assert.equal(p.castle, 0);
  p.unmake(); p.unmake();
  assert.equal(p.fen(), fen);
});
test('16x16: перетворення на 16-й горизонталі', () => {
  const p = new big.Position(`16/P14k/${empty(13)}/K15 w - - 0 1`);
  assert.equal(p.san(p.find('a15a16q')), 'a16=Q');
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
test('16x16: складний бот перемагає легкого', () => {
  const moves = [], p = new big.Position();
  while (!p.result() && moves.length < 400) {
    const r = bigBot.think(moves, p.turn > 0 ? 3 : 1, 60);
    assert.ok(p.play(r.move));
    moves.push(r.move);
  }
  assert.equal(p.result()?.winner, 1, p.fen());
});
