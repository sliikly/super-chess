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
