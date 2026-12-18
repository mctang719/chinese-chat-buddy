{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = 'zh-buddy-v1', PASS = 'zh-buddy-pass';

const TOPICS = [
  ['吃饭','Food & meals'],['周末','Weekend plans'],['家人','Family & kids'],['天气','Weather'],
  ['工作','Work & daily routine'],['买东西','Shopping'],['爱好','Hobbies'],['旅行','Travel'],
  ['今天','How was your day?'],['做饭','Cooking'],['电影','Movies & TV'],['节日','Holidays']
];
const LEVELS = ['','First words','Very simple','Easy daily talk','Simple sentences','Comfortable basics','Everyday chat','Fluent-ish','Natural talk','Advanced','Native pace'];

let S = {level:3, notes:[], msgs:[], topic:null, opts:{py:true,en:false,read:true,rate:0.9,script:'simplified'}, stats:{sent:0,days:[]}};
let mode = 'zh', busy = false, lastErr = null, usedSugg = false;
let pass = '';
try { const s = JSON.parse(localStorage.getItem(LS) || 'null'); if (s) S = Object.assign(S, s, {opts: Object.assign(S.opts, s.opts || {})}); } catch (e) {}
try { pass = localStorage.getItem(PASS) || ''; } catch (e) {}

function save() { try { localStorage.setItem(LS, JSON.stringify({...S, msgs: S.msgs.slice(-60)})); } catch (e) {} }

/* ---------- voice out: browser speech synthesis in Mandarin ---------- */
const synth = window.speechSynthesis || null;
let zhVoice = null;
function pickVoice() {
  if (!synth) return;
  const vs = synth.getVoices();
  zhVoice = vs.find(v => /zh[-_]CN/i.test(v.lang) && /premium|enhanced|natural|google/i.test(v.name))
         || vs.find(v => /zh[-_]CN/i.test(v.lang)) || vs.find(v => /^zh|cmn/i.test(v.lang)) || null;
}
if (synth) { pickVoice(); synth.onvoiceschanged = pickVoice; }
function speak(text, rate) {
  if (!synth || !text) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN'; if (zhVoice) u.voice = zhVoice;
  u.rate = rate || S.opts.rate;
  synth.speak(u);
}
// iPhone only lets a page talk after a tap: unlock it on the first one.
let unlocked = false;
addEventListener('pointerdown', () => { if (unlocked || !synth) return; unlocked = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }, {capture: true});

/* ---------- voice in: browser speech recognition set to Mandarin ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
let rec = null, listening = false, recBase = '';

/* ---------- rendering ---------- */
function renderLevel() {
  const l = Math.round(S.level);
  $('lvlText').textContent = `Level ${l} · ${LEVELS[l]}`;
  $('meter').innerHTML = Array.from({length:10}, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
  $('skillNote').textContent = S.notes.length ? 'What the buddy has noticed: ' + S.notes.slice(-4).join(' · ') : 'The buddy keeps short notes on what you know so each chat fits you better.';
}
function applyOpts() {
  document.body.classList.toggle('show-py', S.opts.py);
  $('optPy').checked = S.opts.py; $('optEn').checked = S.opts.en; $('optAuto').checked = S.opts.read;
  $('optRate').value = String(S.opts.rate); $('optScript').value = S.opts.script;
  const vb = $('voiceBtn'); vb.textContent = S.opts.read ? 'Voice' : 'Muted'; vb.setAttribute('aria-pressed', String(S.opts.read));
}

function startScreen() {
  const has = S.msgs.length > 0;
  $('wrap').innerHTML = `
   <section class="hero">
     <div><h1>你好！我们聊聊天吧。</h1>
     <p>Hi! Let's just chat. I'll keep it simple and match your pace. Nobody's grading you.</p></div>
     <div class="big zh" aria-hidden="true">聊</div>
   </section>
   ${has ? `<button class="resume" id="resume">Continue last chat${S.topic ? ' · ' + esc(S.topic) : ''}</button>` : ''}
   <p class="pick">What do you want to talk about?</p>
   <div class="topics">
     <button class="topic any" data-t="surprise"><b>随便</b><span>Surprise me</span></button>
     ${TOPICS.map(([z, e]) => `<button class="topic" data-t="${esc(z)}"><b class="zh">${z}</b><span>${e}</span></button>`).join('')}
   </div>
   <p class="tips"><b>How it works:</b> reply in Chinese any way you can: speak, type characters or pinyin, or mix. Tap <b>English</b> under a message to peek at the meaning, <b>Listen</b> to hear it again, or a suggestion above the box if you're stuck. Switch to English mode to ask a question anytime.</p>`;
  $('sugg').innerHTML = '';
  if (has) $('resume').onclick = () => renderChat();
  document.querySelectorAll('.topic').forEach(b => b.onclick = () => {
    const t = b.dataset.t;
    S.topic = t === 'surprise' ? TOPICS[Math.floor(Math.random() * TOPICS.length)][0] : t;
    S.msgs = []; save(); renderChat(); turn(null);
  });
}

function aiBubble(m, i) {
  const showEn = S.opts.en || m.showEn;
  return `<div class="row ai"><div class="b">
    <div class="who">小林 Xiǎo Lín</div>
    ${m.help ? `<div class="help">${esc(m.help)}</div>` : ''}
    ${m.zh ? `<p class="zhl zh">${esc(m.zh)}</p><p class="py">${esc(m.py)}</p>` : ''}
    ${m.zh && showEn ? `<p class="en">${esc(m.en)}</p>` : ''}
    ${m.vocab?.length ? `<div class="voc">${m.vocab.map(v => `<span><span class="zh">${esc(v.zh)}</span> ${esc(v.py)} · ${esc(v.en)}</span>`).join('')}</div>` : ''}
    ${m.zh ? `<div class="acts">
      <button data-a="say" data-i="${i}" ${synth ? '' : 'hidden'}>Listen</button>
      <button data-a="slow" data-i="${i}" ${synth ? '' : 'hidden'}>Slow</button>
      ${S.opts.en ? '' : `<button data-a="en" data-i="${i}" class="${m.showEn ? 'on' : ''}">English</button>`}
    </div>` : ''}
  </div></div>`;
}
function meBubble(m) {
  return `<div class="row me"><div class="b ${m.q ? 'q' : ''}">${m.q ? '<div class="who">Question</div>' : ''}${m.spoken ? '<div class="who" style="color:inherit;opacity:.8">Spoken (as the mic heard it)</div>' : ''}<p class="zhl ${m.q ? '' : 'zh'}">${esc(m.text)}</p></div></div>
  ${m.corr ? `<div class="corr">${m.corr.good ? '<b>Nice!</b> ' : ''}${m.spoken && m.corr.good ? 'You said:' : 'A more natural way:'} <span class="zh">${esc(m.corr.zh)}</span><div class="py">${esc(m.corr.py)}</div>${m.corr.note ? `<div>${esc(m.corr.note)}</div>` : ''}</div>` : ''}`;
}
function renderChat() {
  $('wrap').innerHTML = S.msgs.map((m, i) => m.role === 'ai' ? aiBubble(m, i) : meBubble(m)).join('') +
    (busy ? '<div class="row ai"><div class="b typing"><i></i><i></i><i></i></div></div>' : '') +
    (lastErr ? `<p class="err">${esc(lastErr)} <button id="retry">Try again</button></p>` : '');
  const last = [...S.msgs].reverse().find(m => m.role === 'ai');
  $('sugg').innerHTML = (!busy && last?.sugg || []).map((s, i) => `<button data-s="${i}"><span class="zh">${esc(s.zh)}</span><small>${esc(s.py)} · ${esc(s.en)}</small></button>`).join('');
  $('sugg').querySelectorAll('button').forEach(b => b.onclick = () => { const s = last.sugg[+b.dataset.s]; setMode('zh'); $('inp').value = s.zh; usedSugg = true; grow(); $('inp').focus(); });
  if (lastErr) $('retry').onclick = () => { lastErr = null; const lm = S.msgs[S.msgs.length - 1]; if (lm?.role === 'me') { S.msgs.pop(); turn(lm.text, lm.q, lm.spoken); } else turn(null); };
  const mn = $('main'); mn.scrollTop = mn.scrollHeight;
}

$('wrap').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const m = S.msgs[+b.dataset.i];
  if (b.dataset.a === 'en') { m.showEn = !m.showEn; m.peeked = true; save(); renderChat(); }
  else speak(m.zh, b.dataset.a === 'slow' ? 0.65 : S.opts.rate);
});

/* ---------- the AI turn (calls our Vercel function) ---------- */
async function turn(userText, isQ = false, spoken = false) {
  if (busy) return;
  const history = S.msgs.slice(-24).map(m => m.role === 'ai'
    ? {role:'ai', zh:m.zh, help:m.help, peeked:!!m.peeked}
    : {role:'me', text:m.text, q:!!m.q, spoken:!!m.spoken});
  const signals = [];
  if (usedSugg) signals.push('she used one of the suggested replies instead of writing her own');
  const lastAi = [...S.msgs].reverse().find(m => m.role === 'ai');
  if (lastAi?.peeked) signals.push('she needed the English translation of your last message');

  if (userText != null) {
    S.msgs.push({role:'me', text:userText, q:isQ, spoken});
    if (!isQ) { S.stats.sent++; const d = new Date().toLocaleDateString('en-CA'); if (!S.stats.days.includes(d)) S.stats.days.push(d); }
  }
  busy = true; lastErr = null; renderChat();
  try {
    const res = await fetch('/api/chat', {
      method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({passcode: pass, history, userText, isQ, spoken, level: S.level, notes: S.notes, topic: S.topic, script: S.opts.script, signals})
    });
    const r = await res.json().catch(() => ({}));
    if (res.status === 401) { busy = false; if (userText != null) S.msgs.pop(); openGate('That passcode didn\u2019t work.'); renderChat(); return; }
    if (!res.ok) throw {code: r.error, detail: (r.detail || '') + ' [HTTP ' + res.status + ']'};
    if (!r || (!r.zh && !r.help)) throw {code: 'empty'};
    const me = userText != null ? S.msgs[S.msgs.length - 1] : null;
    if (me && !isQ && r.correction && r.correction.zh) me.corr = {zh: String(r.correction.zh), py: String(r.correction.py || ''), note: String(r.correction.note || ''), good: !!r.correction.good};
    const a = r.assessment || {};
    if (userText != null) {
      const d = Math.max(-1, Math.min(1, Number(a.level_delta) || 0));
      S.level = Math.max(1, Math.min(10, S.level + d * 0.4));
      if (a.note && typeof a.note === 'string') { S.notes.push(a.note.slice(0, 80)); S.notes = S.notes.slice(-12); }
    }
    usedSugg = false;
    const arr = x => Array.isArray(x) ? x.filter(v => v && v.zh).slice(0, 3).map(v => ({zh: String(v.zh), py: String(v.py || ''), en: String(v.en || '')})) : [];
    S.msgs.push({role:'ai', zh:String(r.zh || ''), py:String(r.py || ''), en:String(r.en || ''), help:String(r.help || ''), vocab:arr(r.vocab), sugg:arr(r.suggestions)});
    if (S.opts.read && r.zh) speak(String(r.zh), S.opts.rate);
  } catch (e) {
    lastErr = e?.code === 'rate_limited' ? 'Too many messages for a moment. Wait a bit, then' : 'Something went wrong: ' + (e?.code || e?.message || 'network error') + (e?.detail ? ' \u2014 ' + e.detail : '');
  }
  busy = false; save(); renderLevel(); renderChat();
}

/* ---------- input ---------- */
const inp = $('inp');
function grow() { inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight, 140) + 'px'; }
function setMode(m) {
  mode = m; const b = $('modeBtn');
  b.textContent = m === 'zh' ? '中文' : 'English'; b.classList.toggle('en', m === 'en');
  inp.placeholder = m === 'zh' ? '用中文回答… (characters or pinyin)' : 'Ask anything in English…';
  inp.classList.toggle('zh', m === 'zh');
}
$('modeBtn').onclick = () => { setMode(mode === 'zh' ? 'en' : 'zh'); inp.focus(); };
function send(spoken = false) {
  const t = inp.value.trim(); if (!t || busy) return;
  if (!S.topic) S.topic = '今天';
  if (!document.querySelector('.row') && S.msgs.length) renderChat();
  inp.value = ''; grow();
  turn(t, mode === 'en', spoken === true);
  if (mode === 'en') setMode('zh');
}
$('send').onclick = () => send();
inp.addEventListener('input', grow);
inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });

if (SR) {
  $('mic').hidden = false;
  $('hint').innerHTML = 'Tap the <b>mic</b> and say your answer in Chinese. It sends when you pause. Stuck? Tap <b>中文</b> to ask in English.';
  $('mic').onclick = () => {
    if (listening) { rec?.stop(); return; }
    if (busy) return;
    synth?.cancel();
    rec = new SR();
    const isEn = mode === 'en';
    rec.lang = isEn ? 'en-US' : 'zh-CN';
    rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    recBase = inp.value ? inp.value + ' ' : '';
    let finalText = '';
    rec.onstart = () => { listening = true; $('mic').classList.add('live'); };
    rec.onresult = e => {
      let interim = ''; finalText = '';
      for (const r of e.results) (r.isFinal ? (finalText += r[0].transcript) : (interim += r[0].transcript));
      inp.value = recBase + finalText + interim; grow();
    };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { $('mic').hidden = true; } };
    rec.onend = () => { listening = false; $('mic').classList.remove('live'); if (inp.value.trim() && finalText) send(!isEn); };
    try { rec.start(); } catch (e) {}
  };
}

/* ---------- header / settings ---------- */
$('easier').onclick = () => { S.level = Math.max(1, Math.round(S.level) - 1); save(); renderLevel(); };
$('harder').onclick = () => { S.level = Math.min(10, Math.round(S.level) + 1); save(); renderLevel(); };
$('newBtn').onclick = () => { S.msgs = []; S.topic = null; lastErr = null; save(); startScreen(); };
$('setBtn').onclick = () => $('settings').classList.toggle('open');
$('optPy').onchange = e => { S.opts.py = e.target.checked; applyOpts(); save(); };
$('optEn').onchange = e => { S.opts.en = e.target.checked; save(); if (document.querySelector('.row')) renderChat(); };
$('optAuto').onchange = e => { S.opts.read = e.target.checked; applyOpts(); save(); };
$('voiceBtn').onclick = () => { S.opts.read = !S.opts.read; if (!S.opts.read) synth?.cancel(); applyOpts(); save(); if (S.opts.read) { const l = [...S.msgs].reverse().find(m => m.role === 'ai' && m.zh); if (l) speak(l.zh, S.opts.rate); } };
$('optRate').onchange = e => { S.opts.rate = +e.target.value; save(); };
$('optScript').onchange = e => { S.opts.script = e.target.value; save(); };
if (!synth) { $('voiceBtn').hidden = true; $('optAuto').closest('label').hidden = true; }

/* ---------- passcode gate ---------- */
function openGate(msg) { $('gateErr').textContent = msg || ''; $('gate').classList.add('open'); $('gateIn').value = ''; setTimeout(() => $('gateIn').focus(), 50); }
$('gateForm').addEventListener('submit', e => {
  e.preventDefault();
  pass = $('gateIn').value.trim();
  checkPass().then(ok => { if (ok) { try { localStorage.setItem(PASS, pass); } catch (e) {} $('gate').classList.remove('open'); } else $('gateErr').textContent = 'That passcode didn\u2019t work.'; });
});
async function checkPass() {
  try { const r = await fetch('/api/chat', {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({ping:true, passcode: pass})}); return r.status !== 401; }
  catch (e) { return true; }
}
checkPass().then(ok => { if (!ok) openGate(); });

applyOpts(); renderLevel(); setMode('zh'); startScreen();
}
