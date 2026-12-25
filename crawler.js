#!/usr/bin/env node
/*
 * crawler.js: quét đệ quy https://ph.tinhtong.vn/Home/MP3 và xuất catalog.json
 *
 *   node crawler.js                     quét, lọc, kiểm tra link, ghi catalog.json
 *   node crawler.js --verify=sample     chỉ kiểm tra tập đầu của mỗi bộ (nhanh)
 *   node crawler.js --verify=none       không kiểm tra link
 *   node crawler.js --all-bitrates      giữ mọi bản 32/64/128kbps thay vì chọn một bản
 *   node crawler.js --out=khac.json     đổi tên file xuất
 *
 * Cần Node.js 18 trở lên, không cần cài thư viện. Nếu trang dựng danh sách tập
 * bằng JavaScript và máy có sẵn Playwright, crawler tự mở trình duyệt để đọc.
 */
'use strict';
const fs = require('fs');

const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v === undefined ? true : v];
}));
const BASE = String(args.base || 'https://ph.tinhtong.vn').replace(/\/$/, '');
const START = BASE + '/Home/MP3';
const OUT = args.out || 'catalog.json';
const VERIFY = args.verify || 'all';
const CONCURRENCY = Number(args.concurrency || 4);
const DELAY = Number(args.delay || 120);
const MIN_ALBUMS = Number(args.min || 20);
const UA = 'Mozilla/5.0 (compatible; PhapAmCatalog/1.0)';

/* ------------------------------------------------------------ văn bản */
const nfc = s => String(s || '').normalize('NFC').replace(/[Ðð]/g, c => (c === 'Ð' ? 'Đ' : 'đ'));
const lower = s => nfc(s).toLowerCase();
const plain = s => lower(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
  .replace(/[^a-z0-9]+/g, ' ').trim();
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…' };
const decode = s => String(s || '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
const strip = h => decode(String(h).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ').trim();
const hash = s => {
  let h = 0x811c9dc5;
  for (const c of Buffer.from(s, 'utf8')) { h ^= c; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
};
const slug = s => plain(s).replace(/ /g, '-').slice(0, 60).replace(/-$/, '');
const seconds = t => t ? t.split(':').reduce((a, b) => a * 60 + Number(b), 0) : null;
// Giữ nguyên tên file có dấu của máy chủ, chỉ mã hoá đúng một lần.
const absUrl = (href, base = START) => {
  let h = decode(href).replace(/\\\//g, '/').replace(/\\u([0-9a-f]{4})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)));
  if (!/%[0-9a-f]{2}/i.test(h)) h = h.replace(/%/g, '%25');
  if (/\/ftp\//i.test(h)) h = h.replace(/#/g, '%23').replace(/\?(?!v=)/g, '%3F');
  return new URL(h, base).href;
};

/* ------------------------------------------------------------ quy tắc lọc */
// "Thiền Tâm" và "Thiện Tâm" giống nhau khi bỏ dấu, nên chuỗi có dấu được so
// nguyên dấu; bản không dấu chỉ dùng cho tên thư mục viết không dấu.
const MASTERS = [
  { id: 'thien-tam', name: 'HT. Thích Thiền Tâm', marked: ['thiền tâm'], bare: ['ht thien tam', 'thich thien tam', 't thien tam'] },
  { id: 'tri-tinh', name: 'HT. Thích Trí Tịnh', marked: ['trí tịnh'], bare: ['thich tri tinh', 'ht tri tinh'] },
  { id: 'tuyen-hoa', name: 'HT. Tuyên Hóa', marked: ['tuyên hóa', 'tuyên hoá'], bare: ['ht tuyen hoa', 'thich tuyen hoa'] },
  { id: 'thien-hoa', name: 'HT. Thích Thiện Hoa', marked: ['thiện hoa'], bare: ['ht thien hoa', 'thich thien hoa'] },
];
const findMaster = text => {
  const l = lower(text), p = ' ' + plain(text) + ' ';
  const ascii = !/[^\x00-\x7f]/.test(l);
  return MASTERS.find(m => m.marked.some(x => l.includes(x)))
    || MASTERS.find(m => m.bare.some(x => p.includes(' ' + x + ' ')) && (ascii || m.id !== 'thien-tam')) || null;
};

const TIEU_THUA = ['truong bo', 'trung bo', 'tuong ung', 'tang chi', 'tieu bo', 'phap cu', 'tu niem xu', 'chuyen phap luan',
  'a ham', 'nikaya', 'mi tien', 'na tien ty kheo', 'milinda', 'nam truyen', 'tieu thua', 'nguyen thuy'];
const DAI_THUA = ['hoa nghiem', 'phap hoa', 'dieu phap lien hoa', 'lang nghiem', 'kim cang', 'kim cuong', 'bat nha', 'dia tang',
  'a di da', 'vo luong tho', 'duy ma cat', 'vien giac', 'lang gia', 'niet ban', 'duoc su', 'pho hien', 'bao tich', 'pho mon',
  'phap bao dan', 'tinh do ngu kinh', 'tinh do tam kinh', 'dai bi tam', 'anh sang hoang kim', 'kim quang minh', 'dai trang nghiem'];
const has = (text, list) => { const p = ' ' + plain(text) + ' '; return list.some(k => p.includes(' ' + k + ' ')); };

// Thư mục gốc lấy trọn vì chính trang nguồn xếp vào Kinh tạng.
const SUTRA_ROOTS = [/^- Kinh$/i, /^- Dai Tang Kinh Tieu Thua/i];
// Không mở: nhạc, tụng niệm nghi lễ, và thư mục riêng của giảng sư khác.
const SKIP_ROOTS = [/Nhac/i, /tung niem/i, /sam tung/i, /tinhkhongphapngu/i, /^- (PS|SC|SB|T|z CS|Duc) /i,
  /^Thanh Si/i, /Chuyen Vang Sanh/i, /Chuyện Vãng Sanh/i, /Sam Giang/i];
const BLACK = ['nhac', 'tan nhac', 'vong co', 'cai luong', 'truyen ke', 'tho'];

function allowRoot(seg) {
  if (SUTRA_ROOTS.some(r => r.test(seg)) || findMaster(seg)) return true;
  return !SKIP_ROOTS.some(r => r.test(seg));
}

/** Trả về {category, master} nếu bộ kinh được giữ, null nếu loại. */
function classify(page) {
  const segs = page.path, root = segs[1] || '';
  const credit = [page.meta.author, page.meta.translator].join(' ');
  const master = findMaster(credit) || findMaster(page.title) || segs.slice(1).map(findMaster).find(Boolean) || null;
  const inSutra = SUTRA_ROOTS.some(r => r.test(root));
  const label = page.title + ' ' + (page.meta.work || '') + ' ' + segs[segs.length - 1];
  if (!inSutra && !master) return null;
  if (BLACK.some(b => plain(page.title).split(' ')[0] === b)) return null;
  let category = 'Tuyển tập Dịch giả';
  if (/Dai Tang Kinh Tieu Thua/i.test(root) || (inSutra && has(label, TIEU_THUA))) category = 'Tiểu thừa';
  else if (inSutra) category = 'Đại thừa';
  // Bản DỊCH kinh của bốn vị vẫn là kinh; bản giảng giải thì thuộc tuyển tập.
  else if (/^kinh /.test(plain(label)) && has(label, DAI_THUA) && !/giang|luoc giai/.test(plain(label))) category = 'Đại thừa';
  return { category, master };
}

/* ------------------------------------------------------------ mạng */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function request(url, opt = {}, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { ...opt, headers: { 'user-agent': UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(30000) });
      if (r.status >= 500 || r.status === 429) throw new Error('HTTP ' + r.status);
      return r;
    } catch (e) {
      if (i >= tries) throw e;
      await sleep(800 * 2 ** i);
    }
  }
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; await fn(items[k], k); }
  }));
}

let browser, triedBrowser = false;
async function render(url) {
  if (!triedBrowser) {
    triedBrowser = true;
    try { browser = await require('playwright').chromium.launch(); console.log('  (dùng Playwright cho trang dựng bằng JavaScript)'); }
    catch { console.log('  (không có Playwright, chỉ đọc HTML tĩnh)'); }
  }
  if (!browser) return null;
  const p = await browser.newPage({ userAgent: UA });
  try {
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await p.waitForSelector('a[href*=".mp3" i]', { timeout: 6000 }).catch(() => {});
    return await p.content();
  } finally { await p.close(); }
}

/* ------------------------------------------------------------ đọc trang */
const pOf = href => {
  const m = decode(href).match(/[?&]p=([^&#]*)/);
  if (!m) return null;
  try { return nfc(decodeURIComponent(m[1].replace(/\+/g, ' '))); } catch { return nfc(m[1].replace(/\+/g, ' ')); }
};

function cleanTrack(raw, file) {
  let t = nfc(raw || '').trim();
  if (!t) t = nfc(file);
  t = t.replace(/\.mp3$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const cut = t.replace(/^\d{3,4}\.\d{2,3}[\s_-]+/, '').replace(/^\d{1,3}[\s.\-)]+(?=\D)/, '').trim();
  return cut || t;
}

function parseTracks(html) {
  const out = [], seen = new Set();
  const add = (href, title, dur) => {
    let url; try { url = absUrl(href); } catch { return; }
    if (seen.has(url)) return; seen.add(url);
    const file = decodeURIComponent(url.split('?')[0].split('/').pop()).replace(/\.mp3$/i, '');
    out.push({ mp3Url: url, trackTitle: cleanTrack(title, file), duration: seconds(dur) });
  };
  // Dạng 1: <li><a href="…mp3">⇩ mp3</a> 33:20 <span>1</span> Tên tập</li>
  const re = /href\s*=\s*(["'])((?:(?!\1).)+?\.mp3(?:\?(?:(?!\1).)*)?)\1/gi;
  const hits = [...html.matchAll(re)];
  hits.forEach((m, i) => {
    let seg = html.slice(m.index, hits[i + 1] ? hits[i + 1].index : m.index + 1500);
    seg = seg.slice(seg.indexOf('>') + 1);
    const li = seg.search(/<\/li>/i);
    if (li > 0) seg = seg.slice(0, li);
    const txt = strip(seg.replace(/<[^>]*$/, ''));
    const d = txt.match(/\b\d{1,3}(?::\d{2}){1,2}\b/);
    const title = d ? txt.slice(d.index + d[0].length).replace(/^\s*\d{1,4}\s+/, '') : '';
    add(m[2], title, d && d[0]);
  });
  // Dạng 2: danh sách phát nằm trong mã nguồn, {title:"…", mp3:"…"}
  for (const m of html.matchAll(/(["'`])((?:https?:|\/|\\\/)(?:(?!\1).)+?\.mp3(?:\?(?:(?!\1).)*)?)\1/gi)) {
    const a = html.lastIndexOf('{', m.index), b = html.indexOf('}', m.index);
    const obj = a >= 0 && b > 0 && b - a < 1500 ? html.slice(a, b) : '';
    const t = obj.match(/(?:title|name|ten)["']?\s*:\s*(["'`])((?:\\.|(?!\1).)*)\1/i);
    const d = obj.match(/["'`>\s](\d{1,3}(?::\d{2}){1,2})\b/);
    add(m[2], t ? strip(t[2].replace(/\\(.)/g, '$1')) : '', d && d[1]);
  }
  return out;
}

function parsePage(html, path) {
  const main = (html.match(/<main[\s\S]*<\/main>/i) || [html])[0];
  const title = strip((main.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [, path[path.length - 1]])[1]);
  const here = path.join('*');
  const folders = [];
  for (const m of main.matchAll(/<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)) {
    const p = pOf(m[2]);
    if (p && p !== here && (here === '' ? p.startsWith('MP3') : p.startsWith(here + '*')))
      folders.push({ path: p.split('*'), url: absUrl(m[2]), label: strip(m[3]) });
  }
  let cover = null;
  for (const m of main.matchAll(/<img\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1[^>]*>/gi)) {
    if (/\.(jpe?g|png|webp)(\?|$)/i.test(m[2]) && !/zalo|icon|logo|qr|banh-xe/i.test(m[2])) { cover = absUrl(m[2]); break; }
  }
  const lines = decode(main.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .split('\n').map(s => nfc(s).replace(/\s+/g, ' ').trim()).filter(Boolean);
  const after = re => { const l = lines.find(x => re.test(x)); return l ? l.replace(re, '').trim() : ''; };
  const ai = lines.findIndex(x => /^Tác giả\s*:/i.test(x));
  const meta = {
    author: after(/^Tác giả\s*:\s*/i), translator: after(/^(Người dịch|Dịch giả|Việt dịch)\s*:\s*/i),
    reader: after(/^(Người đọc|Diễn đọc)\s*:\s*/i), work: ai > 0 && lines[ai - 1].length < 120 ? lines[ai - 1] : '',
  };
  return { title: nfc(title), folders, cover, meta, tracks: parseTracks(html), path };
}

/* ------------------------------------------------------------ quét */
async function crawl() {
  const seen = new Set(), leaves = [], failed = [];
  let level = [{ path: [], url: START, cover: null }], pages = 0, skipped = 0;
  while (level.length) {
    const next = [];
    await pool(level, CONCURRENCY, async node => {
      await sleep(DELAY);
      let page;
      try {
        const r = await request(node.url);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        page = parsePage(await r.text(), node.path);
        if (!page.tracks.length && !page.folders.length) {
          const h = await render(node.url);
          if (h) page = parsePage(h, node.path);
        }
      } catch (e) { failed.push(node.url + '  ' + e.message); return; }
      pages++;
      // Ảnh riêng của thư mục, nếu không có thì thừa kế thư mục cha gần nhất.
      const cover = page.cover || node.cover;
      if (page.tracks.length) leaves.push({ ...page, cover, url: node.url });
      for (const f of page.folders) {
        const key = f.path.join('*');
        if (seen.has(key)) continue; seen.add(key);
        if (f.path.length < 2) continue;
        if (!allowRoot(f.path[1])) { skipped++; continue; }
        next.push({ path: f.path, url: f.url, cover });
      }
    });
    console.log(`  tầng xong: ${pages} trang, ${leaves.length} thư mục có MP3, còn ${next.length} thư mục`);
    level = next;
  }
  return { leaves, pages, skipped, failed };
}

const kbps = s => { const m = String(s).match(/(\d{2,3})\s*kbps/i); return m ? +m[1] : null; };
const noRate = s => nfc(s).replace(/[\s,_-]*\d{2,3}\s*kb(ps)?\b/i, '').replace(/\s+/g, ' ').trim();
// 64kbps nghe rõ và nhẹ; nếu không có thì lấy mức gần nhất.
const rateScore = r => r === 64 ? 0 : r === null ? 1.5 : r > 64 ? 1 + r / 1000 : 2 + (64 - r) / 100;

function build(leaves) {
  const rejected = [], albums = [];
  for (const p of leaves) {
    const c = classify(p);
    if (!c) { rejected.push(p.title); continue; }
    const cleanName = noRate(p.title);
    const translator = p.meta.translator, author = p.meta.author;
    let by = translator ? translator.replace(/^HT\s+/, 'HT. ') + ' dịch' : author.replace(/^HT\s+/, 'HT. ');
    if (!by && c.master) by = c.master.name;
    albums.push({
      albumId: slug(cleanName) + '-' + hash(p.path.join('*')), title: cleanName, author: by, original: translator ? author : '',
      reader: p.meta.reader, category: c.category, master: c.master ? c.master.id : '', coverUrl: p.cover || '',
      bitrate: kbps(p.path[p.path.length - 1]) || kbps(p.path[1]) || null, source: p.url,
      tracks: p.tracks.map((t, i) => ({ trackNumber: i + 1, trackTitle: t.trackTitle, mp3Url: t.mp3Url, duration: t.duration })),
    });
  }
  let kept = albums;
  if (!args['all-bitrates']) {
    const g = new Map();
    for (const a of albums) {
      const k = plain(a.title) + '|' + a.tracks.length;
      if (!g.has(k) || rateScore(a.bitrate) < rateScore(g.get(k).bitrate)) g.set(k, a);
    }
    kept = [...g.values()];
  }
  kept.sort((a, b) => a.title.localeCompare(b.title, 'vi', { numeric: true }));
  return { kept, dup: albums.length - kept.length, rejected };
}

async function verify(albums) {
  if (VERIFY === 'none') return { dead: [], checked: 0, blocked: false };
  const jobs = albums.flatMap(a => (VERIFY === 'sample' ? a.tracks.slice(0, 1) : a.tracks).map(t => ({ a, t })));
  const dead = []; let checked = 0, odd = 0;
  await pool(jobs, CONCURRENCY + 2, async ({ t }) => {
    try {
      const r = await request(t.mp3Url, { method: 'HEAD' }, 3);
      checked++;
      if (r.status === 404 || r.status === 410) { t.dead = true; dead.push(t.mp3Url); } else if (!r.ok) odd++;
    } catch { odd++; }
    if (checked && checked % 1000 === 0) console.log(`  đã kiểm tra ${checked}/${jobs.length} link`);
  });
  for (const a of albums) {
    a.tracks = a.tracks.filter(t => !t.dead);
    a.tracks.forEach((t, i) => { t.trackNumber = i + 1; });
  }
  return { dead, checked, odd };
}

async function cors(url) {
  if (!url) return null;
  try {
    const r = await request(url, { headers: { origin: 'https://example.github.io', range: 'bytes=0-1' } }, 2);
    const v = r.headers.get('access-control-allow-origin');
    r.body && r.body.cancel && r.body.cancel();
    return v === '*' || /example\.github\.io/.test(v || '');
  } catch { return null; }
}

async function main() {
  const t0 = Date.now();
  console.log('Quét ' + START);
  const { leaves, pages, skipped, failed } = await crawl();
  let { kept, dup, rejected } = build(leaves);
  console.log(`\nKiểm tra link (${VERIFY})…`);
  const v = await verify(kept);
  kept = kept.filter(a => a.tracks.length);
  const audio = await cors(kept[0] && kept[0].tracks[0].mp3Url);
  const image = await cors((kept.find(a => a.coverUrl) || {}).coverUrl);

  const count = list => `${String(list.length).padStart(4)} bộ  ${String(list.reduce((n, a) => n + a.tracks.length, 0)).padStart(6)} tập`;
  console.log('\n================ THỐNG KÊ ================');
  console.log(`Trang đã đọc            ${pages} (bỏ qua ${skipped} thư mục ngoài phạm vi)`);
  for (const c of ['Đại thừa', 'Tiểu thừa', 'Tuyển tập Dịch giả']) console.log(c.padEnd(24) + count(kept.filter(a => a.category === c)));
  console.log('------------------------------------------');
  for (const m of MASTERS) console.log(m.name.padEnd(24) + count(kept.filter(a => a.master === m.id)));
  console.log('------------------------------------------');
  console.log('TỔNG'.padEnd(24) + count(kept));
  console.log(`Bản trùng khác bitrate  ${dup} (đã gộp)`);
  console.log(`Loại do ngoài phạm vi   ${rejected.length} thư mục`);
  console.log(`Link hỏng đã bỏ         ${v.dead.length}/${v.checked}` + (v.odd ? `, ${v.odd} link không trả lời rõ (vẫn giữ)` : ''));
  console.log(`CORS                    audio: ${audio ? 'cho phép' : 'không'}, ảnh: ${image ? 'cho phép' : 'không'}`);
  if (failed.length) console.log(`Trang lỗi (${failed.length}):\n  ` + failed.slice(0, 20).join('\n  '));
  console.log(`Thời gian               ${Math.round((Date.now() - t0) / 1000)} giây`);
  if (browser) await browser.close();

  if (kept.length < MIN_ALBUMS) {
    console.error(`\nChỉ thu được ${kept.length} bộ (tối thiểu ${MIN_ALBUMS}). Giữ nguyên ${OUT} cũ.`);
    process.exit(2);
  }
  const catalog = {
    generatedAt: new Date().toISOString(), source: START, complete: true, cors: { audio, image },
    stats: { albums: kept.length, tracks: kept.reduce((n, a) => n + a.tracks.length, 0) }, albums: kept,
  };
  fs.writeFileSync(OUT, JSON.stringify(catalog));
  console.log(`\nĐã ghi ${OUT} (${(fs.statSync(OUT).size / 1048576).toFixed(2)} MB)`);
}

module.exports = { parsePage, classify, findMaster, build, cleanTrack, absUrl, hash, slug, nfc, seconds, MASTERS };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
