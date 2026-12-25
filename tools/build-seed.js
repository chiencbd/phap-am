// Dựng catalog.json khởi đầu từ tools/seed.txt (chép tay từ trang nguồn).
const fs = require('fs'), path = require('path');
const { cleanTrack, hash, slug, seconds } = require('../crawler.js');
const root = 'https://ph.tinhtong.vn';
const enc = p => p.split('/').map(encodeURIComponent).join('/');
const albums = []; let a;
for (const line of fs.readFileSync(path.join(__dirname, 'seed.txt'), 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const f = line.split('|');
  if (f[0] === '#A') {
    const [, title, category, master, author, original, reader, cover, dir] = f, p = ['MP3', ...dir.split('/')].join('*');
    a = { albumId: slug(title) + '-' + hash(p), title, author, original, reader, category, master, coverUrl: cover === '-' ? '' : cover,
      bitrate: +(dir.match(/(\d+)kbps/) || [])[1] || null, source: `${root}/Home/MP3?p=${encodeURIComponent(p).replace(/%20/g, '+')}`, dir, tracks: [] };
    albums.push(a);
  } else a.tracks.push({ trackNumber: a.tracks.length + 1, trackTitle: f[2] || cleanTrack(f[0], f[0]),
    mp3Url: `${root}/ftp/MP3/${enc(a.dir)}/${encodeURIComponent(f[0] + '.mp3')}`, duration: seconds(f[1]) });
}
albums.forEach(x => delete x.dir);
fs.writeFileSync(path.join(__dirname, '..', 'catalog.json'), JSON.stringify({ generatedAt: new Date().toISOString(), source: root + '/Home/MP3',
  complete: false, cors: { audio: null, image: null }, stats: { albums: albums.length, tracks: albums.reduce((n, x) => n + x.tracks.length, 0) }, albums }));
albums.forEach(x => console.log(x.albumId, x.tracks.length));
