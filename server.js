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
app.use(express.json({ limit: '4mb' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

const defaultPosts = [
  {
    id: 'yt-initial-1',
    category: 'НОВИНИ',
    title: 'Видео репортаж: Актуална ситуация в Плевен',
    text: 'Официален видео репортаж от канала на Детелин Бързашки.',
    youtube: 'https://www.youtube.com/watch?si=pcx6NHeUbKNNaID8&v=7s4L8eHwKWc&feature=youtu.be',
    facebookUrl: 'https://www.facebook.com/profile.php?id=100080601803953',
    sourceLink: 'https://www.youtube.com/@%D0%94%D0%B5%D1%82%D0%B5%D0%BB%D0%B8%D0%BD%D0%9D%D0%B8%D0%BA%D0%BE%D0%BB%D0%BE%D0%B2-%D0%BB8%D1%8C',
    photos: [],
    date: new Date().toLocaleDateString('bg-BG')
  }
];

function isSafePhoto(val) {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 900000;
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
