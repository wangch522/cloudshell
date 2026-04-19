const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { verifyToken } = require('./auth');

const router = express.Router();
const HOME = process.env.HOME || require('os').homedir();

// JWT auth middleware for file routes
function requireAuth(req, res, next) {
  const auth = req.headers['authorization'] || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token || !verifyToken(token)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// Resolve and validate path stays within HOME
function safePath(rawPath) {
  const resolved = path.resolve(rawPath || HOME);
  if (resolved !== HOME && !resolved.startsWith(HOME + path.sep)) return null;
  return resolved;
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const dest = safePath(req.query.path || req.body.path);
    if (!dest) return cb(new Error('Invalid path'));
    cb(null, dest);
  },
  filename(req, file, cb) {
    cb(null, path.basename(file.originalname));
  },
});
const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

// GET /api/files?path=...  — list directory
router.get('/', requireAuth, (req, res) => {
  const dir = safePath(req.query.path);
  if (!dir) return res.status(400).json({ error: 'Invalid path' });
  fs.readdir(dir, { withFileTypes: true }, (err, entries) => {
    if (err) return res.status(404).json({ error: err.message });
    const result = entries.map((e) => {
      let size = 0;
      let mtime = 0;
      try {
        const stat = fs.statSync(path.join(dir, e.name));
        size = stat.size;
        mtime = stat.mtimeMs;
      } catch {}
      return { name: e.name, type: e.isDirectory() ? 'dir' : 'file', size, mtime };
    });
    res.json({ path: dir, entries: result });
  });
});

// POST /api/files/mkdir  — create directory { path }
router.post('/mkdir', requireAuth, (req, res) => {
  const dir = safePath(req.body.path);
  if (!dir) return res.status(400).json({ error: 'Invalid path' });
  fs.mkdir(dir, { recursive: true }, (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

// POST /api/files/upload  — upload files (multipart, fields: file[], path)
router.post('/upload', requireAuth, upload.array('file[]'), (req, res) => {
  res.json({ ok: true, count: (req.files || []).length });
});

// GET /api/files/download?path=...  — download single file
router.get('/download', requireAuth, (req, res) => {
  const filePath = safePath(req.query.path);
  if (!filePath) return res.status(400).json({ error: 'Invalid path' });
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return res.status(400).json({ error: 'Not a file' });
  } catch {
    return res.status(404).json({ error: 'Not found' });
  }
  res.download(filePath);
});

// POST /api/files/rename  — rename { path, newName }
router.post('/rename', requireAuth, (req, res) => {
  const src = safePath(req.body.path);
  if (!src) return res.status(400).json({ error: 'Invalid path' });
  const newName = path.basename(req.body.newName || '');
  if (!newName) return res.status(400).json({ error: 'Invalid newName' });
  const dest = path.join(path.dirname(src), newName);
  if (!dest.startsWith(HOME)) return res.status(400).json({ error: 'Invalid path' });
  fs.rename(src, dest, (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

// POST /api/files/move  — move { src, dest }
router.post('/move', requireAuth, (req, res) => {
  const src = safePath(req.body.src);
  const dest = safePath(req.body.dest);
  if (!src || !dest) return res.status(400).json({ error: 'Invalid path' });
  fs.rename(src, dest, (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

// DELETE /api/files?path=...  — delete file or directory (recursive)
router.delete('/', requireAuth, (req, res) => {
  const target = safePath(req.query.path);
  if (!target) return res.status(400).json({ error: 'Invalid path' });
  if (target === HOME) return res.status(400).json({ error: 'Cannot delete home directory' });
  fs.rm(target, { recursive: true, force: true }, (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

module.exports = router;
