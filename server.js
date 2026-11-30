const express = require('express');
const http = require('http');
const crypto = require('crypto');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 4e6, pingInterval: 10000, pingTimeout: 25000 });
app.get('/healthz', (_, res) => res.send('ok'));
app.use(express.static(__dirname + '/public'));

const MAX = 6, AVATARS = ['🦊', '🐙', '🐸', '🐧', '🦄', '🐯'];
const STARTS = [...'あいうえおかきくけこさしすせそたちつてとなにはひふへほまみむめもやゆよらりれろわ'];
const rooms = new Map();
const rnd = a => a[Math.floor(Math.random() * a.length)];
const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
const norm = s => hira(String(s || '').replace(/\s+/g, ''));
const SMALL = { ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', ゎ: 'わ' };
const VOW = { あ: 'あかさたなはまやらわがざだばぱぁゃゎ', い: 'いきしちにひみりぎじぢびぴぃ', う: 'うくすつぬふむゆるぐずづぶぷぅゅゔ', え: 'えけせてねへめれげぜでべぺぇ', お: 'おこそとのほもよろをごぞどぼぽぉょ' };
const vowel = c => Object.keys(VOW).find(v => VOW[v].includes(c)) || c;

const wordErr = (w, kana) => {
  const n = norm(w);
  if (!/^[ぁ-ゖ][ぁ-ゖー]*$/.test(n)) return 'ひらがな・カタカナで入力してね';
  if (n.endsWith('ん')) return '「ん」で終わる言葉はNGだよ';
  if (kana && n[0] !== kana) return `「${kana}」から始まる言葉にしてね`;
  return null;
};
const lastKana = w => {
  if (wordErr(w)) return null;
  const a = [...norm(w)]; let c = a.pop(), long = false;
  while (c === 'ー') { c = a.pop(); long = true; }
  const k = long ? vowel(c) : SMALL[c] || c;
  return k === 'ん' ? null : k;
};

const mkCode = () => { let c; do c = String(crypto.randomInt(10000, 100000)); while (rooms.has(c)); return c; };
const normCode = s => String(s || '').normalize('NFKC').replace(/\D/g, '').slice(0, 5);
const pub = r => ({ code: r.code, host: r.host, phase: r.phase, mode: r.mode, drawSec: r.drawSec,
  players: r.players.map(p => ({ id: p.id, name: p.name, avatar: p.avatar, online: p.online, done: !!r.done?.has(p.id) })) });
const sync = r => io.to(r.code).emit('room', pub(r));
const kindOf = (r, i) => r.mode === 'telephone' ? (i === 0 ? 'write' : i % 2 ? 'draw' : 'guess') : (i % 2 ? 'guess' : 'draw');
const bookOf = (r, p, i) => { const N = r.players.length, s = r.mode === 'shiritori' ? i >> 1 : i; return r.books[((r.players.indexOf(p) - s) % N + N) % N]; };
const guessItems = (r, p) => r.books.map((b, k) => ({ b: k, e0: b.entries[r.round - 1] })).filter(x => x.e0 && x.e0.by !== p.id);
const addPlayer = (r, name) => {
  const used = new Set(r.players.map(p => p.avatar)), base = String(name || '').trim().slice(0, 10) || 'ななし';
  let nm = base, k = 2; while (r.players.some(x => x.name === nm)) nm = base + k++;
  const p = { id: crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(12).toString('hex'),
    name: nm, avatar: AVATARS.find(a => !used.has(a)), online: true };
  r.players.push(p); return p;
};

function sendTask(r, p) {
  if (!p.online) return;
  const i = r.round, k = kindOf(r, i), T = { round: i + 1, total: r.total, kind: k, sec: r.sec, deadline: r.deadline, now: Date.now(), done: r.done.has(p.id) };
  if (r.mode === 'shiritori' && k === 'guess') return io.to(p.sid).emit('task', { ...T, items: guessItems(r, p).map(x => ({ b: x.b, image: x.e0.image, kana: x.e0.kana })) });
  const b = bookOf(r, p, i), prev = b.entries[i - 1] || {};
  io.to(p.sid).emit('task', { ...T, kana: b.kana,
    text: k === 'draw' && r.mode === 'telephone' ? prev.text : undefined, image: k === 'guess' ? prev.image : undefined, done: r.done.has(p.id) });
}
function fill(r) {
  const i = r.round, k = kindOf(r, i);
  if (r.mode === 'shiritori' && k === 'guess') return;
  r.players.forEach(p => { const b = bookOf(r, p, i);
    if (!b.entries[i]) b.entries[i] = { by: p.id, kind: k, kana: b.kana, image: null, text: r.mode === 'telephone' ? '（時間切れ）' : '', miss: true }; });
}
function nextRound(r) {
  clearTimeout(r.timer); clearTimeout(r.adv);
  if (++r.round >= r.total) return finish(r);
  const k = kindOf(r, r.round), N = r.players.length, sh = r.mode === 'shiritori';
  const sec = k === 'draw' ? r.drawSec : sh ? Math.min(90, 15 + 15 * (N - 1)) : 40;
  r.done = new Set(); r.sec = sec; r.deadline = Date.now() + sec * 1000;
  if (sh) r.books.forEach(b => {
    if (k === 'draw') { const prev = b.entries[r.round - 2]; b.kana = (prev && lastKana(prev.text)) || rnd(STARTS); }
    else b.entries[r.round] = { kind: 'guess', kana: b.entries[r.round - 1].kana, guesses: {} };
  });
  sync(r);
  r.players.forEach(p => sendTask(r, p));
  r.timer = setTimeout(() => { fill(r); nextRound(r); }, sec * 1000 + 4000);
}
function checkAdvance(r) {
  clearTimeout(r.adv);
  if (r.phase !== 'play' || !r.players.some(p => p.online)) return;
  if (r.players.every(p => p.gone || r.done.has(p.id))) r.adv = setTimeout(() => { if (r.phase === 'play') { fill(r); nextRound(r); } }, 3000);
}
function finish(r) {
  r.phase = 'reveal'; r.rv = { b: 0, s: 0 }; r.done = null;
  const scores = {}, add = (id, n) => scores[id] = (scores[id] || 0) + n;
  if (r.mode === 'shiritori') r.books.forEach(b => b.entries.forEach((e, i) => {
    if (e.kind !== 'guess') return;
    const d0 = b.entries[i - 1], gs = r.players.filter(p => p.id !== d0.by);
    e.list = gs.map(p => { const t = e.guesses[p.id] || ''; return { by: p.id, text: t, ok: !d0.miss && !!t && norm(t) === norm(d0.text) }; });
    e.correct = e.list.filter(x => x.ok).length; e.all = gs.length > 0 && e.correct === gs.length;
    if (e.all) { add(d0.by, 2); e.list.forEach(x => add(x.by, 2)); }          // 全員正解 → 全員に2点
    else { add(d0.by, e.correct); e.list.forEach(x => x.ok && add(x.by, 1)); } // 描いた人=正解者数×1点 / 当てた人=1点
  }));
  r.result = { mode: r.mode, scores, books: r.books.map(b => ({ owner: b.owner, entries: b.entries })) };
  sync(r); io.to(r.code).emit('result', r.result); io.to(r.code).emit('rv', r.rv);
}
function drop(r, p) {
  if (p.online) return;
  p.gone = true;
  if (r.phase === 'lobby') r.players = r.players.filter(x => x !== p);
  if (r.host === p.id) { const h = r.players.find(x => x.online); if (h) r.host = h.id; }
  if (!r.players.some(x => x.online)) r.gc = setTimeout(() => { clearTimeout(r.timer); rooms.delete(r.code); }, 6e5);
  sync(r); checkAdvance(r);
}

io.on('connection', socket => {
  let room = null, me = null;
  const err = m => socket.emit('err', m);
  const detach = () => { if (!room) return; const r = room, p = me; socket.leave(r.code); p.online = false; room = me = null; drop(r, p); };
  const attach = (r, p) => {
    room = r; me = p; p.sid = socket.id; p.online = true; p.gone = false; clearTimeout(r.gc); socket.join(r.code);
    socket.emit('joined', { code: r.code, id: p.id, token: p.token });
    sync(r);
    if (r.phase === 'play') sendTask(r, p);
    if (r.phase === 'reveal') { socket.emit('result', r.result); socket.emit('rv', r.rv); }
  };

  socket.on('create', ({ name } = {}) => {
    detach();
    const r = { code: mkCode(), players: [], phase: 'lobby', mode: 'shiritori', drawSec: 60 };
    rooms.set(r.code, r); const p = addPlayer(r, name); r.host = p.id; attach(r, p);
  });
  socket.on('join', ({ name, code } = {}) => {
    const c = normCode(code);
    if (room && room.code === c) return attach(room, me);
    detach();
    const r = rooms.get(c);
    if (!r) return err('その部屋は見つからないよ。数字5桁をもう一度確認してね');
    if (r.phase !== 'lobby') return err('もうゲームが始まっているよ');
    if (r.players.length >= MAX) return err('満員だよ（最大6人）');
    attach(r, addPlayer(r, name));
  });
  socket.on('resume', ({ code, token } = {}) => {
    const r = rooms.get(code), p = r && r.players.find(x => x.token === token);
    if (!p) return socket.emit('gone');
    attach(r, p);
  });
  socket.on('settings', (s = {}) => {
    if (!room || room.host !== me.id || room.phase !== 'lobby') return;
    if (['shiritori', 'telephone'].includes(s.mode)) room.mode = s.mode;
    if ([45, 60, 90, 120].includes(s.drawSec)) room.drawSec = s.drawSec;
    sync(room);
  });
  socket.on('start', () => {
    const r = room; if (!r || r.host !== me.id || r.phase !== 'lobby') return;
    if (r.players.length < 2) return err('2人以上で始められるよ');
    r.phase = 'play'; r.round = -1; r.books = r.players.map(p => ({ owner: p.id, entries: [] }));
    r.total = r.mode === 'shiritori' ? 2 * Math.min(r.players.length, 3) : r.players.length;
    nextRound(r);
  });
  socket.on('submit', (d, ack) => {
    d = d || {}; const done = typeof ack === 'function' ? ack : () => {};
    const r = room;
    if (!r || r.phase !== 'play' || r.done.has(me.id) || d.round !== r.round + 1) return done({ ok: true });
    const i = r.round, k = kindOf(r, i);
    if (r.mode === 'shiritori' && k === 'guess') {
      const g = d.guesses || {}, items = guessItems(r, me);
      if (!d.auto) for (const x of items) { const t = String(g[x.b] || '').trim(), m = t && wordErr(t, x.e0.kana); if (m) return done({ ok: false, msg: m }); }
      items.forEach(x => { r.books[x.b].entries[i].guesses[me.id] = String(g[x.b] || '').trim().slice(0, 40); });
      r.done.add(me.id); done({ ok: true }); sync(r); return checkAdvance(r);
    }
    const b = bookOf(r, me, i);
    const e = { by: me.id, kind: k, kana: b.kana };
    if (k === 'draw') e.image = typeof d.image === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(d.image) && d.image.length < 1.5e6 ? d.image : null;
    if (k !== 'draw' || r.mode === 'shiritori') e.text = String(d.text || '').trim().slice(0, 40);
    if (!d.auto) {
      const m = k === 'draw' && !e.image ? '絵が受け取れなかったよ'
        : 'text' in e ? (r.mode === 'shiritori' ? wordErr(e.text, b.kana) : e.text ? null : '文字を入力してね') : null;
      if (m) return done({ ok: false, msg: m });
    }
    if (r.mode === 'telephone' && 'text' in e && !e.text) e.text = '（時間切れ）';
    b.entries[i] = e; r.done.add(me.id); done({ ok: true }); sync(r); checkAdvance(r);
  });
  socket.on('retract', (d, ack) => {
    const done = typeof ack === 'function' ? ack : () => {}, r = room;
    if (!r || r.phase !== 'play' || !r.done.has(me.id) || d?.round !== r.round + 1) return done({ ok: false });
    const i = r.round;
    if (r.mode === 'shiritori' && kindOf(r, i) === 'guess') {
      const out = {};
      guessItems(r, me).forEach(x => { const g = r.books[x.b].entries[i].guesses; out[x.b] = g[me.id]; delete g[me.id]; });
      r.done.delete(me.id); done({ ok: true, entry: { guesses: out } }); sync(r); return checkAdvance(r);
    }
    const b = bookOf(r, me, i), e = b.entries[i];
    if (!e || e.by !== me.id) return done({ ok: false });
    delete b.entries[i]; r.done.delete(me.id);
    done({ ok: true, entry: { text: e.text, image: e.image } }); sync(r); checkAdvance(r);
  });
  socket.on('next', () => {
    const r = room; if (!r || r.phase !== 'reveal' || r.host !== me.id) return;
    const v = r.rv, n = r.result.books[v.b].entries.length;
    if (v.s < n) v.s++; else if (v.b < r.result.books.length - 1) { v.b++; v.s = 0; } else v.fin = true;
    io.to(r.code).emit('rv', v);
  });
  socket.on('again', () => {
    const r = room; if (!r || r.phase !== 'reveal' || r.host !== me.id) return;
    r.players = r.players.filter(p => !p.gone); r.phase = 'lobby'; r.books = r.result = r.rv = r.done = null; sync(r);
  });
  socket.on('leave', detach);
  socket.on('disconnect', () => {
    if (!room || !me || me.sid !== socket.id) return;
    const r = room, p = me; p.online = false; sync(r);
    setTimeout(() => drop(r, p), 12000);
  });
});

server.listen(process.env.PORT || 3000, () => console.log('おえかきパーティ起動 :' + (process.env.PORT || 3000)));
