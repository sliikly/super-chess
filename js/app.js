{
  const engines = { classic: createEngine('classic'), super: createEngine('super') };
  let engine = engines.classic;
  const { from, to, promo } = engine;
  const $ = id => document.getElementById(id);
  const KEYS = { classic: 'super-chess-1', super: 'super-chess-12b' };
  const TITLE = { classic: 'Звичайна гра', super: 'Супер гра' };
  const TIMES = { classic: [0, 5, 10, 15], super: [0, 10, 20, 30] };
  const LEVEL = { 1: 'легкий', 2: 'середній', 3: 'складний' };
  const REASON = {
    mate: 'мат', stalemate: 'пат', material: 'замало фігур для мату', repetition: 'позиція повторилась тричі',
    fifty: 'надто довго без взяття й ходу пішаком', time: 'час вийшов', resign: 'суперник здався',
  };

  // Уся партія: налаштування, ходи та залишок часу після кожного ходу
  const fresh = o => ({ variant: 'classic', mode: 'bot', level: 2, side: 'w', pick: 'w', time: 0, ...o, moves: [], clocks: [], left: [o.time * 60000, o.time * 60000], over: null });
  let game = fresh({ time: 0 });
  let pos = new engine.Position(), sans = [];
  let playing = false; // false, поки відкрито меню
  let selected = -1, cursor = 4, flipped = false, view = null, tip = null, pending = null, busy = false, last = Date.now();

  // Кожен режим має власну збережену партію
  const saved = variant => {
    try {
      const g = JSON.parse(localStorage.getItem(KEYS[variant]));
      return g && Array.isArray(g.moves) ? { ...fresh({ time: 0 }), ...g, variant } : null;
    } catch { return null; }
  };
  const load = variant => {
    const g = saved(variant);
    if (!g) return false;
    const e = engines[variant], p = new e.Position(), s = [];
    for (const m of g.moves) {
      const x = p.find(m);
      if (x === undefined) return false;
      s.push(p.san(x));
      p.make(x);
    }
    engine = e; game = g; pos = p; sans = s;
    selected = -1; view = null; tip = null; pending = null;
    cursor = engine.square('e1');
    flipped = game.mode === 'bot' && game.side === 'b';
    return true;
  };
  const save = () => { try { localStorage.setItem(KEYS[game.variant], JSON.stringify(game)); } catch { /* гра триває без збереження */ } };

  // --- Бот у фоновому потоці. Blob дозволяє запускати гру просто з файлу index.html ---
  let worker = null, ask = 0;
  const callbacks = new Map();
  const startWorker = () => {
    const src = `const E=${createEngine},B=${createBot},bots={};onmessage=e=>{const d=e.data,b=bots[d.variant]||=B(E(d.variant));postMessage({id:d.id,r:b.think(d.moves,d.level,d.ms)})}`;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = e => { const f = callbacks.get(e.data.id); callbacks.delete(e.data.id); f?.(e.data.r); };
    return w;
  };
  const think = (level, ms, done) => {
    const id = ++ask, moves = [...game.moves], variant = game.variant;
    busy = true;
    const finish = r => { busy = false; done(r); };
    try {
      worker ||= startWorker();
      callbacks.set(id, finish);
      worker.onerror = () => { worker = null; if (callbacks.delete(id)) setTimeout(() => finish(createBot(engine).think(moves, level, ms))); };
      worker.postMessage({ id, variant, moves, level, ms });
    } catch {
      worker = null;
      callbacks.set(id, finish);
      setTimeout(() => { if (callbacks.delete(id)) finish(createBot(engine).think(moves, level, ms)); }, 50);
    }
  };
  const stopThinking = () => {
    busy = false;
    if (!callbacks.size) return;
    callbacks.clear();
    worker?.terminate();
    worker = null;
  };

  // --- Хід гри ---
  const mySide = () => (game.side === 'w' ? 1 : -1);
  const botTurn = () => game.mode === 'bot' && !game.over && pos.turn !== mySide();
  const canMove = () => playing && !game.over && view === null && !pending && !botTurn();
  const targets = s => (s < 0 ? [] : pos.legal().filter(m => from(m) === s));

  // Фігура суперника: у грі з ботом це завжди фігура бота, удвох це той, хто зараз не ходить
  const isFoe = s => s >= 0 && pos.b[s] * (game.mode === 'bot' ? mySide() : pos.turn) < 0;
  // Куди суперник міг би піти, якби ходив просто зараз
  const foeTargets = s => {
    if (pos.b[s] * pos.turn > 0) return targets(s);
    pos.makeNull();
    const out = targets(s);
    pos.unmake();
    return out;
  };

  const commit = (m, slide = true) => {
    spend();
    if (game.over) return;
    game.clocks.push([...game.left]);
    game.moves.push(engine.uci(m));
    sans.push(pos.san(m));
    pos.make(m);
    selected = -1; tip = null; view = null; pending = null;
    game.over = pos.result();
    save();
    render();
    if (slide) animate(from(m), to(m));
    follow(to(m));
    playBot();
  };

  const playBot = () => {
    if (!playing || !botTurn() || busy) return;
    const began = Date.now();
    const left = game.time ? game.left[pos.turn > 0 ? 0 : 1] / 30 : 0;
    think(game.level, left ? Math.max(30, left) : 0, r => {
      const go = () => { if (playing && botTurn() && ask === mine && !busy) commit(pos.find(r.move)); };
      setTimeout(go, Math.max(0, 450 - (Date.now() - began)));
    });
    const mine = ask;
  };

  const tryMove = (f, t) => {
    const found = targets(f).filter(m => to(m) === t);
    if (!found.length) return false;
    if (busy) stopThinking();
    if (promo(found[0])) { pending = found; render(); $('promo').querySelector('button').focus(); return true; }
    commit(found[0], !dragged);
    return true;
  };

  const press = s => {
    if (view !== null) { view = null; render(); return; }
    if (!playing || game.over || pending) return;
    const free = canMove();
    if (free && selected >= 0 && selected !== s && tryMove(selected, s)) return;
    const mine = free && pos.b[s] * pos.turn > 0;
    selected = selected !== s && (mine || isFoe(s)) ? s : -1;
    render();
  };

  const begin = o => {
    stopThinking();
    const side = o.pick === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : o.pick;
    game = fresh({ ...o, side });
    engine = engines[game.variant];
    pos = new engine.Position(); sans = [];
    cursor = engine.square('e1');
    selected = -1; view = null; tip = null; pending = null;
    flipped = game.mode === 'bot' && side === 'b';
    last = Date.now();
    save(); open();
  };

  const undo = () => {
    stopThinking();
    pending = null;
    let n = 1;
    if (game.mode === 'bot' && pos.turn === mySide()) n = 2;
    for (; n > 0 && game.moves.length; n--) {
      game.moves.pop(); sans.pop(); pos.unmake();
      game.left = game.clocks.pop();
    }
    game.over = null; selected = -1; view = null; tip = null; last = Date.now();
    save(); render(); playBot();
  };

  // --- Годинник: іде після першого ходу білих ---
  const spend = () => {
    const now = Date.now(), dt = now - last;
    last = now;
    if (!playing || !game.time || game.over || !game.moves.length) return;
    const i = pos.turn > 0 ? 0 : 1;
    game.left[i] = Math.max(0, game.left[i] - dt);
    if (game.left[i]) return;
    // За правилами нічия, якщо в суперника лишився тільки король
    const alone = !pos.b.some(p => p * -pos.turn > 0 && p * -pos.turn !== 6);
    game.over = alone ? { winner: 0, reason: 'material' } : { winner: -pos.turn, reason: 'time' };
    stopThinking(); pending = null; selected = -1;
    save(); render();
  };
  const clock = ms => {
    const s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };

  // --- Малювання ---
  const board = $('board');
  const order = () => {
    const out = [];
    const { N, W } = engine;
    for (let r = N - 1; r >= 0; r--) for (let f = 0; f < N; f++) out.push(r * W + f);
    return flipped ? out.reverse() : out;
  };
  const cell = s => board.querySelector(`[data-s="${s}"]`);

  const statusText = () => {
    if (view !== null) return 'Перегляд партії. Натисніть на дошку, щоб повернутися.';
    if (game.over) {
      const { winner, reason } = game.over;
      const why = REASON[reason];
      if (!winner) return `Нічия: ${why}.`;
      if (game.mode === 'bot') {
        if (winner === mySide()) return `Ви перемогли: ${why}!`;
        return reason === 'resign' ? 'Ви здалися. Переміг бот.' : `Переміг бот: ${why}.`;
      }
      return `Перемогли ${winner > 0 ? 'білі' : 'чорні'}: ${why}!`;
    }
    const check = pos.inCheck() ? 'Шах! ' : '';
    if (isFoe(selected)) {
      const who = `${PIECES[Math.abs(pos.b[selected])].title} ${engine.name(selected)}`;
      return check + (foeTargets(selected).length ? `Ходи суперника: ${who}.` : `Суперник: ${who} зараз не має ходів.`);
    }
    if (botTurn()) return check + 'Бот думає…';
    if (busy) return 'Шукаю підказку…';
    if (tip) return `Підказка: ${engine.name(from(tip))} – ${engine.name(to(tip))}.`;
    return check + (game.mode === 'bot' ? 'Ваш хід.' : `Хід ${pos.turn > 0 ? 'білих' : 'чорних'}.`);
  };

  const shown = () => {
    if (view === null) return pos;
    const p = new engine.Position();
    for (const m of game.moves.slice(0, view)) p.play(m);
    return p;
  };

  const player = (el, side, p) => {
    const WORTH = { 1: 1, 7: 2, 2: 3, 8: 3, 3: 3, 4: 5, 9: 6, 5: 9 };
    const count = (c, k, b = p.b) => b.reduce((n, x) => n + (x === c * k), 0);
    const first = new engine.Position().b;
    let took = '', lead = 0;
    for (const k of [1, 7, 2, 8, 3, 4, 9, 5]) {
      took += pieceSvg(-side * k).repeat(Math.max(0, count(1, k, first) - count(-side, k)));
      lead += WORTH[k] * (count(side, k) - count(-side, k));
    }
    const title = game.mode === 'duo' ? (side > 0 ? 'Білі' : 'Чорні') : side === mySide() ? 'Ви' : `Бот, ${LEVEL[game.level]}`;
    el.classList.toggle('on', !game.over && pos.turn === side);
    el.innerHTML = `<b>${title}</b><div class="took">${took}${lead > 0 ? `<span>+${lead}</span>` : ''}</div>${game.time ? `<time>${clock(game.left[side > 0 ? 0 : 1])}</time>` : ''}`;
  };

  const render = () => {
    const { N, SH, name, square } = engine;
    const p = shown(), live = view === null, free = canMove();
    const ply = live ? game.moves.length : view;
    const lastMove = ply ? game.moves[ply - 1] : null;
    const marks = lastMove ? lastMove.match(/[a-l]\d+/g).map(square) : [];
    const foe = live && isFoe(selected);
    const goals = new Set(live ? (foe ? foeTargets : targets)(selected).map(to) : []);
    const inCheck = p.inCheck() ? p.kings[p.turn > 0 ? 0 : 1] : -1;
    const focused = board.contains(document.activeElement);
    document.body.classList.toggle('super', game.variant === 'super');
    board.style.setProperty('--n', N);
    $('kind').textContent = TITLE[game.variant];
    board.innerHTML = order().map((s, i) => {
      const v = p.b[s], c = ['sq'];
      if (!((s + (s >> SH)) & 1)) c.push('dk');
      if (marks.includes(s)) c.push('last');
      if (s === selected) c.push('sel', ...(foe ? ['foe'] : []));
      if (s === inCheck) c.push('check');
      if (live && tip && (s === from(tip) || s === to(tip))) c.push('tip');
      if (free && v * p.turn > 0) c.push('mine');
      if (live && !game.over && isFoe(s)) c.push('look');
      if (goals.has(s)) c.push('go', ...(v ? ['hit'] : []), ...(foe ? ['foe'] : []));
      const label = name(s) + (v ? `, ${v > 0 ? 'білі' : 'чорні'}: ${PIECES[Math.abs(v)].title}` : '') + (goals.has(s) ? (foe ? ', сюди може піти суперник' : ', можна піти') : '');
      return `<button type="button" class="${c.join(' ')}" data-s="${s}" aria-label="${label}" tabindex="${s === cursor ? 0 : -1}">${i % N ? '' : `<i class="r">${(s >> SH) + 1}</i>`}${i < N * (N - 1) ? '' : `<i class="f">${name(s)[0]}</i>`}${v ? pieceSvg(v) : ''}</button>`;
    }).join('');
    if (focused) cell(cursor)?.focus();

    const down = flipped ? -1 : 1;
    player($('top'), -down, p);
    player($('bottom'), down, p);
    $('status').textContent = statusText();

    $('promo').hidden = !pending;
    if (pending) $('promo').innerHTML = pending.map(m => `<button type="button" data-m="${m}" aria-label="${PIECES[promo(m)].title}">${pieceSvg(promo(m) * pos.turn)}</button>`).join('');

    let rows = '';
    for (let i = 0; i < sans.length; i += 2) {
      const b = j => (sans[j] ? `<button type="button" data-ply="${j + 1}"${j + 1 === ply ? ' aria-current="true"' : ''}>${sans[j]}</button>` : '');
      rows += `<li><span>${i / 2 + 1}.</span>${b(i)}${b(i + 1)}</li>`;
    }
    $('moves').innerHTML = rows || '<p>Білі починають.</p>';
    const cur = $('moves').querySelector('[aria-current]');
    if (cur) {
      const list = $('moves');
      const y = cur.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (y < 0 || y > list.clientHeight - 40) list.scrollTop += y - list.clientHeight + 50;
    }

    const own = game.mode === 'bot' && game.side === 'b' ? 2 : 1;
    $('undo').disabled = game.moves.length < own;
    $('hint').disabled = !free || busy;
    $('resign').disabled = !!game.over || !game.moves.length;
    $('prev').disabled = !ply;
    $('next').disabled = live;
    $('copy').disabled = !game.moves.length;
  };

  // На вузькому екрані велика дошка гортається вбік: показуємо місце останнього ходу
  const follow = s => {
    const box = $('scroll'), el = cell(s);
    if (box.scrollWidth <= box.clientWidth) return;
    const x = el.offsetLeft - box.scrollLeft;
    if (x < 0 || x > box.clientWidth - el.offsetWidth) box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2, behavior: calm.matches ? 'auto' : 'smooth' });
  };

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const animate = (f, t) => {
    if (calm.matches) return;
    const a = cell(f).getBoundingClientRect(), el = cell(t), b = el.getBoundingClientRect();
    el.style.zIndex = 3;
    const run = el.querySelector('.piece').animate(
      [{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px)` }, { transform: 'none' }],
      { duration: 180, easing: 'ease-out' });
    run.onfinish = () => { el.style.zIndex = ''; };
  };

  // --- Керування ---
  let drag = null, dragged = false;
  const hitSquare = e => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.sq');

  board.addEventListener('pointerdown', e => {
    dragged = false;
    const el = e.target.closest('.sq');
    if (!el || e.button || !el.classList.contains('mine')) return;
    drag = { s: +el.dataset.s, x: e.clientX, y: e.clientY, ghost: null, id: e.pointerId };
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      dragged = true;
      // Клітинки перемальовуються, тож на дотик подію має тримати сама дошка
      board.setPointerCapture(e.pointerId);
      selected = drag.s;
      render();
      const el = cell(drag.s), size = el.offsetWidth;
      drag.ghost = el.querySelector('.piece').cloneNode(true);
      drag.ghost.classList.add('ghost');
      Object.assign(drag.ghost.style, { width: size + 'px', height: size + 'px' });
      el.classList.add('lift');
      document.body.append(drag.ghost);
    }
    const half = drag.ghost.clientWidth / 2;
    drag.ghost.style.left = e.clientX - half + 'px';
    drag.ghost.style.top = e.clientY - half + 'px';
  });
  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { s, ghost } = drag;
    drag = null;
    if (!ghost) return;
    ghost.remove();
    const el = e.type === 'pointerup' && hitSquare(e);
    if (!el || !canMove() || !tryMove(s, +el.dataset.s)) render();
    setTimeout(() => { dragged = false; });
  };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);

  board.addEventListener('click', e => {
    const el = e.target.closest('.sq');
    if (!el || dragged) return;
    cursor = +el.dataset.s;
    press(cursor);
  });
  board.addEventListener('keydown', e => {
    const step = { ArrowUp: engine.W, ArrowDown: -engine.W, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === 'Escape') { selected = -1; render(); }
    if (!step) return;
    e.preventDefault();
    const next = cursor + (flipped ? -step : step);
    if (engine.off(next)) return;
    cell(cursor).tabIndex = -1;
    cursor = next;
    cell(cursor).tabIndex = 0;
    cell(cursor).focus();
  });

  $('promo').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) commit(+b.dataset.m);
    else { pending = null; selected = -1; render(); }
  });
  $('undo').onclick = undo;
  $('flip').onclick = () => { flipped = !flipped; render(); };
  $('hint').onclick = () => {
    think(3, 700, r => { tip = pos.find(r.move); selected = -1; render(); });
    render();
  };
  $('resign').onclick = () => {
    stopThinking();
    game.over = { winner: game.mode === 'bot' ? -mySide() : -pos.turn, reason: 'resign' };
    pending = null; selected = -1;
    save(); render();
  };
  const show = ply => {
    selected = -1;
    view = ply >= game.moves.length ? null : Math.max(0, ply);
    render();
  };
  $('prev').onclick = () => show((view ?? game.moves.length) - 1);
  $('next').onclick = () => show(view + 1);
  $('moves').addEventListener('click', e => {
    const b = e.target.closest('[data-ply]');
    if (b) show(+b.dataset.ply);
  });
  $('copy').onclick = async () => {
    const w = game.over?.winner;
    const score = !game.over ? '*' : w > 0 ? '1-0' : w < 0 ? '0-1' : '1/2-1/2';
    const text = sans.map((s, i) => (i % 2 ? '' : i / 2 + 1 + '. ') + s).join(' ');
    let ok = true;
    try { await navigator.clipboard.writeText(`[Event "Super Chess"]\n${game.variant === 'super' ? '[Variant "Super Chess 12x12"]\n' : ''}[Result "${score}"]\n\n${text} ${score}`); } catch { ok = false; }
    $('copy').textContent = ok ? 'Скопійовано' : 'Браузер не дозволив';
    setTimeout(() => { $('copy').textContent = 'Копіювати партію'; }, 1600);
  };

  // --- Меню ---
  const mini = variant => {
    const { N, W, Position } = engines[variant], b = new Position().b;
    let out = `<rect width="${N}" height="${N}" fill="var(--light)"/>`;
    let dark = '', men = '';
    for (let r = 0; r < N; r++) for (let f = 0; f < N; f++) {
      const y = N - 1 - r, v = b[r * W + f];
      if (!((r + f) & 1)) dark += `M${f} ${y}h1v1h-1z`;
      if (v) men += `<use class="piece ${v > 0 ? 'w' : 'b'}" href="#p${Math.abs(v)}" x="${f + 0.03}" y="${y + 0.03}" width=".94" height=".94"/>`;
    }
    out += `<path d="${dark}" fill="var(--dark)"/>${men}`;
    return `<svg viewBox="0 0 ${N} ${N}" aria-hidden="true">${out}</svg>`;
  };
  for (const v of ['classic', 'super']) $('pic-' + v).innerHTML = mini(v);

  // Схеми ходів нових фігур беруться з самих правил, тож завжди їм відповідають
  $('newPieces').innerHTML = [7, 8, 9].map(k => {
    const { Position, square, from, to, off, N, W } = engines.super;
    const p = new Position(`${Array(N).fill(N).join('/')} w - - 0 1`), mid = square('f6');
    p.b[mid] = k;
    const goals = p.gen().filter(m => from(m) === mid).map(to);
    let out = '';
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      const s = mid - y * W + x, cx = x + 2.5, cy = y + 2.5;
      out += `<rect x="${x + 2}" y="${y + 2}" width="1" height="1" fill="var(--${(x + y) & 1 ? 'dark' : 'light'})"/>`;
      if (goals.includes(s)) out += `<circle cx="${cx}" cy="${cy}" r=".2" stroke="var(--plum)" stroke-width=".09" fill="${p.attacked(s, 1) ? 'var(--plum)' : 'none'}"/>`;
    }
    return `<figure><svg viewBox="0 0 5 5" aria-hidden="true">${out}<use class="piece w" href="#p${k}" x="2" y="2" width="1" height="1"/></svg><figcaption>${PIECES[k].title}</figcaption></figure>`;
  }).join('');

  const open = () => {
    playing = true;
    last = Date.now();
    $('menu').hidden = true;
    $('game').hidden = false;
    scrollTo(0, 0);
    render();
    // Велика дошка на телефоні відкривається на королях, а не на краю
    follow(pos.kings[flipped ? 1 : 0]);
    playBot();
  };
  // Поки відкрито меню, партія на паузі разом із годинником
  const menu = () => {
    if (playing) { spend(); save(); }
    playing = false;
    stopThinking();
    pending = null;
    for (const v of ['classic', 'super']) {
      const g = saved(v);
      $('resume-' + v).hidden = !g || !g.moves.length || !!g.over;
    }
    $('game').hidden = true;
    $('menu').hidden = false;
    document.body.classList.remove('super');
    scrollTo(0, 0);
  };
  $('menu').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.play) setup(b.dataset.play);
    else if (load(b.dataset.resume)) open();
    else setup(b.dataset.resume);
  });
  $('toMenu').onclick = menu;

  // --- Вікно нової гри ---
  const fill = box => {
    box.innerHTML = box.dataset.options.split(',').map(o => {
      const [v, t] = o.split(':'), id = box.dataset.name + '-' + v;
      return `<label for="${id}"><input type="radio" id="${id}" name="${box.dataset.name}" value="${v}"><span>${t}</span></label>`;
    }).join('');
  };
  document.querySelectorAll('.pick').forEach(fill);
  let chosen = 'classic';
  const setup = variant => {
    chosen = variant;
    const old = game.variant === variant ? game : saved(variant) || fresh({ time: 0 });
    const times = document.querySelector('[data-name=time]');
    times.dataset.options = TIMES[variant].map(t => `${t}:${t || 'Без часу'}`).join();
    fill(times);
    $('setupTitle').textContent = TITLE[variant];
    $('rules').hidden = variant !== 'super';
    const f = $('form').elements;
    f.mode.value = old.mode; f.level.value = old.level; f.side.value = old.pick; f.time.value = old.time;
    $('setup').showModal();
  };
  $('new').onclick = () => setup(game.variant);
  $('cancel').onclick = () => $('setup').close();
  $('form').addEventListener('submit', e => {
    e.preventDefault();
    const f = $('form').elements;
    $('setup').close();
    begin({ variant: chosen, mode: f.mode.value, level: +f.level.value, pick: f.side.value, time: +f.time.value });
  });

  setInterval(() => {
    if (!playing || !game.time || game.over || !game.moves.length) { last = Date.now(); return; }
    spend();
    const down = flipped ? -1 : 1;
    for (const [id, side] of [['top', -down], ['bottom', down]]) {
      const t = $(id).querySelector('time');
      if (t) t.textContent = clock(game.left[side > 0 ? 0 : 1]);
    }
  }, 200);
  addEventListener('pagehide', () => { if (playing) save(); });

  menu();
}
