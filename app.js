/* Pháp Âm: ứng dụng nghe kinh. JavaScript thuần, không thư viện. */
'use strict';
{
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();
const ic = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const clock = s => { s = Math.max(0, Math.floor(s || 0)); const h = s / 3600 | 0, m = (s % 3600) / 60 | 0, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const span = s => { const h = s / 3600 | 0, m = Math.round((s % 3600) / 60); return h ? `${h} giờ${m ? ` ${m} phút` : ''}` : `${Math.max(1, m)} phút`; };
const hash = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };

/* ---------------------------------------------------------- lưu trữ */
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('pa.' + k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pa.' + k, JSON.stringify(v)); } catch { /* chế độ riêng tư */ } },
};
const pos = store.get('pos', {});          // id tập -> [giây, tổng giây, lúc nghe, đã xong]
let fav = store.get('fav', []);            // 'a:id' | 't:id'
let lists = store.get('lists', []);        // {id, name, tracks:[id]}
let notes = store.get('notes', []);        // {id, track, t, text, at}
const set = { rate: 1, repeat: 'off', shuffle: false, lock: 'all', ...store.get('set', {}) };
const saveSet = () => store.set('set', set);

/* ---------------------------------------------------------- danh mục */
let cat = { albums: [], cors: {} };
const albums = new Map(), tracks = new Map();
const MASTERS = [['thien-tam', 'HT. Thiền Tâm'], ['tri-tinh', 'HT. Trí Tịnh'], ['tuyen-hoa', 'HT. Tuyên Hóa'], ['thien-hoa', 'HT. Thiện Hoa']];
const FILTERS = [['', 'Tất cả'], ['dai-thua', 'Đại thừa'], ['tieu-thua', 'Tiểu thừa'], ...MASTERS];
const pass = (a, f) => !f || (f === 'dai-thua' ? a.category === 'Đại thừa' : f === 'tieu-thua' ? a.category === 'Tiểu thừa' : a.master === f);

// Phần chỉnh sửa nằm riêng, không đụng danh mục quét được: siteEdits là tệp
// overrides.json trên trang (mọi người cùng thấy), myEdits chỉ ở máy này.
let raw = null, siteEdits = {}, myEdits = store.get('edits', { albums: {}, tracks: {} });
const keyOf = id => String(id).split('-').pop(); // đuôi mã bộ kinh, không đổi khi đổi tên
const byKey = new Map();
const getAlbum = id => albums.get(id) || byKey.get(keyOf(id));
const merged = () => { const o = { albums: {}, tracks: {} }; for (const k of ['albums', 'tracks']) for (const src of [siteEdits, myEdits]) for (const [id, v] of Object.entries(src[k] || {})) o[k][id] = { ...o[k][id], ...v }; return o; };

function index() {
  const e = merged(), text = v => typeof v === 'string';
  cat = { ...raw, cors: raw.cors || {} }; cat.albums = [];
  for (const src of raw.albums) {
    const m = e.albums[keyOf(src.albumId)] || {}; if (m.hidden) continue;
    const a = { ...src }; for (const f of ['title', 'author', 'reader']) if (text(m[f])) a[f] = m[f];
    a.tracks = src.tracks.map(t => { const id = hash(decodeURI(t.mp3Url)), x = e.tracks[id]; return x ? (x.hidden ? null : { ...t, trackTitle: text(x.title) ? x.title : t.trackTitle }) : t; }).filter(Boolean);
    if (a.tracks.length) cat.albums.push(a);
  }
  if (Object.keys(e.albums).length) cat.albums.sort((x, y) => x.title.localeCompare(y.title, 'vi', { numeric: true }));
  cat.stats = { albums: cat.albums.length, tracks: cat.albums.reduce((n, a) => n + a.tracks.length, 0) };
  albums.clear(); tracks.clear(); byKey.clear();
  for (const a of cat.albums) {
    a.key = plain(a.title + ' ' + a.author + ' ' + (a.original || '') + ' ' + (a.reader || ''));
    a.total = 0;
    a.ids = a.tracks.map((t, i) => {
      const id = hash(decodeURI(t.mp3Url)); a.total += t.duration || 0;
      tracks.set(id, { id, album: a, n: i + 1, title: t.trackTitle, url: t.mp3Url, dur: t.duration || 0, key: plain(t.trackTitle) });
      return id;
    });
    albums.set(a.albumId, a); byKey.set(keyOf(a.albumId), a);
  }
}

/* ---------------------------------------------------------- bìa và màu */
const cover = a => a.coverUrl
  ? `<span class="cv"><img src="${esc(a.coverUrl)}" alt="" loading="lazy" decoding="async"><span>${esc(a.title)}</span></span>`
  : `<span class="cv no"><span>${esc(a.title)}</span></span>`;
addEventListener('error', e => { // ảnh hỏng hoặc bị chặn: thay bằng bìa sơn thủy
  const i = e.target; if (i.tagName !== 'IMG') return;
  const c = i.closest('.cv'); if (c) { c.classList.add('no'); i.remove(); }
}, true);
const fillCover = (el, a) => { el.outerHTML = cover(a).replace('<span class="cv', `<span id="${el.id}" class="cv`); };
const INKS = ['#4a3b22', '#3b3a2a', '#4a2f26', '#2d3a38', '#43332f', '#38342c'];
const tones = {};
function tone(a, el) {
  const base = INKS[parseInt(hash(a.albumId), 36) % INKS.length];
  el.style.setProperty('--tone', tones[a.albumId] || base);
  if (tones[a.albumId] || !a.coverUrl || cat.cors.image === false) return;
  const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => {
    try { // canvas chỉ đọc được khi máy chủ cho phép CORS, nếu không thì giữ màu mực
      const c = document.createElement('canvas'); c.width = c.height = 12;
      const x = c.getContext('2d'); x.drawImage(im, 0, 0, 12, 12);
      const d = x.getImageData(0, 0, 12, 12).data; let r = 0, g = 0, b = 0, w = 0;
      for (let i = 0; i < d.length; i += 4) { const k = 1 + Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); r += d[i] * k; g += d[i + 1] * k; b += d[i + 2] * k; w += k; }
      const m = 88 / Math.max(r / w, g / w, b / w, 1);
      tones[a.albumId] = `rgb(${[r, g, b].map(v => Math.round(v / w * m)).join()})`; el.style.setProperty('--tone', tones[a.albumId]);
    } catch { /* giữ màu mặc định */ }
  };
  im.src = a.coverUrl;
}

/* ---------------------------------------------------------- trình phát */
// Một thẻ <audio> duy nhất cho cả phiên. Đổi bài bằng cách đổi src ngay trong sự
// kiện "ended": iOS coi đó là cùng một phiên phát nên không chặn khi khoá màn hình.
// KHÔNG nối qua AudioContext: iOS treo AudioContext lúc khoá máy, và tiếng từ máy
// chủ khác không có CORS sẽ bị câm.
const au = $('#au');
let Q = { ids: [], order: [], i: 0, name: '', href: '#/' };
let cur = null, loaded = false, wantPlay = false, pending = 0, fails = 0, lastSave = 0, dragging = false;
const canFade = (() => { const a = document.createElement('audio'); a.volume = .5; return a.volume === .5; })();

const playedPct = id => { const p = pos[id]; if (!p) return 0; return p[3] ? 100 : p[1] ? Math.min(100, p[0] / p[1] * 100) : 0; };
function savePos(done) {
  if (!cur || !loaded) return;
  const d = isFinite(au.duration) && au.duration || cur.dur, t = done ? 0 : au.currentTime;
  if (!done && t < 1) return;
  pos[cur.id] = [Math.round(t), Math.round(d), Date.now(), done || (d && t > d - 12) ? 1 : 0];
  store.set('pos', pos); store.set('last', { id: cur.id, ids: Q.ids.length <= 400 ? Q.ids : null, name: Q.name, href: Q.href });
  lastSave = Date.now();
}
const resumeAt = id => { const p = pos[id]; return p && !p[3] && p[0] > 5 ? p[0] : 0; };

function makeOrder(ids, first) {
  const o = ids.map((_, i) => i);
  if (!set.shuffle) return o;
  for (let i = o.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [o[i], o[j]] = [o[j], o[i]]; }
  if (first >= 0) { o.splice(o.indexOf(first), 1); o.unshift(first); }
  return o;
}
function playList(ids, at, name, href, from) {
  ids = ids.filter(id => tracks.has(id)); if (!ids.length) return;
  if (at < 0) at = set.shuffle ? Math.random() * ids.length | 0 : 0;
  Q = { ids, order: makeOrder(ids, at), i: 0, name, href };
  Q.i = Q.order.indexOf(at);
  load(true, from);
}
function load(play, from) {
  const id = Q.ids[Q.order[Q.i]]; cur = tracks.get(id); if (!cur) return;
  pending = from ?? resumeAt(id);
  loaded = true; wantPlay = play;
  au.src = offline.has(id) ? offlineUrl(id) : cur.url;
  au.defaultPlaybackRate = au.playbackRate = set.rate;
  au.preservesPitch = au.webkitPreservesPitch = true;
  if (play) start();
  meta(); paint();
}
function start() {
  wantPlay = true;
  const p = au.play();
  if (p) p.catch(e => { if (e.name === 'NotAllowedError') { wantPlay = false; toast('Chạm nút phát để tiếp tục'); paintState(); } });
}
function toggle() {
  if (!cur) return;
  if (!loaded) return load(true);
  if (au.paused) { if (au.error) return load(true, au.currentTime || resumeAt(cur.id)); start(); } else { wantPlay = false; au.pause(); }
}
function step(d, auto) {
  if (!cur) return;
  if (d < 0 && loaded && au.currentTime > 5 && !auto) return seekTo(0);
  let i = Q.i + d;
  if (i < 0 || i >= Q.order.length) {
    if (set.repeat === 'all' || (!auto && d < 0)) i = (i + Q.order.length) % Q.order.length;
    else { if (auto) { wantPlay = false; paintState(); } else toast(d > 0 ? 'Đây là tập cuối' : 'Đây là tập đầu'); return; }
  }
  if (!auto) savePos();
  Q.i = i; load(auto || wantPlay || !au.paused);
}
function seekTo(t) {
  if (!cur) return;
  if (!loaded) { pos[cur.id] = [t, cur.dur, Date.now(), 0]; load(false, t); return; }
  const d = isFinite(au.duration) ? au.duration : cur.dur;
  t = Math.max(0, Math.min(t, d ? d - .5 : t));
  if (au.readyState < 1) pending = t; else au.currentTime = t;
  posState(); paintTime();
}
const skip = s => seekTo((loaded ? (au.readyState < 1 ? pending : au.currentTime) : resumeAt(cur.id)) + s);

au.addEventListener('loadedmetadata', () => {
  if (pending && pending < au.duration - 5) au.currentTime = pending;
  pending = 0; au.playbackRate = set.rate; posState(); paintTime();
});
au.addEventListener('playing', () => { fails = 0; paintState(); posState(); });
au.addEventListener('play', paintState);
au.addEventListener('waiting', () => paintState(true));
au.addEventListener('pause', () => { savePos(); paintState(); });
au.addEventListener('ratechange', posState);
au.addEventListener('seeked', () => { savePos(); posState(); });
au.addEventListener('timeupdate', () => {
  checkSleep();
  if (Date.now() - lastSave > 5000 && !au.paused) savePos();
  if (!document.hidden) paintTime();
});
au.addEventListener('ended', () => { // mọi việc ở đây phải chạy liền mạch, không await
  savePos(true);
  if (sleep && sleep.end) { stopSleep(true); wantPlay = false; paint(); return; }
  if (set.repeat === 'one') { au.currentTime = 0; start(); return; }
  step(1, true); refreshRows();
});
au.addEventListener('error', () => {
  if (!loaded || !cur) return;
  const t = au.currentTime || pending || resumeAt(cur.id);
  if (!navigator.onLine && !offline.has(cur.id)) { retryAt = { id: cur.id, t }; toast('Mất mạng. Sẽ phát tiếp khi có mạng lại.'); return paintState(); }
  fails++;
  if (fails === 1) return void setTimeout(() => load(wantPlay, t), 1200);
  if (fails <= 4 && wantPlay && Q.i < Q.order.length - 1) { toast('Không mở được tập này, chuyển sang tập kế'); Q.i++; return load(true); }
  wantPlay = false; toast('Máy chủ nguồn chưa trả lời. Mời bạn thử lại sau.'); paintState();
});
let retryAt = null;
addEventListener('online', () => { if (retryAt && cur && cur.id === retryAt.id && wantPlay) load(true, retryAt.t); retryAt = null; });
addEventListener('pagehide', () => savePos());
document.addEventListener('visibilitychange', () => { if (document.hidden) savePos(); else { paintTime(); paintState(); } });

/* ---------------------------------------------------------- màn hình khoá */
const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
const local = f => new URL(f, location.href).href;
const fallbackArt = [{ src: local('img/bia-512.png'), sizes: '512x512', type: 'image/png' }];
function meta() {
  if (!ms || !cur) return;
  const a = cur.album, me = cur;
  const info = art => { ms.metadata = new MediaMetadata({ title: me.title, artist: a.author || a.category, album: a.title, artwork: art }); };
  if (!a.coverUrl) info(fallbackArt);
  else {
    info(['96x96', '128x128', '192x192', '256x256', '384x384', '512x512'].map(sizes => ({ src: a.coverUrl, sizes, type: /\.png/i.test(a.coverUrl) ? 'image/png' : /\.webp/i.test(a.coverUrl) ? 'image/webp' : 'image/jpeg' })));
    const im = new Image(); im.onerror = () => { if (cur === me) info(fallbackArt); }; im.src = a.coverUrl;
  }
}
function posState() {
  if (!ms || !ms.setPositionState || !loaded) return;
  const d = au.duration; if (!isFinite(d) || !d) return;
  try { ms.setPositionState({ duration: d, playbackRate: au.playbackRate || 1, position: Math.min(au.currentTime, d) }); } catch { /* bỏ qua */ }
}
function handlers() {
  if (!ms) return;
  const on = (k, f) => { try { ms.setActionHandler(k, f); } catch { /* máy không hỗ trợ */ } };
  on('play', () => { if (au.paused) toggle(); }); on('pause', () => { wantPlay = false; au.pause(); });
  on('stop', () => { wantPlay = false; au.pause(); });
  const tr = set.lock !== 'skip', sk = set.lock !== 'track';
  on('previoustrack', tr ? () => step(-1) : null); on('nexttrack', tr ? () => step(1) : null);
  on('seekbackward', sk ? e => skip(-(e.seekOffset || 15)) : null); on('seekforward', sk ? e => skip(e.seekOffset || 15) : null);
  on('seekto', e => { if (e.fastSeek && au.fastSeek) au.fastSeek(e.seekTime); else seekTo(e.seekTime); });
}

/* ---------------------------------------------------------- hẹn giờ tắt */
let sleep = null; // {at} | {end:true}
function setSleep(v) { sleep = v; au.volume = 1; paintSleep(); }
function stopSleep(quiet) { sleep = null; au.volume = 1; paintSleep(); if (!quiet) toast('Đã tắt hẹn giờ'); }
function checkSleep() {
  if (!sleep) return;
  const left = sleep.end ? (au.duration - au.currentTime) / (au.playbackRate || 1) : (sleep.at - Date.now()) / 1000;
  if (left <= 0 && !sleep.end) { wantPlay = false; au.pause(); savePos(); stopSleep(true); return; }
  if (canFade && left < 10) au.volume = Math.max(0, Math.min(1, left / 10)); else if (au.volume !== 1) au.volume = 1;
}
setInterval(() => { checkSleep(); if (sleep && !document.hidden) paintSleep(); }, 1000);
function paintSleep() {
  const b = $('#bSleep'); b.classList.toggle('on', !!sleep);
  $('span', b).textContent = !sleep ? 'Hẹn giờ' : sleep.end ? 'Hết tập' : clock((sleep.at - Date.now()) / 1000);
}

/* ---------------------------------------------------------- nghe khi mất mạng */
const offline = new Set();
const offlineUrl = id => local(`offline/${id}.mp3`);
let job = null; // {album, done, total, stop}
async function readOffline() {
  if (!('caches' in window)) return;
  try { for (const r of await (await caches.open('pa-audio')).keys()) offline.add(r.url.split('/').pop().replace('.mp3', '')); } catch { /* bỏ qua */ }
}
const canOffline = () => 'serviceWorker' in navigator && 'caches' in window && navigator.serviceWorker.controller;
async function saveTrack(id, signal) {
  const r = await fetch(tracks.get(id).url, { mode: 'cors', credentials: 'omit', signal });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  await (await caches.open('pa-audio')).put(new URL(offlineUrl(id)).pathname, new Response(await r.blob(), { headers: { 'Content-Type': 'audio/mpeg' } }));
  offline.add(id);
}
async function download(ids, album) {
  if (job) return toast('Đang tải một danh sách khác');
  if (cat.cors.audio === false) return blockedSheet(ids);
  if (!canOffline()) return toast('Hãy tải lại trang một lần rồi thử lại');
  const todo = ids.filter(id => !offline.has(id));
  if (!todo.length) return toast('Đã tải đủ');
  try { navigator.storage.persist && navigator.storage.persist(); } catch { /* không bắt buộc */ }
  const ctl = new AbortController();
  job = { album, done: 0, total: todo.length, stop: () => ctl.abort() }; paintJob();
  try {
    for (const id of todo) { await saveTrack(id, ctl.signal); job.done++; paintJob(); }
    toast(`Đã tải ${todo.length} tập`);
  } catch (e) {
    if (e.name === 'AbortError') toast('Đã dừng tải');
    else if (e.name === 'QuotaExceededError') toast('Máy hết chỗ trống cho ứng dụng');
    else if (e instanceof TypeError && navigator.onLine) blockedSheet(ids);
    else toast('Tải bị ngắt. Mời bạn thử lại.');
  }
  job = null; paintJob(); refreshRows();
}
async function removeOffline(ids) {
  const c = await caches.open('pa-audio');
  for (const id of ids) { await c.delete(new URL(offlineUrl(id)).pathname); offline.delete(id); }
  toast('Đã xoá bản tải'); route();
}
function blockedSheet(ids) {
  sheet(`<h3>Lưu file gốc về máy</h3><p>Máy chủ ph.tinhtong.vn không cho lưu thẳng vào ứng dụng. Chạm tên tập để mở file gốc, rồi chọn Chia sẻ, Lưu vào Tệp để nghe khi mất mạng.</p>` +
    ids.slice(0, 200).map(id => { const t = tracks.get(id); return `<a class="op" href="${esc(t.url)}" target="_blank" rel="noopener">${ic('down')}<span>${esc(t.title)}</span></a>`; }).join(''));
}
function paintJob() {
  const el = $('#dl'); if (!el) return;
  const a = albums.get(el.dataset.id); if (!a) return;
  const n = a.ids.filter(id => offline.has(id)).length;
  el.innerHTML = job && job.album === a.albumId ? `<span>Đang tải ${job.done + 1}/${job.total} tập, hãy giữ ứng dụng mở</span><button data-act="dl-stop">Dừng</button>`
    : n ? `<span>${n}/${a.ids.length} tập nghe được khi mất mạng</span><button data-act="dl-del" data-id="${a.albumId}">Xoá bản tải</button>` : '';
  el.hidden = !el.innerHTML;
}

/* ---------------------------------------------------------- vẽ trình phát */
let painted = null;
function paint() {
  if (!cur) return;
  $('#mini').hidden = false;
  if (painted !== cur.album.albumId) { painted = cur.album.albumId; fillCover($('#miniCv'), cur.album); fillCover($('#npCv'), cur.album); }
  tone(cur.album, $('#np'));
  $('#miniT').textContent = $('#npT').textContent = cur.title;
  $('#miniS').textContent = cur.album.title; $('#npA').textContent = cur.album.author || cur.album.category;
  $('#npFrom').textContent = Q.name || cur.album.title; $('#npFrom').href = Q.href;
  $('#npFav').classList.toggle('on', fav.includes('t:' + cur.id));
  paintModes(); paintState(); paintTime(); refreshRows();
}
function paintModes() {
  $('#bShuf').classList.toggle('on', set.shuffle);
  const r = $('#bRep'); r.classList.toggle('on', set.repeat !== 'off'); $('em', r).textContent = set.repeat === 'one' ? '1' : '';
  r.setAttribute('aria-label', { off: 'Không lặp', one: 'Lặp một tập', all: 'Lặp toàn bộ' }[set.repeat]);
  $('#spd').textContent = String(set.rate).replace('.', ',') + '×';
}
function paintState(wait) {
  const on = !au.paused && loaded;
  for (const b of document.querySelectorAll('.pp')) {
    $('use', b).setAttribute('href', on ? '#i-pause' : '#i-play'); b.setAttribute('aria-label', on ? 'Tạm dừng' : 'Phát');
    b.classList.toggle('busy', wait === true && on);
  }
  if (ms) ms.playbackState = on ? 'playing' : 'paused';
}
const seek = $('#seek');
function paintTime() {
  if (!cur) return;
  const d = loaded && isFinite(au.duration) && au.duration || cur.dur || 0;
  const t = loaded ? (au.readyState < 1 ? pending : au.currentTime) : resumeAt(cur.id), p = d ? t / d * 100 : 0;
  $('#miniBar').style.width = p + '%';
  if (dragging) return;
  seek.value = p * 10; seek.style.setProperty('--v', p + '%'); seek.setAttribute('aria-valuetext', clock(t));
  $('#tNow').textContent = clock(t); $('#tLeft').textContent = '−' + clock(d - t);
}
seek.addEventListener('input', () => { dragging = true; const d = au.duration || cur.dur || 0; seek.style.setProperty('--v', seek.value / 10 + '%'); $('#tNow').textContent = clock(seek.value / 1000 * d); $('#tLeft').textContent = '−' + clock(d - seek.value / 1000 * d); });
seek.addEventListener('change', () => { dragging = false; seekTo(seek.value / 1000 * (au.duration || cur.dur || 0)); });

/* ---------------------------------------------------------- mẫu giao diện */
const albCard = a => `<a class="alb" href="#/kinh/${esc(a.albumId)}">${cover(a)}<b>${esc(a.title)}</b><small>${esc(a.author || a.category)}</small></a>`;
const trackRow = (t, i, o = {}) => {
  const p = playedPct(t.id), done = p >= 100;
  return `<div class="tk${cur && cur.id === t.id ? ' cur' : ''}${done ? ' done' : ''}" data-t="${t.id}"><button class="go" data-act="play" data-i="${i}"><span class="n">${o.num ?? t.n}</span><span><b>${esc(t.title)}</b><small>${sub(t, p, done, o.album)}</small></span></button><button class="ic" data-act="track-more" data-id="${t.id}" aria-label="Thêm lựa chọn cho ${esc(t.title)}">${ic('more')}</button></div>`;
};
const sub = (t, p, done, al) => `${al ? `<span style="overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${esc(t.album.title)}</span>` : ''}<span>${t.dur ? clock(t.dur) : ''}</span>${done ? ic('check') + 'Đã nghe' : p > 0 ? `<span class="p"><i style="width:${p}%"></i></span>` : ''}${offline.has(t.id) ? ic('down') : ''}`;
function refreshRows() {
  for (const r of document.querySelectorAll('.tk[data-t]')) {
    const t = tracks.get(r.dataset.t); if (!t) continue;
    const p = playedPct(t.id), done = p >= 100;
    r.classList.toggle('cur', !!cur && cur.id === t.id); r.classList.toggle('done', done);
    $('small', r).innerHTML = sub(t, p, done, r.closest('[data-al]'));
  }
}
// Vẽ từng đợt khi cuộn tới, để hàng nghìn mục vẫn cuộn mượt.
let pagers = [];
function paged(box, items, tpl, size = 30) {
  let n = 0; const end = document.createElement('div'); end.className = 'more';
  const add = () => { box.insertAdjacentHTML('beforeend', items.slice(n, n + size).map((x, i) => tpl(x, n + i)).join('')); n += size; if (n >= items.length) { io.disconnect(); end.remove(); } };
  const io = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { add(); if (n < items.length) { io.unobserve(end); io.observe(end); } } }, { rootMargin: '900px' });
  box.after(end); add(); if (n < items.length) io.observe(end); pagers.push(io);
}
let playCtx = { ids: [], name: '', href: '#/' }; // danh sách mà nút phát trong trang đang trỏ tới
const recent = () => { // mỗi bộ kinh một mục, tập nghe gần nhất
  const seen = new Set();
  return Object.entries(pos).filter(([id]) => tracks.has(id)).sort((a, b) => b[1][2] - a[1][2]).map(([id, p]) => {
    let t = tracks.get(id); if (seen.has(t.album.albumId)) return null; seen.add(t.album.albumId);
    if (p[3]) { const nx = t.album.ids[t.n]; if (!nx) return null; t = tracks.get(nx); }
    return t;
  }).filter(Boolean).slice(0, 12);
};
const resumeCard = t => `<button class="resume" data-act="resume" data-id="${t.id}">${cover(t.album)}<span class="tx"><b>${esc(t.title)}</b><small>${esc(t.album.title)}</small><small>${resumeAt(t.id) ? 'Còn ' + span((pos[t.id][1] || t.dur) - pos[t.id][0]) : 'Tập kế tiếp'}</small></span><span class="pg"><i style="width:${playedPct(t.id)}%"></i></span></button>`;

/* ---------------------------------------------------------- các trang */
const view = $('#view');
let filter = '';
function home() {
  const rc = recent();
  view.innerHTML = `<div class="hero"><span class="seal" lang="zh" aria-hidden="true">法音</span><h1>Pháp Âm</h1><p>${cat.stats.albums} bộ kinh, ${cat.stats.tracks.toLocaleString('vi')} tập. Tắt màn hình vẫn nghe.</p><a class="find" href="#/tim">${ic('search')}Tìm tên kinh, dịch giả, tên phẩm</a></div>
  <div class="chips" role="group" aria-label="Lọc">${FILTERS.filter(f => !f[0] || cat.albums.some(a => pass(a, f[0]))).map(f => `<button data-act="filter" data-f="${f[0]}" class="${filter === f[0] ? 'on' : ''}" aria-pressed="${filter === f[0]}">${f[1]}</button>`).join('')}</div><div id="body"></div>`;
  const b = $('#body');
  const shelf = (name, f) => { const l = cat.albums.filter(a => pass(a, f)); return l.length ? `<section><div class="sh"><h2>${name}</h2>${l.length > 2 ? `<button data-act="filter" data-f="${f}">Xem cả ${l.length}</button>` : ''}</div><div class="row">${l.slice(0, 14).map(albCard).join('')}</div></section>` : ''; };
  if (!filter) b.innerHTML = (rc.length ? `<section><div class="sh"><h2>Nghe tiếp</h2></div><div class="row">${rc.map(resumeCard).join('')}</div></section>` : '')
    + shelf('Kinh điển Đại thừa', 'dai-thua') + shelf('Kinh tạng Nguyên thủy', 'tieu-thua') + MASTERS.map(m => shelf(m[1].replace('HT.', 'Hòa thượng'), m[0])).join('')
    + `<section><div class="sh"><h2>Tất cả bộ kinh</h2><span>${cat.albums.length}</span></div><div class="grid" id="all"></div></section>`;
  else { const l = cat.albums.filter(a => pass(a, filter)); b.innerHTML = `<section><div class="sh"><h2>${FILTERS.find(f => f[0] === filter)[1]}</h2><span>${l.length} bộ</span></div><div class="grid" id="all"></div></section>`; }
  paged($('#all'), cat.albums.filter(a => pass(a, filter)), albCard);
  b.insertAdjacentHTML('beforeend', `<p class="note">${cat.complete ? '' : 'Danh mục hiện mới có các bộ chọn trước, kho đầy đủ sẽ có sau lần quét đầu tiên. '}Âm thanh phát trực tiếp từ <a href="https://ph.tinhtong.vn/Home/MP3" target="_blank" rel="noopener">ph.tinhtong.vn</a>, công đức thuộc về những vị đã thu âm và chia sẻ.</p>`);
}

let q = '';
function search() {
  view.innerHTML = `<div class="hd"><h1>Tìm kinh</h1></div><div class="pad"><label class="find">${ic('search')}<input id="q" type="search" placeholder="Pháp Hoa, Trí Tịnh, Phổ Môn" aria-label="Tìm tên kinh, dịch giả, tên phẩm" autocomplete="off" enterkeyhint="search"></label></div><div id="res"></div>`;
  const i = $('#q'); i.value = q; let tm;
  i.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { q = i.value; results(); }, 180); });
  i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); });
  results(); if (!q && matchMedia('(pointer:fine)').matches) i.focus();
}
function results() {
  const r = $('#res'), w = plain(q).split(' ').filter(Boolean); pagers.forEach(p => p.disconnect()); pagers = [];
  if (!w.length) { r.innerHTML = `<section><div class="sh"><h2>Gợi ý</h2></div><div class="pad sug" style="padding-top:0">${['Phổ Môn', 'Địa Tạng', 'Hoa Nghiêm', 'Lăng Nghiêm', 'Trung Bộ', 'Pháp Cú', 'A Di Đà', 'Niệm Phật'].filter(s => find(plain(s).split(' ')).n).map(s => `<button data-act="sug">${s}</button>`).join('')}</div></section>`; return; }
  const f = find(w);
  if (!f.n) { r.innerHTML = `<div class="empty"><h3>Không thấy “${esc(q.trim())}”</h3>Bạn thử ít chữ hơn, gõ không dấu cũng được.</div>`; return; }
  r.innerHTML = (f.a.length ? `<section><div class="sh"><h2>Bộ kinh</h2><span>${f.a.length}</span></div><div id="ra"></div></section>` : '') + (f.t.length ? `<section><div class="sh"><h2>Phẩm và tập</h2><span>${f.t.length}</span></div><div id="rt" data-al="1"></div></section>` : '');
  if (f.a.length) paged($('#ra'), f.a, a => `<a class="li" href="#/kinh/${esc(a.albumId)}">${cover(a)}<span class="tx"><b>${esc(a.title)}</b><small>${esc([a.author, a.ids.length + ' tập'].filter(Boolean).join(', '))}</small></span></a>`, 12);
  if (f.t.length) { playCtx = null; paged($('#rt'), f.t, t => trackRow(t, t.n - 1, { album: true }), 40); }
}
function find(w) {
  const ph = w.join(' '), score = k => (k.startsWith(ph) ? 0 : (' ' + k).includes(' ' + ph) ? 1 : 2);
  const hit = k => { const s = ' ' + k; return w.every(x => s.includes(' ' + x)); };
  const a = cat.albums.filter(x => hit(x.key)).sort((x, y) => score(x.key) - score(y.key));
  const t = []; for (const x of tracks.values()) if (hit(x.key)) t.push(x);
  t.sort((x, y) => score(x.key) - score(y.key));
  return { a, t, n: a.length + t.length };
}

function top(title, back) { return `<div class="top" id="top"><button class="ic" data-act="back" data-to="${back}" aria-label="Quay lại">${ic('left')}</button><b>${esc(title)}</b></div>`; }
function album(id) {
  const a = getAlbum(id); if (!a) return lost();
  id = a.albumId;
  playCtx = { ids: a.ids, name: a.title, href: '#/kinh/' + id };
  const heard = a.ids.filter(i => pos[i] && pos[i][3]).length;
  view.innerHTML = top(a.title, '#/') + `<div class="ah">${cover(a).replace('loading="lazy" ', '')}<div><h1>${esc(a.title)}</h1>${a.author ? `<p class="by">${esc(a.author)}</p>` : ''}
    <p class="mt">${esc([a.category, a.ids.length + ' tập', a.total ? span(a.total) : '', heard ? `đã nghe ${heard}` : ''].filter(Boolean).join(' · '))}</p>${a.original ? `<p class="mt">${esc(a.original)}</p>` : ''}${a.reader ? `<p class="mt">Người đọc: ${esc(a.reader)}</p>` : ''}
    <div class="acts"><button class="btn" data-act="play-all">${ic('play')}${heard || a.ids.some(i => resumeAt(i)) ? 'Nghe tiếp' : 'Phát tất cả'}</button><button class="ic" data-act="play-shuffle" aria-label="Phát ngẫu nhiên">${ic('shuffle')}</button><button class="ic fav ${fav.includes('a:' + id) ? 'on' : ''}" data-act="fav" data-k="a:${esc(id)}" aria-label="Yêu thích bộ kinh">${ic('heart')}</button><button class="ic" data-act="dl-all" data-id="${esc(id)}" aria-label="${cat.cors.audio === false ? 'Lưu file gốc về máy' : 'Tải cả bộ để nghe khi mất mạng'}">${ic('down')}</button><button class="ic" data-act="ed-album" data-id="${esc(id)}" aria-label="Sửa thông tin bộ kinh">${ic('pen')}</button></div><div class="dl" id="dl" data-id="${esc(id)}" hidden></div></div></div>
    ${a.ids.length > 30 ? `<div class="jump"><label class="find">${ic('search')}<input id="jq" type="search" placeholder="Tìm trong ${a.ids.length} tập" aria-label="Tìm trong bộ kinh"></label></div>` : ''}<div id="tks"></div>`;
  tone(a, $('.ah')); paintJob();
  const draw = l => { pagers.forEach(p => p.disconnect()); pagers = []; document.querySelectorAll('.more').forEach(x => x.remove()); $('#tks').innerHTML = ''; paged($('#tks'), l, t => trackRow(t, t.n - 1), 60); };
  const all = a.ids.map(i => tracks.get(i)); draw(all);
  const j = $('#jq'); if (j) { let tm; j.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { const s = plain(j.value); draw(s ? all.filter(t => String(t.n) === s || t.key.includes(s)) : all); if (!$('#tks').children.length) $('#tks').innerHTML = '<div class="empty">Không có tập nào khớp.</div>'; }, 180); }); }
}

function library(tab = 'dang-nghe') {
  const T = [['dang-nghe', 'Đang nghe'], ['playlist', 'Playlist'], ['yeu-thich', 'Yêu thích'], ['ghi-chu', 'Ghi chú'], ['da-tai', 'Đã tải']].filter(t => t[0] !== 'da-tai' || cat.cors.audio !== false || offline.size);
  view.innerHTML = `<div class="hd"><h1>Tủ kinh</h1><button class="ic" data-act="settings" aria-label="Cài đặt">${ic('gear')}</button></div><div class="seg">${T.map(t => `<a href="#/tu-kinh/${t[0]}" class="${t[0] === tab ? 'on' : ''}">${t[1]}</a>`).join('')}</div><div id="lib"></div>`;
  const b = $('#lib'), empty = (h, p) => { b.insertAdjacentHTML('beforeend', `<div class="empty"><h3>${h}</h3>${p}</div>`); };
  const rows = (ids, name) => { playCtx = { ids, name, href: '#/tu-kinh/' + tab }; const box = document.createElement('div'); box.dataset.al = 1; b.append(box); paged(box, ids.map(i => tracks.get(i)), (t, i) => trackRow(t, i, { album: true, num: i + 1 }), 50); };
  if (tab === 'dang-nghe') {
    const ids = Object.entries(pos).filter(([id]) => tracks.has(id)).sort((x, y) => y[1][2] - x[1][2]).slice(0, 200).map(x => x[0]);
    ids.length ? rows(ids, 'Đang nghe') : empty('Chưa nghe tập nào', 'Những tập bạn nghe sẽ nằm ở đây, kèm đúng chỗ đang dừng.');
  } else if (tab === 'playlist') {
    b.innerHTML = `<button class="li" data-act="pl-new"><span class="sq">${ic('plus')}</span><b>Tạo playlist mới</b></button>` + lists.map(l => `<a class="li" href="#/playlist/${l.id}"><span class="sq">${ic('list')}</span><span class="tx"><b>${esc(l.name)}</b><small>${l.tracks.filter(i => tracks.has(i)).length} tập</small></span></a>`).join('');
  } else if (tab === 'yeu-thich') {
    const as = fav.filter(k => k[0] === 'a').map(k => getAlbum(k.slice(2))).filter(Boolean), ts = fav.filter(k => k[0] === 't' && tracks.has(k.slice(2))).map(k => k.slice(2));
    if (as.length) b.insertAdjacentHTML('beforeend', `<div class="grid" style="padding-top:14px;padding-bottom:14px">${as.map(albCard).join('')}</div>`);
    if (ts.length) rows(ts, 'Yêu thích'); if (!as.length && !ts.length) empty('Chưa có mục yêu thích', 'Chạm hình trái tim ở bộ kinh hoặc tập kinh để giữ lại.');
  } else if (tab === 'ghi-chu') {
    const l = notes.filter(n => tracks.has(n.track)).sort((x, y) => y.at - x.at);
    b.innerHTML = l.map(n => { const t = tracks.get(n.track); return `<div class="tk"><button class="go" style="grid-template-columns:62px 1fr" data-act="note-go" data-id="${n.id}"><span class="n on">${clock(n.t)}</span><span><b>${esc(n.text || 'Đoạn tâm đắc')}</b><small>${esc(t.title)}, ${esc(t.album.title)}</small></span></button><button class="ic" data-act="note-del" data-id="${n.id}" aria-label="Xoá ghi chú">${ic('x')}</button></div>`; }).join('');
    if (!l.length) empty('Chưa có ghi chú', 'Khi đang nghe, chạm “Ghi chú” để đánh dấu đoạn kinh tâm đắc.');
  } else {
    const ids = [...offline].filter(i => tracks.has(i)).sort((x, y) => { const s = tracks.get(x), t = tracks.get(y); return s.album.title.localeCompare(t.album.title, 'vi') || s.n - t.n; });
    ids.length ? rows(ids, 'Đã tải') : empty('Chưa tải tập nào', 'Mở một bộ kinh rồi chạm mũi tên xuống để nghe khi mất mạng.');
  }
}
function playlist(id) {
  const l = lists.find(x => x.id === id); if (!l) return lost();
  const ids = l.tracks.filter(i => tracks.has(i)); playCtx = { ids, name: l.name, href: '#/playlist/' + id, list: id };
  view.innerHTML = top(l.name, '#/tu-kinh/playlist') + `<div class="ah" style="padding-bottom:10px"><div><h1>${esc(l.name)}</h1><p class="mt">${ids.length} tập${ids.length ? ' · ' + span(ids.reduce((s, i) => s + tracks.get(i).dur, 0)) : ''}</p><div class="acts">${ids.length ? `<button class="btn" data-act="play-all">${ic('play')}Phát tất cả</button><button class="ic" data-act="play-shuffle" aria-label="Phát ngẫu nhiên">${ic('shuffle')}</button>` : ''}<button class="ic" data-act="pl-more" data-id="${id}" aria-label="Tuỳ chọn playlist">${ic('more')}</button></div></div></div><div id="tks" data-al="1"></div>`;
  if (ids.length) paged($('#tks'), ids.map(i => tracks.get(i)), (t, i) => trackRow(t, i, { album: true, num: i + 1 }), 60);
  else $('#tks').innerHTML = '<div class="empty"><h3>Playlist còn trống</h3>Chạm ba chấm ở một tập kinh, chọn “Thêm vào playlist”.</div>';
}
const lost = () => { view.innerHTML = '<div class="empty" style="padding-top:140px"><h3>Không tìm thấy trang này</h3><p style="margin-bottom:16px">Bộ kinh có thể đã đổi tên ở trang nguồn.</p><a class="btn" href="#/">Về trang chủ</a></div>'; };

const scrolls = {}; let here = null;
function route() {
  const h = location.hash || '#/', [, p, x] = h.split('/');
  if (here && here !== h) scrolls[here] = scrollY;
  const same = here === h; const keep = same ? scrollY : scrolls[h] || 0; here = h;
  pagers.forEach(o => o.disconnect()); pagers = [];
  if (p === 'kinh') album(decodeURIComponent(x || '')); else if (p === 'tim') search(); else if (p === 'tu-kinh') library(x); else if (p === 'playlist') playlist(x); else home();
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === (p === 'playlist' ? 'tu-kinh' : p === 'kinh' ? 'home' : p || 'home')));
  scrollTo(0, keep); stuck();
}
const stuck = () => { const t = $('#top'); if (t) t.classList.toggle('stuck', scrollY > 260); };
addEventListener('scroll', stuck, { passive: true });
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
addEventListener('hashchange', () => { closeAll(); route(); });

/* ---------------------------------------------------------- bảng chọn */
const sh = $('#sheet'), np = $('#np');
function sheet(html) { sh.innerHTML = html; if (!sh.open) sh.showModal(); sh.scrollTop = 0; }
const closeAll = () => { if (sh.open) sh.close(); if (np.open) np.close(); };
sh.addEventListener('click', e => { if (e.target === sh) sh.close(); });
{ // vuốt xuống để thu nhỏ trình phát
  let y0 = null, x0 = 0;
  np.addEventListener('touchstart', e => { y0 = np.scrollTop <= 0 && !e.target.closest('input') ? e.touches[0].clientY : null; x0 = e.touches[0].clientX; }, { passive: true });
  np.addEventListener('touchend', e => { if (y0 !== null && e.changedTouches[0].clientY - y0 > 90 && Math.abs(e.changedTouches[0].clientX - x0) < 90) np.close(); });
}
let toastTm; const toastEl = $('#toast'); // giữ sẵn: bảng chọn vẽ lại sẽ gỡ nó khỏi trang
function toast(s) { const t = toastEl; (sh.open ? sh : np.open ? np : document.body).append(t); t.textContent = s; void t.offsetWidth; t.classList.add('show'); clearTimeout(toastTm); toastTm = setTimeout(() => t.classList.remove('show'), 2800); }
const op = (act, icon, text, o = {}) => `<button class="op ${o.on ? 'on' : ''}" data-act="${act}"${o.d || ''}>${icon ? ic(icon) : ''}<span>${text}${o.small ? `<small>${o.small}</small>` : ''}</span>${o.on ? ic('check') : ''}</button>`;
function trackSheet(id) {
  const t = tracks.get(id), d = ` data-id="${id}"`, f = fav.includes('t:' + id), li = playCtx && playCtx.list;
  sheet(`<h3>${esc(t.title)}</h3><p>${esc(t.album.title)}</p>` + op('pl-pick', 'plus', 'Thêm vào playlist', { d }) + op('fav', 'heart', f ? 'Bỏ yêu thích' : 'Yêu thích', { d: ` data-k="t:${id}" data-close="1"` })
    + (offline.has(id) ? op('t-undl', 'x', 'Xoá bản tải', { d }) : op('t-dl', 'down', cat.cors.audio === false ? 'Lưu file gốc về máy' : 'Tải để nghe khi mất mạng', { d }))
    + (pos[id] && pos[id][3] ? op('t-new', 'back', 'Đánh dấu chưa nghe', { d }) : op('t-done', 'check', 'Đánh dấu đã nghe', { d }))
    + (li && lists.find(l => l.id === li)?.tracks.includes(id) ? op('pl-up', 'prev', 'Đưa lên trên', { d }) + op('pl-rm', 'x', 'Bỏ khỏi playlist này', { d }) : '')
    + `<a class="op" href="#/kinh/${esc(t.album.albumId)}">${ic('lib')}<span>Mở bộ kinh</span></a>` + op('ed-track', 'pen', 'Sửa tên hoặc xoá tập này', { d }));
}
const SUG = ['Thời khóa tụng niệm sáng', 'Thời khóa tụng niệm tối', 'Kinh nghe trước khi ngủ'];
function nameSheet(title, val, btn, done) {
  sheet(`<h3>${title}</h3><form><input type="text" id="plName" value="${esc(val)}" placeholder="Tên playlist" maxlength="80" aria-label="Tên playlist">${val ? '' : `<div class="sug">${SUG.filter(s => !lists.some(l => l.name === s)).map(s => `<button type="button">${s}</button>`).join('')}</div>`}<button class="btn w">${btn}</button></form>`);
  const f = $('form', sh); f.addEventListener('click', e => { if (e.target.closest('.sug button')) $('#plName').value = e.target.textContent; });
  f.addEventListener('submit', e => { e.preventDefault(); const v = $('#plName').value.trim(); if (!v) return toast('Đặt tên cho playlist'); done(v); });
}
const saveLists = () => store.set('lists', lists);
function newList(name, id) { const l = { id: Date.now().toString(36), name, tracks: id ? [id] : [] }; lists.unshift(l); saveLists(); sh.close(); toast(id ? `Đã thêm vào ${name}` : `Đã tạo ${name}`); if (!np.open) route(); }

/* ---------------------------------------------------------- chỉnh sửa có mật mã */
// Mật mã không nằm trong mã nguồn, chỉ có dấu băm PBKDF2-SHA256 kèm muối.
const LOCK = {"salt": "7YqxXWivIN2oaYUI+Lg6tA==", "it": 600000, "hash": "5dWqNkhSq2WvRP/whiTQED8AIjht90dU1+sF6Fynmhs="};
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let unlocked = false, relock;
async function checkCode(code) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const got = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(LOCK.salt), iterations: LOCK.it }, k, 256)), want = b64(LOCK.hash);
  let d = 0; for (let i = 0; i < want.length; i++) d |= got[i] ^ want[i]; return d === 0;
}
const keepOpen = () => { clearTimeout(relock); relock = setTimeout(() => { unlocked = false; }, 15 * 60000); };
function withCode(then) {
  if (unlocked) { keepOpen(); return then(); }
  if (!(window.crypto && crypto.subtle)) return toast('Cần mở bằng địa chỉ https để chỉnh sửa');
  sheet(`<h3>Nhập mật mã</h3><p>Cần mật mã để sửa hoặc xoá kinh trong thư viện.</p><form autocomplete="off"><input type="password" id="code" inputmode="numeric" autocomplete="off" aria-label="Mật mã" aria-describedby="codeMsg"><div id="codeMsg" role="alert" class="msg"></div><button class="btn w">Mở khoá</button></form>`);
  const f = $('form', sh), i = $('#code'), msg = $('#codeMsg'), btn = $('.btn', f); i.focus();
  f.addEventListener('submit', async e => {
    e.preventDefault(); if (btn.disabled) return;
    const bad = store.get('bad', { n: 0, until: 0 }), wait = Math.ceil((bad.until - Date.now()) / 1000);
    if (wait > 0) { msg.textContent = `Sai nhiều lần. Thử lại sau ${wait} giây.`; return; }
    btn.disabled = true; btn.textContent = 'Đang kiểm tra'; let ok = false;
    try { ok = await checkCode(i.value.trim()); } catch { /* coi như sai */ }
    btn.disabled = false; btn.textContent = 'Mở khoá'; i.value = '';
    if (ok) { store.set('bad', { n: 0, until: 0 }); unlocked = true; keepOpen(); return then(); }
    const n = bad.n + 1; store.set('bad', { n: n % 5, until: n >= 5 ? Date.now() + 60000 : 0 });
    msg.textContent = n >= 5 ? 'Sai 5 lần. Thử lại sau 60 giây.' : `Mật mã chưa đúng, còn ${5 - n} lần thử.`; i.focus();
  });
}
function applyEdits() {
  store.set('edits', myEdits); index();
  if (cur) { // danh sách đang phát có thể vừa mất một tập
    const now = cur.id; Q.ids = Q.ids.filter(i => tracks.has(i));
    if (tracks.has(now) && Q.ids.length) { cur = tracks.get(now); const k = Q.ids.indexOf(now); Q.order = makeOrder(Q.ids, k); Q.i = Math.max(0, Q.order.indexOf(k)); if (Q.href === '#/kinh/' + cur.album.albumId) Q.name = cur.album.title; painted = null; meta(); paint(); }
    else { wantPlay = false; au.pause(); au.removeAttribute('src'); au.load(); loaded = false; cur = null; Q = { ids: [], order: [], i: 0, name: '', href: '#/' }; $('#mini').hidden = true; if (np.open) np.close(); }
  }
  paintModes(); route();
}
const srcAlbum = k => raw.albums.find(a => keyOf(a.albumId) === k);
const srcTrack = id => { for (const a of raw.albums) for (const t of a.tracks) if (hash(decodeURI(t.mp3Url)) === id) return { t, a }; };
function putEdit(kind, key, patch) { myEdits[kind] = myEdits[kind] || {}; myEdits[kind][key] = { ...myEdits[kind][key], ...patch }; applyEdits(); }
function editAlbum(id) {
  const a = getAlbum(id), k = keyOf(id), o = srcAlbum(k), touched = merged().albums[k];
  sheet(`<h3>Sửa thông tin bộ kinh</h3><form><label>Tiêu đề<input type="text" id="eT" value="${esc(a.title)}" maxlength="200" required></label><label>Người dịch hoặc tác giả<input type="text" id="eA" value="${esc(a.author)}" maxlength="200" placeholder="HT. Thích Trí Tịnh dịch"></label><label>Người đọc<input type="text" id="eR" value="${esc(a.reader)}" maxlength="400"></label><button class="btn w">Lưu thay đổi</button></form>`
    + (touched ? op('ed-reset', 'back', 'Trả về thông tin gốc', { d: ` data-k="${k}"`, small: esc(o.title) }) : '') + op('ed-del', 'x', 'Xoá khỏi thư viện', { d: ` data-kind="albums" data-k="${k}"` }));
  $('form', sh).addEventListener('submit', e => { e.preventDefault(); const v = s => $(s).value.replace(/\s+/g, ' ').trim(); if (!v('#eT')) return toast('Tiêu đề không được để trống'); putEdit('albums', k, { title: v('#eT'), author: v('#eA'), reader: v('#eR') }); sh.close(); toast('Đã lưu trên máy này'); });
}
function editTrack(id) {
  const t = tracks.get(id), touched = merged().tracks[id];
  sheet(`<h3>Sửa tên tập</h3><p>${esc(t.album.title)}</p><form><label>Tên tập<input type="text" id="eT" value="${esc(t.title)}" maxlength="200" required></label><button class="btn w">Lưu thay đổi</button></form>`
    + (touched ? op('ed-reset', 'back', 'Trả về tên gốc', { d: ` data-t="${id}"`, small: esc(srcTrack(id).t.trackTitle) }) : '') + op('ed-del', 'x', 'Xoá tập này khỏi thư viện', { d: ` data-kind="tracks" data-k="${id}"` }));
  $('form', sh).addEventListener('submit', e => { e.preventDefault(); const v = $('#eT').value.replace(/\s+/g, ' ').trim(); if (!v) return toast('Tên tập không được để trống'); putEdit('tracks', id, { title: v }); sh.close(); toast('Đã lưu trên máy này'); });
}
function manage() {
  const m = merged(), gone = [];
  for (const [k, v] of Object.entries(m.albums)) if (v.hidden) { const a = srcAlbum(k); if (a) gone.push(['albums', k, v.title || a.title, 'Cả bộ, ' + a.tracks.length + ' tập']); }
  for (const [k, v] of Object.entries(m.tracks)) if (v.hidden) { const x = srcTrack(k); if (x) gone.push(['tracks', k, v.title || x.t.trackTitle, x.a.title]); }
  const n = Object.keys(m.albums).length + Object.keys(m.tracks).length;
  sheet(`<h3>Quản lý thư viện</h3><p>${n ? `Đã chỉnh ${n} mục.` : 'Chưa chỉnh mục nào. Mở một bộ kinh rồi chạm hình cây bút để sửa.'} Thay đổi được lưu trên máy này. Muốn mọi người cùng thấy thì đưa lên trang.</p>`
    + (n ? op('ed-copy', 'list', 'Đưa thay đổi lên trang cho mọi người', { small: 'Chép dữ liệu rồi dán vào overrides.json trên GitHub' }) : '')
    + op('ed-lock', 'moon', 'Khoá lại ngay') + (gone.length ? `<p style="padding-top:14px">Đã xoá khỏi thư viện, chạm để khôi phục:</p>` + gone.map(g => op('ed-back', 'plus', esc(g[2]), { d: ` data-kind="${g[0]}" data-k="${g[1]}"`, small: esc(g[3]) })).join('') : ''));
}
const GITHUB = 'https://github.com/chiencbd/phap-am/edit/main/overrides.json';
function shareEdits() {
  const m = merged(), json = JSON.stringify({ version: 1, ...m }, null, 1);
  sheet(`<h3>Đưa thay đổi lên trang</h3><p>1. Chép dữ liệu. 2. Mở overrides.json trên GitHub, xoá hết nội dung cũ, dán vào, chọn Commit changes. Khoảng một phút sau mọi người sẽ thấy.</p><form><textarea id="eJ" readonly aria-label="Dữ liệu chỉnh sửa">${esc(json)}</textarea><button class="btn w">Chép dữ liệu</button><a class="btn q w" href="${GITHUB}" target="_blank" rel="noopener">Mở overrides.json trên GitHub</a></form>`);
  $('form', sh).addEventListener('submit', async e => { e.preventDefault(); try { await navigator.clipboard.writeText(json); toast('Đã chép'); } catch { $('#eJ').select(); toast('Chạm giữ vào khung rồi chọn Chép'); } });
}

/* ---------------------------------------------------------- nút bấm */
const RATES = [.75, 1, 1.25, 1.5, 1.75, 2];
const act = {
  play(b) { const id = b.closest('.tk').dataset.t, t = tracks.get(id); if (cur && cur.id === id && loaded) return np.showModal(); if (playCtx) playList(playCtx.ids, playCtx.ids.indexOf(id), playCtx.name, playCtx.href); else playList(t.album.ids, t.n - 1, t.album.title, '#/kinh/' + t.album.albumId); },
  resume(b) { const t = tracks.get(b.dataset.id); playList(t.album.ids, t.n - 1, t.album.title, '#/kinh/' + t.album.albumId); },
  'play-all'() { // tiếp tục từ tập nghe dở gần nhất của danh sách này
    const l = playCtx.ids; let i = -1, at = 0;
    l.forEach((id, k) => { const p = pos[id]; if (p && p[2] > at) { at = p[2]; i = p[3] ? (k + 1) % l.length : k; } });
    playList(l, i < 0 && !set.shuffle ? 0 : i, playCtx.name, playCtx.href);
  },
  'play-shuffle'() { set.shuffle = true; saveSet(); playList(playCtx.ids, -1, playCtx.name, playCtx.href); toast('Đang phát ngẫu nhiên'); },
  toggle, next: () => step(1), prev: () => step(-1), skip: b => skip(+b.dataset.s),
  shuffle() { set.shuffle = !set.shuffle; saveSet(); const k = Q.order[Q.i]; Q.order = makeOrder(Q.ids, k); Q.i = Q.order.indexOf(k); paintModes(); toast(set.shuffle ? 'Phát ngẫu nhiên' : 'Phát theo thứ tự'); },
  repeat() { set.repeat = { off: 'all', all: 'one', one: 'off' }[set.repeat]; saveSet(); paintModes(); toast({ off: 'Không lặp', all: 'Lặp toàn bộ', one: 'Lặp một tập' }[set.repeat]); },
  'open-np'() { np.showModal(); paintTime(); }, 'close-np'() { np.close(); },
  'np-more'() { trackSheet(cur.id); }, 'track-more'(b) { trackSheet(b.dataset.id); },
  'fav-now'() { act.fav({ dataset: { k: 't:' + cur.id } }); },
  fav(b) { const k = b.dataset.k, on = !fav.includes(k); fav = on ? [k, ...fav] : fav.filter(x => x !== k); store.set('fav', fav); if (b.dataset.close) sh.close(); if (b.classList && b.classList.contains('fav')) b.classList.toggle('on', on); if (cur) $('#npFav').classList.toggle('on', fav.includes('t:' + cur.id)); toast(on ? 'Đã thêm vào Yêu thích' : 'Đã bỏ khỏi Yêu thích'); if (here.includes('yeu-thich')) route(); },
  speed() { sheet(`<h3>Tốc độ đọc</h3><p>Giữ nguyên cao độ giọng đọc.</p><div class="gr">${RATES.map(r => `<button data-act="rate" data-r="${r}" class="${r === set.rate ? 'on' : ''}">${String(r).replace('.', ',')}×</button>`).join('')}</div>`); },
  rate(b) { set.rate = +b.dataset.r; saveSet(); au.defaultPlaybackRate = au.playbackRate = set.rate; paintModes(); sh.close(); },
  sleep() { sheet(`<h3>Hẹn giờ tắt</h3><p>${canFade ? 'Âm lượng nhỏ dần trong 10 giây cuối.' : 'Kinh tự dừng khi hết giờ. iPhone không cho trang web chỉnh âm lượng, nên tiếng không nhỏ dần được.'}</p><div class="gr two">${[15, 30, 45, 60].map(m => `<button data-act="sleep-set" data-m="${m}">${m} phút</button>`).join('')}</div>` + op('sleep-set', 'check', 'Hết tập kinh hiện tại', { d: ' data-m="end"', on: sleep && sleep.end }) + (sleep ? op('sleep-off', 'x', 'Tắt hẹn giờ') : '')); },
  'sleep-set'(b) { const m = b.dataset.m; setSleep(m === 'end' ? { end: true } : { at: Date.now() + m * 60000 }); sh.close(); toast(m === 'end' ? 'Sẽ dừng khi hết tập này' : `Sẽ dừng sau ${m} phút`); },
  'sleep-off'() { sh.close(); stopSleep(); },
  note() {
    const t = Math.floor(loaded ? au.currentTime : resumeAt(cur.id)), id = cur.id;
    sheet(`<h3>Ghi chú tại ${clock(t)}</h3><p>${esc(cur.title)}</p><form><textarea id="noteTx" placeholder="Đoạn kinh này nhắc bạn điều gì?" aria-label="Nội dung ghi chú"></textarea><button class="btn w">Lưu ghi chú</button></form>`);
    $('form', sh).addEventListener('submit', e => { e.preventDefault(); notes.push({ id: Date.now().toString(36), track: id, t, text: $('#noteTx').value.trim(), at: Date.now() }); store.set('notes', notes); sh.close(); toast('Đã lưu trong Tủ kinh, mục Ghi chú'); });
  },
  'note-go'(b) { const n = notes.find(x => x.id === b.dataset.id), t = tracks.get(n.track); playList(t.album.ids, t.n - 1, t.album.title, '#/kinh/' + t.album.albumId, n.t); },
  'note-del'(b) { notes = notes.filter(x => x.id !== b.dataset.id); store.set('notes', notes); route(); toast('Đã xoá ghi chú'); },
  queue() { const s = Math.max(0, Q.i - 3); sheet(`<h3>${esc(Q.name)}</h3><p>Tập ${Q.i + 1}/${Q.order.length}</p>` + Q.order.slice(s, s + 60).map((k, j) => { const t = tracks.get(Q.ids[k]); return op('q-go', '', esc(t.title), { d: ` data-i="${s + j}"`, on: s + j === Q.i, small: t.dur ? clock(t.dur) : '' }); }).join('')); },
  'q-go'(b) { savePos(); Q.i = +b.dataset.i; sh.close(); load(true); },
  filter(b) { filter = b.dataset.f; home(); const c = $('.chips'), on = $('.chips .on'); if (on) c.scrollLeft = on.offsetLeft - 60; scrollTo(0, filter ? c.offsetTop : 0); },
  sug(b) { q = b.textContent; $('#q').value = q; results(); },
  back(b) { if (history.length > 1 && Object.keys(scrolls).length) history.back(); else location.hash = b.dataset.to; },
  'dl-all'(b) { const a = albums.get(b.dataset.id), n = a.ids.filter(i => !offline.has(i)).length; if (cat.cors.audio === false || !n) return download(a.ids, a.albumId);
    const mb = Math.round(a.total * (a.bitrate || 64) / 8 / 1000); sheet(`<h3>Tải ${n} tập để nghe khi mất mạng?</h3><p>${a.total ? `Khoảng ${mb.toLocaleString('vi')} MB cho cả bộ. ` : ''}Nên dùng Wi-Fi và giữ ứng dụng mở trong lúc tải.</p><div class="pad"><button class="btn w" data-act="dl-go" data-id="${esc(a.albumId)}">Tải về</button></div>`); },
  'dl-go'(b) { const a = albums.get(b.dataset.id); sh.close(); download(a.ids, a.albumId); },
  'dl-stop'() { job && job.stop(); }, 'dl-del'(b) { removeOffline(albums.get(b.dataset.id).ids); },
  't-dl'(b) { sh.close(); if (cat.cors.audio !== false) toast('Đang tải tập kinh'); download([b.dataset.id], null); }, 't-undl'(b) { sh.close(); removeOffline([b.dataset.id]); },
  't-done'(b) { const t = tracks.get(b.dataset.id); pos[t.id] = [0, t.dur, Date.now(), 1]; store.set('pos', pos); sh.close(); refreshRows(); }, 't-new'(b) { delete pos[b.dataset.id]; store.set('pos', pos); sh.close(); refreshRows(); },
  'pl-new'() { nameSheet('Playlist mới', '', 'Tạo playlist', n => newList(n)); },
  'pl-pick'(b) { const id = b.dataset.id; if (!lists.length) return nameSheet('Playlist mới', '', 'Tạo và thêm tập này', n => newList(n, id)); sheet(`<h3>Thêm vào playlist</h3>` + op('pl-newwith', 'plus', 'Tạo playlist mới', { d: ` data-id="${id}"` }) + lists.map(l => op('pl-add', 'list', esc(l.name), { d: ` data-id="${id}" data-l="${l.id}"`, small: l.tracks.length + ' tập', on: l.tracks.includes(id) })).join('')); },
  'pl-newwith'(b) { const id = b.dataset.id; nameSheet('Playlist mới', '', 'Tạo và thêm tập này', n => newList(n, id)); },
  'pl-add'(b) { const l = lists.find(x => x.id === b.dataset.l); if (l.tracks.includes(b.dataset.id)) return toast('Tập này đã có trong playlist'); l.tracks.push(b.dataset.id); saveLists(); sh.close(); toast(`Đã thêm vào ${l.name}`); },
  'pl-rm'(b) { const l = lists.find(x => x.id === playCtx.list); l.tracks = l.tracks.filter(i => i !== b.dataset.id); saveLists(); sh.close(); route(); },
  'pl-up'(b) { const l = lists.find(x => x.id === playCtx.list), i = l.tracks.indexOf(b.dataset.id); if (i > 0) { [l.tracks[i - 1], l.tracks[i]] = [l.tracks[i], l.tracks[i - 1]]; saveLists(); } sh.close(); route(); },
  'pl-more'(b) { const d = ` data-id="${b.dataset.id}"`; sheet(`<h3>Tuỳ chọn playlist</h3>` + op('pl-ren', 'note', 'Đổi tên', { d }) + op('pl-del', 'x', 'Xoá playlist', { d })); },
  'pl-ren'(b) { const l = lists.find(x => x.id === b.dataset.id); nameSheet('Đổi tên playlist', l.name, 'Lưu tên', n => { l.name = n; saveLists(); sh.close(); route(); }); },
  'pl-del'(b) { sheet(`<h3>Xoá playlist này?</h3><p>Các tập kinh vẫn còn trong thư viện.</p><div class="pad"><button class="btn w" data-act="pl-delok" data-id="${b.dataset.id}">Xoá playlist</button></div>`); },
  'pl-delok'(b) { lists = lists.filter(x => x.id !== b.dataset.id); saveLists(); sh.close(); location.hash = '#/tu-kinh/playlist'; },
  settings() { const L = [['all', 'Để máy tự chọn', 'Đăng ký đủ mọi nút'], ['track', 'Tập trước, tập sau', 'iPhone hiện nút chuyển tập'], ['skip', 'Tua 15 giây', 'iPhone hiện nút tua lùi, tua tới']];
    sheet(op('manage', 'pen', 'Quản lý thư viện', { small: 'Sửa, khôi phục kinh đã xoá. Cần mật mã.' }) + `<h3 style="padding-top:14px">Nút trên màn hình khoá</h3><p>iPhone chỉ có chỗ cho một cặp nút cạnh nút phát.</p>` + L.map(l => op('lock', '', l[1], { d: ` data-v="${l[0]}"`, small: l[2], on: set.lock === l[0] })).join('') + `<p style="padding-top:14px">Danh mục cập nhật ${new Date(cat.generatedAt).toLocaleDateString('vi')}: ${cat.stats.albums} bộ, ${cat.stats.tracks.toLocaleString('vi')} tập.</p>`); },
  'ed-album'(b) { const id = b.dataset.id; withCode(() => editAlbum(id)); }, 'ed-track'(b) { const id = b.dataset.id; withCode(() => editTrack(id)); },
  manage() { withCode(manage); }, 'ed-copy': shareEdits, 'ed-lock'() { unlocked = false; sh.close(); toast('Đã khoá chỉnh sửa'); },
  'ed-del'(b) { const { kind, k } = b.dataset, name = kind === 'albums' ? getAlbum(k).title : tracks.get(k).title; sheet(`<h3>Xoá khỏi thư viện?</h3><p>${esc(name)}. Bạn có thể khôi phục trong Tủ kinh, Cài đặt, Quản lý thư viện.</p><div class="pad"><button class="btn w" data-act="ed-delok" data-kind="${kind}" data-k="${k}">Xoá khỏi thư viện</button></div>`); },
  'ed-delok'(b) { if (!unlocked) return; const { kind, k } = b.dataset; sh.close(); if (kind === 'albums' && location.hash.startsWith('#/kinh/')) { history.replaceState(null, '', '#/'); here = null; } putEdit(kind, k, { hidden: true }); toast('Đã xoá khỏi thư viện'); },
  'ed-back'(b) { if (!unlocked) return; const { kind, k } = b.dataset; putEdit(kind, k, { hidden: false }); toast('Đã khôi phục'); manage(); },
  'ed-reset'(b) { if (!unlocked) return; const { k, t } = b.dataset; if (t) putEdit('tracks', t, { title: srcTrack(t).t.trackTitle }); else { const o = srcAlbum(k); putEdit('albums', k, { title: o.title, author: o.author, reader: o.reader }); } sh.close(); toast('Đã trả về bản gốc'); },
  lock(b) { set.lock = b.dataset.v; saveSet(); handlers(); sh.close(); toast('Đã đổi nút màn hình khoá'); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && act[b.dataset.act]) return act[b.dataset.act](b);
  const a = e.target.closest('a[href^="#/"]'); if (a) { if (a.getAttribute('href') === location.hash || (a.getAttribute('href') === '#/' && !location.hash)) { closeAll(); if (a.closest('#tabs')) { filter = ''; route(); scrollTo(0, 0); } } }
});
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,button,a') || !cur || sh.open) return;
  if (e.key === ' ') { e.preventDefault(); toggle(); } else if (e.key === 'ArrowLeft') skip(-15); else if (e.key === 'ArrowRight') skip(15);
});

/* ---------------------------------------------------------- khởi động */
(async () => {
  if (navigator.standalone || matchMedia('(display-mode:standalone)').matches) document.documentElement.classList.add('standalone');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  handlers();
  const off = readOffline();
  try { const r = await fetch('catalog.json'); if (!r.ok) throw 0; raw = await r.json(); try { const o = await fetch('overrides.json'); if (o.ok) siteEdits = await o.json(); } catch { /* chưa có chỉnh sửa chung */ } index(); }
  catch { view.innerHTML = '<div class="empty" style="padding-top:140px"><h3>Chưa mở được danh mục kinh</h3><p style="margin-bottom:16px">Kiểm tra mạng rồi thử lại.</p><button class="btn" onclick="location.reload()">Thử lại</button></div>'; return; }
  await off;
  const last = store.get('last');
  if (last && tracks.has(last.id)) { // hiện lại tập đang nghe, chưa tải gì cho tới khi chạm phát
    cur = tracks.get(last.id); const ids = (last.ids || cur.album.ids).filter(i => tracks.has(i)), k = ids.indexOf(last.id);
    Q = { ids, order: makeOrder(ids, k), i: 0, name: last.name || cur.album.title, href: last.href || '#/kinh/' + cur.album.albumId }; Q.i = Math.max(0, Q.order.indexOf(k)); meta(); paint();
  }
  paintModes(); route();
})();
}
