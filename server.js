const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'posts.json');

const ADMIN_USER = process.env.ADMIN_USER || 'burzashki129';
const ADMIN_PASS = process.env.ADMIN_PASS || 'ADMIN129';
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(24).toString('hex');

app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' }));
app.get('/', (req, res) => {
  const posts = readPosts();
  const top = posts[0] || {};
  const baseUrl = getBaseUrl(req);
  const ytMatch = typeof top.youtube === "string" ? top.youtube.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{11})/) : null;
  const firstPhoto = Array.isArray(top.photos) ? top.photos[0] : "";
  const ogImage = ytMatch
    ? `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg`
    : (firstPhoto ? (isSafeHttpUrl(firstPhoto) ? firstPhoto : `${baseUrl}/post/${encodeURIComponent(top.id)}/photo.jpg`) : `${baseUrl}/og-default.jpg`);
  const title = escapeHtml(top.title ? `${top.title} | BULGARIA NEWS DEFENSE` : "BULGARIA NEWS DEFENSE | Детелин Бързашки");
  const desc = escapeHtml((top.text || "Официален канал на Детелин Бързашки").slice(0, 220));
  const htmlPath = path.join(__dirname, "public", "index.html");
  let html = fs.readFileSync(htmlPath, "utf8");
  const tags = `
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${desc}">
  <meta property="og:url" content="${escapeHtml(baseUrl)}/">
  <meta property="og:image" content="${escapeHtml(ogImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${escapeHtml(ogImage)}">`;
  html = html.includes("</head>") ? html.replace("</head>", tags + "\n</head>") : html;
  res.type("html").send(html);
});
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

const defaultPosts = [
  {
    id: 'yt-initial-1',
    category: 'НОВИНИ',
    title: 'Видео репортаж: Актуална ситуация в Плевен',
    text: 'Официален видео репортаж от канала на Детелин Бързашки.',
    youtube: 'https://www.youtube.com/watch?si=pcx6NHeUbKNNaID8&v=7s4L8eHwKWc&feature=youtu.be',
    facebookUrl: 'https://www.facebook.com/profile.php?id=100080601803953',
    sourceLink: '',
    photos: [],
    date: new Date().toLocaleDateString('bg-BG')
  }
];

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBaseUrl(req) {
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = req.get('host');
  return `${proto}://${host}`;
}

function isSafePhoto(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 2200000;
  }
  try {
    const u = new URL(trimmed);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function isSafeHttpUrl(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function readPosts() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      fs.writeFileSync(DATA_FILE, JSON.stringify(defaultPosts, null, 2));
      return defaultPosts;
    }
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return defaultPosts;
  }
}

function writePosts(posts) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(posts, null, 2));
}

function signToken(user) {
  const exp = Date.now() + 1000 * 60 * 60 * 24;
  const payload = Buffer.from(JSON.stringify({ user, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function requireAdmin(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!verifyToken(token)) return res.status(401).json({ error: 'Unauthorized' });
  next();
}

app.get('/health', (req, res) => res.status(200).json({ ok: true }));

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  if (username === ADMIN_USER && password === ADMIN_PASS) {
    return res.json({ token: signToken(username) });
  }
  return res.status(401).json({ error: 'Грешно име или парола' });
});

app.get('/api/posts', (req, res) => {
  res.json(readPosts());
});

app.get('/api/posts/:id', (req, res) => {
  const post = readPosts().find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Not found' });
  res.json(post);
});

app.get('/post/:id/photo.jpg', (req, res) => {
  const post = readPosts().find(p => p.id === req.params.id);
  const photo = post && Array.isArray(post.photos) ? post.photos[0] : '';
  if (!photo) return res.status(404).end();

  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(photo);
  if (match) {
    const ext = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase();
    const buf = Buffer.from(match[2], 'base64');
    res.type(`image/${ext}`).send(buf);
    return;
  }
  if (isSafeHttpUrl(photo)) {
    return res.redirect(photo);
  }
  res.status(404).end();
});

app.get('/post/:id', (req, res) => {
  const posts = readPosts();
  const post = posts.find(p => p.id === req.params.id);
  const baseUrl = getBaseUrl(req);

  if (!post) {
    return res.status(404).sendFile(path.join(__dirname, 'public', 'index.html'));
  }

  const postUrl = `${baseUrl}/post/${encodeURIComponent(post.id)}`;
  const firstPhoto = Array.isArray(post.photos) ? post.photos[0] : '';
  const ytMatch = typeof post.youtube === "string" ? post.youtube.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{11})/) : null;
  const ogImage = firstPhoto
    ? (isSafeHttpUrl(firstPhoto) ? firstPhoto : `${baseUrl}/post/${encodeURIComponent(post.id)}/photo.jpg`)
    : (ytMatch ? `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg` : `${baseUrl}/og-default.jpg`);

  const title = escapeHtml(`${post.title} | BULGARIA NEWS DEFENSE`);
  const desc = escapeHtml((post.text || `${post.category} — Детелин Бързашки`).slice(0, 220));
  const safeUrl = escapeHtml(postUrl);
  const safeImg = escapeHtml(ogImage);
  const safeId = escapeHtml(post.id);

  res.status(200).send(`<!doctype html>
<html lang="bg">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="BULGARIA NEWS DEFENSE">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${desc}">
  <meta property="og:url" content="${safeUrl}">
  <meta property="og:image" content="${safeImg}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${desc}">
  <meta name="twitter:image" content="${safeImg}">
  <script>window.location.replace('/?post=${safeId}');</script>
</head>
<body>
  <p>Пренасочване към <a href="/?post=${safeId}">${title}</a>...</p>
</body>
</html>`);
});

app.post('/api/posts', requireAdmin, (req, res) => {
  const { category, title, text, youtube, facebookUrl, sourceLink, photos } = req.body || {};
  if (!title || !['НОВИНИ', 'ОБЩЕСТВО', 'РАЗСЛЕДВАНИЯ'].includes(category)) {
    return res.status(400).json({ error: 'Невалидни данни' });
  }

  const cleanPhotos = Array.isArray(photos)
    ? photos.filter(u => isSafePhoto(u)).slice(0, 3)
    : [];

  const posts = readPosts();
  const post = {
    id: 'p-' + Date.now(),
    category,
    title: String(title).trim(),
    text: String(text || '').trim(),
    youtube: isSafeHttpUrl(youtube) ? youtube.trim() : '',
    facebookUrl: isSafeHttpUrl(facebookUrl) ? facebookUrl.trim() : '',
    sourceLink: isSafeHttpUrl(sourceLink) ? sourceLink.trim() : '',
    photos: cleanPhotos,
    date: new Date().toLocaleDateString('bg-BG')
  };
  posts.unshift(post);
  writePosts(posts);
  res.status(201).json(post);
});

app.delete('/api/posts/:id', requireAdmin, (req, res) => {
  const posts = readPosts().filter(p => p.id !== req.params.id);
  writePosts(posts);
  res.json({ ok: true });
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`BULGARIA NEWS DEFENSE running on port ${PORT}`);
});
