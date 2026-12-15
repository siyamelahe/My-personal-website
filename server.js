require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { load, save, uid } = require('./lib/db');

const PORT = process.env.PORT || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = load();

/* ---------- first-run admin account + secret ---------- */
(function bootstrap() {
  if (!db.admin) {
    const username = process.env.ADMIN_USER || 'admin';
    const password = process.env.ADMIN_PASSWORD || 'ChangeMe123!';
    db.admin = { username, passwordHash: bcrypt.hashSync(password, 12), pv: 1 };
    save();
    console.log(`\n  Admin account created → username: "${username}"`);
    if (!process.env.ADMIN_PASSWORD) {
      console.log('  Password: ChangeMe123!   (change it right away in Dashboard → Settings)\n');
    }
  }
})();

function getSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const f = path.join(__dirname, 'data', '.secret');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(f, 'utf8');
}
const SECRET = getSecret();

/* ---------- app + security ---------- */
const app = express();
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net'],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

/* ---------- helpers ---------- */
const clean = (v, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const bool = (v, dflt = false) => (v === undefined ? dflt : v === true || v === 'true' || v === 'on' || v === '1');
const safeUrl = (v) => {
  const s = clean(v, 500);
  if (!s) return '';
  if (s.startsWith('/uploads/') || s.startsWith('/image/')) return s;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
};
const removeUpload = (url) => {
  if (typeof url === 'string' && url.startsWith('/uploads/')) {
    const f = path.join(UPLOAD_DIR, path.basename(url));
    fs.promises.unlink(f).catch(() => {});
  }
};
const newestFirst = (a, b) => String(b.date || b.createdAt).localeCompare(String(a.date || a.createdAt));

/* ---------- uploads ---------- */
const IMG_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif']);
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, Date.now() + '-' + crypto.randomBytes(6).toString('hex') + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 20 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const ok = file.fieldname === 'cv' ? ext === '.pdf' : IMG_EXT.has(ext) && file.mimetype.startsWith('image/');
    cb(ok ? null : new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname), ok);
  },
});

/* ---------- auth ---------- */
const cookieOpts = { httpOnly: true, sameSite: 'strict', secure: IS_PROD, maxAge: 7 * 24 * 3600 * 1000, path: '/' };

function auth(req, res, next) {
  try {
    const p = jwt.verify(req.cookies.token || '', SECRET);
    if (p.pv !== db.admin.pv) throw new Error('stale');
    req.admin = p;
    next();
  } catch {
    res.status(401).json({ error: 'Not signed in' });
  }
}

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again in 15 minutes.' } });
const contactLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many messages. Please try again later.' } });

app.post('/api/auth/login', loginLimiter, (req, res) => {
  const { username, password } = req.body || {};
  const ok =
    typeof username === 'string' &&
    typeof password === 'string' &&
    username === db.admin.username &&
    bcrypt.compareSync(password, db.admin.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Wrong username or password' });
  const token = jwt.sign({ u: username, pv: db.admin.pv }, SECRET, { expiresIn: '7d' });
  res.cookie('token', token, cookieOpts).json({ ok: true, username });
});
app.post('/api/auth/logout', (req, res) => res.clearCookie('token', { path: '/' }).json({ ok: true }));
app.get('/api/auth/me', auth, (req, res) => res.json({ username: req.admin.u }));
app.post('/api/auth/password', auth, (req, res) => {
  const { current, next, username } = req.body || {};
  if (typeof current !== 'string' || !bcrypt.compareSync(current, db.admin.passwordHash))
    return res.status(400).json({ error: 'Current password is incorrect' });
  if (typeof next !== 'string' || next.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  db.admin.passwordHash = bcrypt.hashSync(next, 12);
  if (clean(username, 40)) db.admin.username = clean(username, 40);
  db.admin.pv += 1; // signs out every other session
  save();
  const token = jwt.sign({ u: db.admin.username, pv: db.admin.pv }, SECRET, { expiresIn: '7d' });
  res.cookie('token', token, cookieOpts).json({ ok: true });
});

/* ---------- public API ---------- */
app.get('/api/profile', (req, res) => {
  const p = db.profile;
  res.json({
    ...p,
    roles: p.roles.split(',').map((s) => s.trim()).filter(Boolean),
    stats: {
      projects: db.works.filter((w) => w.published !== false).length,
      activities: db.activities.filter((a) => a.published !== false).length,
      photos: db.gallery.filter((g) => g.published !== false).length,
    },
  });
});
['works', 'activities', 'gallery'].forEach((name) => {
  app.get('/api/' + name, (req, res) => {
    const items = db[name].filter((i) => i.published !== false).sort(newestFirst);
    if (name === 'works') items.sort((a, b) => Number(!!b.featured) - Number(!!a.featured));
    res.json(items);
  });
});

app.post('/api/contact', contactLimiter, (req, res) => {
  const b = req.body || {};
  if (clean(b.website)) return res.json({ ok: true }); // honeypot: bots fill this hidden field
  const msg = { id: uid(), name: clean(b.name, 120), email: clean(b.email, 200), phone: clean(b.phone, 40), service: clean(b.service, 120), message: clean(b.message, 4000), read: false, createdAt: new Date().toISOString() };
  if (!msg.name || !/^\S+@\S+\.\S+$/.test(msg.email) || msg.message.length < 5)
    return res.status(400).json({ error: 'Please add your name, a valid email and a message.' });
  db.messages.unshift(msg);
  if (db.messages.length > 1000) db.messages.length = 1000;
  save();
  res.json({ ok: true });
});

/* ---------- admin: collections ---------- */
const COLLECTIONS = {
  activities: { fields: ['title', 'category', 'date', 'description'], urls: ['link'], required: ['title'] },
  works: { fields: ['title', 'category', 'description'], urls: ['liveUrl', 'repoUrl'], required: ['title'] },
  gallery: { fields: ['caption', 'category'], urls: [], required: [] },
};
const validC = (req, res, next) => (COLLECTIONS[req.params.c] ? next() : res.status(404).json({ error: 'Unknown collection' }));
const collectionUpload = (req, res, next) =>
  (req.params.c === 'gallery' && req.method === 'POST' ? upload.array('images', 20) : upload.single('image'))(req, res, next);

function applyFields(name, item, body) {
  const cfg = COLLECTIONS[name];
  for (const f of cfg.fields) if (body[f] !== undefined) item[f] = clean(body[f], f === 'description' ? 4000 : 200);
  for (const f of cfg.urls) if (body[f] !== undefined) item[f] = safeUrl(body[f]);
  if (name === 'works') {
    if (body.tech !== undefined) item.tech = clean(body.tech, 300).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12);
    if (body.featured !== undefined) item.featured = bool(body.featured);
  }
  if (body.published !== undefined) item.published = bool(body.published, true);
}

app.get('/api/admin/stats', auth, (req, res) =>
  res.json({
    works: db.works.length,
    activities: db.activities.length,
    gallery: db.gallery.length,
    messages: db.messages.length,
    unread: db.messages.filter((m) => !m.read).length,
  })
);

app.get('/api/admin/profile', auth, (req, res) => res.json(db.profile));
app.put('/api/admin/profile', auth, upload.fields([{ name: 'avatar', maxCount: 1 }, { name: 'cv', maxCount: 1 }]), (req, res) => {
  const b = req.body || {};
  const p = db.profile;
  const short = ['name', 'role', 'roles', 'email', 'phone', 'address', 'experienceYears'];
  for (const f of short) if (b[f] !== undefined) p[f] = clean(b[f], 300);
  for (const f of ['tagline', 'about']) if (b[f] !== undefined) p[f] = clean(b[f], 3000);
  for (const f of ['linkedin', 'facebook', 'instagram', 'github', 'behance']) if (b[f] !== undefined) p[f] = safeUrl(b[f]);
  if (b.freelance !== undefined) p.freelance = bool(b.freelance);
  const files = req.files || {};
  if (files.avatar?.[0]) { removeUpload(p.avatar); p.avatar = '/uploads/' + files.avatar[0].filename; }
  if (files.cv?.[0]) { removeUpload(p.cv); p.cv = '/uploads/' + files.cv[0].filename; }
  save();
  res.json(p);
});

app.get('/api/admin/messages', auth, (req, res) => res.json(db.messages));
app.patch('/api/admin/messages/:id', auth, (req, res) => {
  const m = db.messages.find((x) => x.id === req.params.id);
  if (!m) return res.status(404).json({ error: 'Not found' });
  m.read = bool(req.body?.read, true);
  save();
  res.json(m);
});
app.delete('/api/admin/messages/:id', auth, (req, res) => {
  const i = db.messages.findIndex((x) => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'Not found' });
  db.messages.splice(i, 1);
  save();
  res.json({ ok: true });
});

app.get('/api/admin/:c', auth, validC, (req, res) => res.json([...db[req.params.c]].sort(newestFirst)));

app.post('/api/admin/:c', auth, validC, collectionUpload, (req, res) => {
  const name = req.params.c;
  const cfg = COLLECTIONS[name];
  const body = req.body || {};
  const now = new Date().toISOString();

  if (name === 'gallery') {
    const files = req.files || [];
    const urlImg = safeUrl(body.imageUrl);
    if (!files.length && !urlImg) return res.status(400).json({ error: 'Choose at least one image' });
    const made = [];
    const sources = files.length ? files.map((f) => '/uploads/' + f.filename) : [urlImg];
    for (const image of sources) {
      const item = { id: uid(), image, createdAt: now, published: true };
      applyFields(name, item, body);
      db.gallery.push(item);
      made.push(item);
    }
    save();
    return res.status(201).json(made);
  }

  const item = { id: uid(), createdAt: now, published: true, image: '' };
  if (name === 'works') Object.assign(item, { tech: [], featured: false });
  if (name === 'activities') item.date = now.slice(0, 10);
  applyFields(name, item, body);
  for (const r of cfg.required) if (!item[r]) return res.status(400).json({ error: `"${r}" is required` });
  item.image = req.file ? '/uploads/' + req.file.filename : safeUrl(body.imageUrl);
  db[name].push(item);
  save();
  res.status(201).json(item);
});

app.put('/api/admin/:c/:id', auth, validC, collectionUpload, (req, res) => {
  const name = req.params.c;
  const item = db[name].find((x) => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });
  applyFields(name, item, req.body || {});
  for (const r of COLLECTIONS[name].required) if (!item[r]) return res.status(400).json({ error: `"${r}" is required` });
  if (req.file) { removeUpload(item.image); item.image = '/uploads/' + req.file.filename; }
  else if (req.body?.imageUrl !== undefined && name !== 'gallery') { const u = safeUrl(req.body.imageUrl); if (u !== item.image && (u || bool(req.body.removeImage))) { removeUpload(item.image); item.image = u; } }
  save();
  res.json(item);
});

app.delete('/api/admin/:c/:id', auth, validC, (req, res) => {
  const list = db[req.params.c];
  const i = list.findIndex((x) => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'Not found' });
  removeUpload(list[i].image);
  list.splice(i, 1);
  save();
  res.json({ ok: true });
});

/* ---------- static files ---------- */
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', index: false }));
app.use('/admin', express.static(path.join(__dirname, 'admin')));
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((req, res) => res.status(404).sendFile(path.join(__dirname, 'public', '404.html')));
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File too large (max 8 MB)' : 'Unsupported file. Use JPG, PNG, WebP, GIF (or PDF for the CV).';
    return res.status(400).json({ error: msg });
  }
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

app.listen(PORT, () => {
  console.log(`  Portfolio → http://localhost:${PORT}`);
  console.log(`  Admin     → http://localhost:${PORT}/admin\n`);
});
