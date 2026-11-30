const $ = s => $$(s)[0], $$ = s => document.querySelectorAll(s), app = $('#app'), sock = io();
const S = { room: null, me: null, task: null, result: null, rv: null, sent: false, off: 0, getImg: null };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const toast = m => { const t = $('#toast'); t.textContent = m; t.className = 'on'; clearTimeout(toast.h); toast.h = setTimeout(() => t.className = '', 2600); };
const copy = (t, m = 'コピーしたよ！') => navigator.clipboard.writeText(t).then(() => toast(m), () => toast('コピーできなかったよ'));
const P = id => S.room.players.find(p => p.id === id) || { name: '？', avatar: '❔' };
const EX = ['宇宙を泳ぐカレー', '寝坊したサンタ', 'ラーメンを食べるロボット', 'カニと踊るペンギン', '空飛ぶおにぎり', 'お風呂に入るゾウ', '雨の日のキリン', '歌うトースター', '眠れないパンダ', '忍者のたこ焼き屋さん'];
const rndEx = () => EX[Math.random() * EX.length | 0];
const COLORS = ['#2b2118', '#8a8a8a', '#ff5d73', '#ff9142', '#ffc93c', '#7ccf4a', '#2ec4a6', '#3d8bff', '#8b5cf6', '#ff7ac8', '#8b5a2b'];
const leave = () => { sock.emit('leave'); sessionStorage.removeItem('oe'); S.room = null; clearInterval(S.iv); history.replaceState(null, '', '/'); home(); };

const saved = () => JSON.parse(sessionStorage.getItem('oe') || 'null');
sock.on('connect', () => { const s = saved(); if (s) sock.emit('resume', s); });
saved() ? app.innerHTML = '<main><div class="waiting"><div class="spin"></div><h2>つなげているよ…</h2></div></main>' : home();
sock.on('gone', () => { sessionStorage.removeItem('oe'); S.room = null; toast('部屋が見つからなかったよ'); home(); });
sock.on('err', toast);
sock.on('joined', j => { S.me = j.id; sessionStorage.setItem('oe', JSON.stringify({ code: j.code, token: j.token })); });
sock.on('room', r => { S.room = r; if (r.phase === 'lobby') lobby(); else if (r.phase === 'play') updateDone(); });
sock.on('task', game);
sock.on('result', r => S.result = r);
sock.on('rv', v => { S.rv = v; reveal(); });

function home() {
  const q = new URLSearchParams(location.search).get('room') || '';
  app.innerHTML = `<main><h1 class="logo"><span>お</span><span>え</span><span>か</span><span>き</span><small>パーティ</small></h1>
   <p class="lead">描いて当てるしりとり ＆ 絵と言葉の伝言ゲーム<br>最大6人でオンライン対戦！</p>
   <section class="card">
    <label>なまえ<input id="nm" maxlength="10" placeholder="ニックネーム" value="${esc(localStorage.getItem('nm') || '')}"></label>
    <button class="btn big pink" id="mk">ルームをつくる</button>
    <div class="or">— または —</div>
    <label>ルームコード（数字5桁）<input id="cd" inputmode="numeric" enterkeyhint="go" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="12345" value="${esc(q)}"></label>
    <button class="btn big blue" id="jn">コードで入る</button>
   </section></main>`;
  const name = () => { const v = $('#nm').value.trim(); if (!v) toast('なまえを入力してね'); else localStorage.setItem('nm', v); return v; };
  const cd = $('#cd'), fix = () => { const v = cd.value.normalize('NFKC').replace(/\D/g, '').slice(0, 5); if (cd.value !== v) cd.value = v; };
  const go = (ev, d) => { if (!sock.connected) toast('サーバーに接続中…つながり次第すすむよ'); sock.emit(ev, d); };
  $('#mk').onclick = () => { const n = name(); n && go('create', { name: n }); };
  $('#jn').onclick = () => { fix(); const n = name(); if (!n) return; if (cd.value.length !== 5) return toast('ルームコードは数字5桁だよ'); go('join', { name: n, code: cd.value }); };
  cd.addEventListener('input', e => { if (!e.isComposing) fix(); });
  cd.addEventListener('compositionend', fix);
  cd.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) $('#jn').click(); };
  fix();
}

function lobby() {
  const r = S.room, host = r.host === S.me, n = r.players.length;
  const modes = [['shiritori', '🔤 描いて当てるしりとり', '描く → みんなで当てる → 最後の文字でつなぐ！'], ['telephone', '📞 絵と言葉の伝言ゲーム', 'お題 → 絵 → 言葉 → 絵…と伝わるたびに変わる！']];
  app.innerHTML = `<main>
   <div class="code-card"><small>ルームコード（${n}/6人）</small><b>${r.code}</b>
    <div class="row"><button class="btn sm" id="cc">コードをコピー</button><button class="btn sm" id="cl">招待リンクをコピー</button></div></div>
   <div class="players">${Array.from({ length: 6 }, (_, i) => { const p = r.players[i];
     return p ? `<div class="pl on c${i}"><span class="av">${p.avatar}</span><b>${esc(p.name)}</b>${p.id === r.host ? '<i>HOST</i>' : ''}${p.id === S.me ? '<em>あなた</em>' : ''}</div>`
              : '<div class="pl"><span class="av">？</span><b>まっているよ…</b></div>'; }).join('')}</div>
   <section class="card set"><h3>ゲームモード</h3>
    <div class="seg" id="mode">${modes.map(([v, t, d]) => `<button class="${r.mode === v ? 'sel' : ''}" data-v="${v}" ${host ? '' : 'disabled'}>${t}<small>${d}</small></button>`).join('')}</div>
    <h3>お絵描きの時間</h3>
    <div class="seg sm" id="secs">${[45, 60, 90, 120].map(s => `<button class="${r.drawSec === s ? 'sel' : ''}" data-v="${s}" ${host ? '' : 'disabled'}>${s}秒</button>`).join('')}</div></section>
   ${host ? `<button class="btn big pink" id="go" ${n < 2 ? 'disabled' : ''}>${n < 2 ? 'あと1人以上で始められるよ' : 'ゲームスタート！'}</button>` : '<p class="wait">ホストが始めるのを待っているよ…</p>'}
   <button class="link" id="lv">部屋を出る</button></main>`;
  $('#cc').onclick = () => copy(r.code);
  $('#cl').onclick = () => copy(location.origin + '/?room=' + r.code, '招待リンクをコピーしたよ！');
  $('#lv').onclick = leave;
  $('#go')?.addEventListener('click', () => sock.emit('start'));
  $$('#mode button').forEach(b => b.onclick = () => sock.emit('settings', { mode: b.dataset.v, drawSec: r.drawSec }));
  $$('#secs button').forEach(b => b.onclick = () => sock.emit('settings', { mode: r.mode, drawSec: +b.dataset.v }));
}

function game(t) {
  Object.assign(S, { task: t, off: t.now - Date.now(), sent: t.done, getImg: null });
  app.innerHTML = `<main class="game"><header><div class="rd">ROUND <b>${t.round}</b>/${t.total}</div><div class="tm" id="tm"><i id="bar"></i><span id="sec"></span></div></header><div id="done" class="done"></div><section id="stage"></section><section id="wait" hidden></section></main>`;
  updateDone(); t.done ? waitView() : stage(t);
  clearInterval(S.iv);
  S.iv = setInterval(() => {
    const bar = $('#bar'); if (!bar) return;
    const left = Math.max(0, t.deadline - (Date.now() + S.off));
    bar.style.width = left / (t.sec * 10) + '%'; $('#sec').textContent = Math.ceil(left / 1000); $('#tm').classList.toggle('hurry', left < 10000);
    if (!left) submit(true);
  }, 200);
}
function updateDone() {
  const d = $('#done'); if (!d) return;
  d.innerHTML = S.room.players.map(p => `<span class="${p.done ? 'ok' : ''}${p.online ? '' : ' off'}">${p.avatar}<small>${esc(p.name)}</small></span>`).join('');
  const h = $('#hint'); if (h) h.textContent = S.room.players.every(p => p.done || !p.online) ? 'みんな終わったよ！まもなく次へ進むよ' : '全員が終わると次のラウンドへ進むよ';
}
function waitView(d) {
  $('#stage').hidden = true; const w = $('#wait'); w.hidden = false;
  w.innerHTML = `<div class="waiting"><div class="spin"></div><h2>みんなを待っているよ…</h2>${d?.text ? `<p>あなたの答え：<b>${esc(d.text)}</b></p>` : ''}<p id="hint"></p><button class="btn" id="undo">✏️ 取り消して直す</button></div>`;
  $('#undo').onclick = retract; updateDone();
}
function retract() {
  sock.emit('retract', { round: S.task.round }, res => {
    if (!res?.ok) return toast('もう次へ進んじゃった…');
    S.sent = false;
    if (!$('#stage').firstChild) {
      stage(S.task); const e = res.entry || {}, tx = $('#tx'); if (tx) tx.value = e.text || '';
      if (e.guesses) $$('.gi input').forEach(el => el.value = e.guesses[el.dataset.b] || '');
      if (e.image) { const im = new Image(); im.onload = () => $('#cv')?.getContext('2d').drawImage(im, 0, 0, 720, 540); im.src = e.image; }
    }
    $('#wait').hidden = true; $('#stage').hidden = false; $('#tx')?.focus();
  });
}

function stage(t) {
  if (t.items) return guessGrid(t);
  const sh = S.room.mode === 'shiritori', k = t.kind, K = t.kana ? `<span class="kana">${esc(t.kana)}</span>` : '';
  const pic = t.image ? `<img class="pic" src="${t.image}" alt="前の人が描いた絵">` : '<div class="pic">絵が届かなかった…</div>';
  const head = {
    write: `<h2>✏️ みんなが描く「お題」を書こう</h2><p>自由に決めてね！ 例：${rndEx()}</p>`,
    draw: sh ? `<h2>🎨 ${K} から始まるものを描こう</h2><p>名前を入力して、絵を描いてね（「ん」で終わらないもの）</p>` : `<h2>🎨 この言葉を絵にしよう</h2><div class="word">${esc(t.text)}</div>`,
    guess: `<h2>🤔 ${sh ? K + ' から始まる言葉で、' : ''}この絵は何？</h2>${pic}${sh ? '<p>ひらがな・カタカナで答えてね</p>' : ''}`
  }[k];
  const ph = { write: 'お題を入力', draw: '描くものの名前（ひらがな）', guess: sh ? 'ひらがなで答えてね' : 'この絵は…？' }[k];
  $('#stage').innerHTML = `<div class="prompt">${head}</div>${k === 'draw' ? paintUI() : ''}
   <div class="inp">${k !== 'draw' || sh ? `<input id="tx" maxlength="${sh ? 20 : 40}" autocomplete="off" placeholder="${ph}">` : ''}${k === 'write' ? '<button class="btn" id="dice" title="ランダムお題">🎲</button>' : ''}<button class="btn pink" id="ok">できた！</button></div>`;
  if (k === 'draw') S.getImg = paint();
  const tx = $('#tx');
  if (tx) { tx.onkeydown = e => { if (k !== 'draw' && e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) submit(false); }; if (k !== 'draw') tx.focus(); }
  if (k === 'write') $('#dice').onclick = () => { tx.value = rndEx(); tx.focus(); };
  $('#ok').onclick = () => submit(false);
}
function guessGrid(t) {
  $('#stage').innerHTML = `<div class="prompt"><h2>🤔 みんなの絵を当てよう</h2><p>それぞれ、左の文字から始まる言葉で答えてね。わからないときは空欄でOK！</p></div>
   <div class="gg">${t.items.map(x => `<div class="gi">${x.image ? `<img class="pic" src="${x.image}" alt="">` : '<div class="pic">絵が届かなかった…</div>'}<label><span class="kana">${esc(x.kana)}</span><input data-b="${x.b}" maxlength="20" autocomplete="off" placeholder="ひらがなで答えてね"></label></div>`).join('')}</div>
   <div class="inp"><button class="btn pink" id="ok">できた！</button></div>`;
  $('#ok').onclick = () => submit(false);
  $('.gi input').focus();
}
function submit(auto) {
  if (S.sent) return;
  const d = { auto, round: S.task.round, text: $('#tx')?.value || '' };
  if (S.task.items) d.guesses = Object.fromEntries([...$$('.gi input')].map(el => [el.dataset.b, el.value]));
  if (S.task.kind === 'draw' && S.getImg) d.image = S.getImg();
  if (auto) S.sent = true;
  sock.emit('submit', d, res => { if (res?.ok) { S.sent = true; waitView(d); } else if (!auto) toast(res?.msg || 'うまく送れなかったよ'); });
}

function paintUI() {
  return `<div class="cvw"><canvas id="cv" width="720" height="540"></canvas></div>
   <div class="tools"><div class="sw">${COLORS.map((c, i) => `<button class="${i ? '' : 'sel'}" data-c="${c}" style="background:${c}" aria-label="色${i + 1}"></button>`).join('')}<button data-c="#fff" aria-label="消しゴム">🧽</button></div>
   <div class="sz">${[4, 9, 18, 34].map((w, i) => `<button class="${i === 1 ? 'sel' : ''}" data-w="${w}" aria-label="太さ${i + 1}"><i style="width:${Math.max(6, w * .8)}px;height:${Math.max(6, w * .8)}px"></i></button>`).join('')}<button id="un" aria-label="ひとつ戻す">↩️</button><button id="clr" aria-label="全部消す">🗑️</button></div></div>`;
}
function paint() {
  const cv = $('#cv'), cx = cv.getContext('2d', { willReadFrequently: true }), hist = [];
  let c = COLORS[0], w = 9, last = null;
  const wipe = () => { cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); };
  const pt = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height]; };
  const seg = (a, b) => { cx.strokeStyle = cx.fillStyle = c; cx.lineWidth = w; cx.lineCap = cx.lineJoin = 'round'; cx.beginPath(); cx.moveTo(...a); cx.lineTo(...b); cx.stroke(); };
  const snap = () => { hist.push(cx.getImageData(0, 0, cv.width, cv.height)); if (hist.length > 30) hist.shift(); };
  wipe();
  cv.onpointerdown = e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); snap(); last = pt(e); seg(last, last); };
  cv.onpointermove = e => { if (!last) return; const ev = e.getCoalescedEvents?.(); for (const q of ev?.length ? ev : [e]) { const p = pt(q); seg(last, p); last = p; } };
  cv.onpointerup = cv.onpointercancel = () => last = null;
  const pick = (sel, fn) => $$(sel).forEach(b => b.onclick = () => { fn(b); $$(sel).forEach(x => x.classList.toggle('sel', x === b)); });
  pick('.sw button', b => c = b.dataset.c);
  pick('.sz button[data-w]', b => w = +b.dataset.w);
  $('#un').onclick = () => hist.length && cx.putImageData(hist.pop(), 0, 0);
  $('#clr').onclick = () => { snap(); wipe(); };
  return () => cv.toDataURL('image/jpeg', 0.85);
}

function reveal() {
  clearInterval(S.iv);
  const R = S.result, v = S.rv;
  if (!R || !S.room) return;
  if (v.fin) return final();
  const bk = R.books[v.b], sh = R.mode === 'shiritori', host = S.room.host === S.me, o = P(bk.owner);
  const lastE = v.s >= bk.entries.length, more = v.b < R.books.length - 1;
  const verb = { write: 'がお題を書いた', draw: 'が描いた', guess: 'が答えた' };
  const card = e => {
    if (e.list) return `<article class="ent guess${e.all ? ' good' : ''}"><div class="who"><span class="av">🤔</span>みんなの答え</div><div class="gl">${e.list.map(g => { const q = P(g.by); return `<div class="g ${g.ok ? 'ok' : 'ng'}"><span class="av">${q.avatar}</span><span>${esc(q.name)}</span><b>${esc(g.text || '—')}</b><i>${g.ok ? '⭕' : '❌'}</i></div>`; }).join('')}</div><div class="sc">${e.all ? '全員正解！全員に2pt' : `描いた人 +${e.correct}pt ／ 当てた人 +1pt`}</div>${e.all ? '<b class="stamp">みんな正解！</b>' : ''}</article>`;
    const p = P(e.by);
    const body = e.kind === 'draw'
      ? (e.image ? `<img src="${e.image}" alt="描かれた絵">` : '<div class="pic">時間切れ…</div>') + (sh ? `<div class="ans">${e.kana ? `<span class="kana">${esc(e.kana)}</span>` : ''}${esc(e.text || '？')}</div>` : '')
      : `<div class="bubble">${esc(e.text || '（時間切れ）')}</div>`;
    return `<article class="ent ${e.kind}${e.ok ? ' good' : ''}"><div class="who"><span class="av">${p.avatar}</span>${esc(p.name)}<em>${verb[e.kind]}</em></div>${body}${e.ok ? '<b class="stamp">ピッタリ！</b>' : ''}</article>`; };
  app.innerHTML = `<main><div class="rh"><span class="av">${o.avatar}</span><div><small>ノート ${v.b + 1} / ${R.books.length}</small><h2>${esc(o.name)}さんのノート</h2></div></div>
   <div class="list">${bk.entries.slice(0, v.s).map(card).join('')}</div>
   ${host ? `<button class="btn big pink" id="nx">${!lastE ? 'つぎへ ▶' : more ? 'つぎのノートへ ▶▶' : '結果発表へ 🏆'}</button>` : '<p class="wait">ホストが進めているよ…</p>'}</main>`;
  $('#nx')?.addEventListener('click', () => sock.emit('next'));
  if (v.s) requestAnimationFrame(() => scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
}

function final() {
  const R = S.result, host = S.room.host === S.me;
  const rank = S.room.players.map(p => ({ p, s: R.scores[p.id] || 0 })).sort((a, b) => b.s - a.s);
  app.innerHTML = `<main class="final"><h1>🎉 おつかれさま！</h1>
   ${R.mode === 'shiritori'
     ? `<ol class="rank">${rank.map((x, i) => `<li><span class="no">${i + 1}</span><span class="av">${x.p.avatar}</span><b>${esc(x.p.name)}</b><span class="pt">${x.s}pt</span></li>`).join('')}</ol><p class="note">描いた人は「正解した人数×1pt」、当てた人は1pt。全員正解なら全員に2pt！</p>`
     : '<p class="lead">伝言のたびに変わっていく絵と言葉、最高だったね！</p>'}
   ${host ? '<button class="btn big pink" id="again">もう一度あそぶ</button>' : '<p class="wait">ホストの操作を待っているよ…</p>'}
   <button class="link" id="lv">部屋を出る</button></main>`;
  $('#again')?.addEventListener('click', () => sock.emit('again'));
  $('#lv').onclick = leave;
}
