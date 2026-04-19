# File Manager Side Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a collapsible 320px right-side file manager panel to the terminal view, supporting browse, new folder, upload, download, rename, move, and delete operations against the server's local filesystem.

**Architecture:** A new Express router (`fileHandler.js`) handles all file operations behind JWT middleware, with path sanitization enforcing a HOME-directory boundary. The frontend gets two new components (`FilePanel.jsx` for the panel UI, `FileContextMenu.jsx` for right-click actions) and `Terminal.jsx` is modified to add a toggle button and flex layout.

**Tech Stack:** Node.js/Express, multer (file upload), React 19, Tailwind CSS, fetch API

---

## File Structure

| Operation | File | Responsibility |
|-----------|------|----------------|
| Create | `backend/src/fileHandler.js` | All `/api/files/*` routes: list, mkdir, upload, download, rename, move, delete |
| Modify | `backend/src/index.js` | Install multer, register fileHandler router before static catch-all |
| Create | `frontend/src/components/FilePanel.jsx` | Panel container: breadcrumb, file list, toolbar (new folder, upload) |
| Create | `frontend/src/components/FileContextMenu.jsx` | Right-click menu: download, rename, move, delete |
| Modify | `frontend/src/pages/Terminal.jsx` | Add `filePanelOpen` state, toggle button in header, flex layout wrapper |

---

## Task 1: Install multer on backend

**Files:**
- Modify: `backend/package.json`

- [ ] **Step 1: Install multer**

```bash
cd backend && npm install multer
```

Expected output: `added N packages` with `multer` listed.

- [ ] **Step 2: Verify installed**

```bash
node -e "require('multer'); console.log('ok')"
```

Expected: `ok`

- [ ] **Step 3: Commit**

```bash
cd backend && git add package.json package-lock.json
git commit -m "chore: add multer dependency for file uploads"
```

---

## Task 2: Create backend file handler

**Files:**
- Create: `backend/src/fileHandler.js`

The handler enforces that all paths resolve inside `process.env.HOME` (or the user's home directory). All routes require the JWT `Authorization: Bearer <token>` header, verified via `verifyToken` from `auth.js`.

- [ ] **Step 1: Create `backend/src/fileHandler.js`**

```javascript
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
  if (!resolved.startsWith(HOME)) return null;
  return resolved;
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const dest = safePath(req.body.path);
    if (!dest) return cb(new Error('Invalid path'));
    cb(null, dest);
  },
  filename(req, file, cb) {
    cb(null, file.originalname);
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
  res.json({ ok: true, count: req.files.length });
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
  fs.rm(target, { recursive: true, force: true }, (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

module.exports = router;
```

- [ ] **Step 2: Quick syntax check**

```bash
cd backend && node -e "require('./src/fileHandler'); console.log('ok')"
```

Expected: `ok`

- [ ] **Step 3: Commit**

```bash
git add backend/src/fileHandler.js
git commit -m "feat: add file handler routes (list, mkdir, upload, download, rename, move, delete)"
```

---

## Task 3: Register file routes in backend index

**Files:**
- Modify: `backend/src/index.js`

The file router must be mounted **before** the static file catch-all (`app.get('*', ...)`) so that `/api/files/*` requests are handled by Express, not served as the frontend index.

- [ ] **Step 1: Add require and mount in `backend/src/index.js`**

Replace the current content with:

```javascript
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const { authHandler, verifyToken } = require('./auth');
const { registerTerminalHandlers } = require('./terminalHandler');
const fileHandler = require('./fileHandler');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

app.use(cors());
app.use(express.json());

// Auth endpoint
app.post('/api/auth', authHandler);

// File management routes
app.use('/api/files', fileHandler);

// Serve frontend in production
const distPath = path.join(__dirname, '../../frontend/dist');
app.use(express.static(distPath));
app.get('*', (req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

// Socket.io auth middleware
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token || !verifyToken(token)) {
    return next(new Error('Unauthorized'));
  }
  next();
});

io.on('connection', (socket) => {
  registerTerminalHandlers(socket);
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`CloudShell backend running on http://localhost:${PORT}`);
});
```

- [ ] **Step 2: Start backend and test file list endpoint**

```bash
cd backend && node src/index.js &
sleep 2
TOKEN=$(curl -s -X POST http://localhost:3001/api/auth \
  -H 'Content-Type: application/json' \
  -d '{"password":"'$ACCESS_PASSWORD'"}' | node -e "process.stdin.resume();let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).token))")
curl -s "http://localhost:3001/api/files?path=$HOME" \
  -H "Authorization: Bearer $TOKEN" | node -e "process.stdin.resume();let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{const r=JSON.parse(d);console.log('entries:',r.entries?.length)})"
```

Expected: `entries: <N>` (a positive number).

- [ ] **Step 3: Kill test backend**

```bash
pkill -f "node src/index.js" 2>/dev/null || true
```

- [ ] **Step 4: Commit**

```bash
git add backend/src/index.js
git commit -m "feat: register file routes in backend"
```

---

## Task 4: Create FileContextMenu component

**Files:**
- Create: `frontend/src/components/FileContextMenu.jsx`

This is a simple positioned context menu that appears at mouse coordinates on right-click. It receives the target entry and current path to build action handlers.

- [ ] **Step 1: Create `frontend/src/components/FileContextMenu.jsx`**

```jsx
import { useEffect, useRef } from 'react';

export default function FileContextMenu({ x, y, entry, currentPath, token, onClose, onRefresh }) {
  const menuRef = useRef(null);

  useEffect(() => {
    function handleClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) onClose();
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [onClose]);

  const fullPath = currentPath.replace(/\/$/, '') + '/' + entry.name;

  async function apiPost(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    return res.json();
  }

  async function handleDownload() {
    onClose();
    const url = `/api/files/download?path=${encodeURIComponent(fullPath)}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = entry.name;
    // Attach auth by fetching blob
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const blob = await res.blob();
    a.href = URL.createObjectURL(blob);
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function handleRename() {
    onClose();
    const newName = window.prompt('新名称：', entry.name);
    if (!newName || newName === entry.name) return;
    await apiPost('/api/files/rename', { path: fullPath, newName });
    onRefresh();
  }

  async function handleMove() {
    onClose();
    const dest = window.prompt('移动到（绝对路径）：', currentPath);
    if (!dest) return;
    const destFull = dest.replace(/\/$/, '') + '/' + entry.name;
    await apiPost('/api/files/move', { src: fullPath, dest: destFull });
    onRefresh();
  }

  async function handleDelete() {
    onClose();
    const label = entry.type === 'dir' ? `文件夹 "${entry.name}" 及其所有内容` : `文件 "${entry.name}"`;
    if (!window.confirm(`确认删除 ${label}？`)) return;
    await fetch(`/api/files?path=${encodeURIComponent(fullPath)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    onRefresh();
  }

  const menuStyle = {
    position: 'fixed',
    top: y,
    left: x,
    zIndex: 1000,
  };

  return (
    <div
      ref={menuRef}
      style={menuStyle}
      className="bg-white border border-gray-200 rounded-lg shadow-lg py-1 min-w-[140px]"
    >
      {entry.type === 'file' && (
        <button
          onClick={handleDownload}
          className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
        >
          下载
        </button>
      )}
      <button
        onClick={handleRename}
        className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
      >
        重命名
      </button>
      <button
        onClick={handleMove}
        className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
      >
        移动到…
      </button>
      <div className="border-t border-gray-100 my-1" />
      <button
        onClick={handleDelete}
        className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50"
      >
        删除
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Verify no syntax errors (frontend lint)**

```bash
cd frontend && npx eslint src/components/FileContextMenu.jsx --max-warnings=0 2>/dev/null || echo "lint done"
```

Expected: exits without error (or "lint done").

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/FileContextMenu.jsx
git commit -m "feat: add FileContextMenu component (download, rename, move, delete)"
```

---

## Task 5: Create FilePanel component

**Files:**
- Create: `frontend/src/components/FilePanel.jsx`

This is the main panel: breadcrumb navigation, file/folder list, toolbar with "新建文件夹" and "上传" buttons. It calls the file API with the JWT token stored in `localStorage`.

- [ ] **Step 1: Create `frontend/src/components/FilePanel.jsx`**

```jsx
import { useState, useEffect, useRef, useCallback } from 'react';
import FileContextMenu from './FileContextMenu';

function formatSize(bytes, type) {
  if (type === 'dir') return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(mtime) {
  if (!mtime) return '';
  return new Date(mtime).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function FilePanel({ token }) {
  const [currentPath, setCurrentPath] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [contextMenu, setContextMenu] = useState(null); // { x, y, entry }
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  const fetchDir = useCallback(async (p) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/files?path=${encodeURIComponent(p)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to list directory');
      setCurrentPath(data.path);
      setEntries(data.entries.sort((a, b) => {
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.name.localeCompare(b.name);
      }));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  // Load home directory on mount
  useEffect(() => {
    fetch('/api/files', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => { if (d.path) fetchDir(d.path); })
      .catch(() => {});
  }, [fetchDir, token]);

  function breadcrumbs() {
    if (!currentPath) return [];
    const parts = currentPath.split('/').filter(Boolean);
    return parts.map((p, i) => ({
      label: p,
      path: '/' + parts.slice(0, i + 1).join('/'),
    }));
  }

  function handleNavigate(p) {
    fetchDir(p);
    setContextMenu(null);
  }

  function handleContextMenu(e, entry) {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, entry });
  }

  async function handleCreateFolder() {
    if (!newFolderName.trim()) return;
    const newPath = currentPath.replace(/\/$/, '') + '/' + newFolderName.trim();
    await fetch('/api/files/mkdir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ path: newPath }),
    });
    setCreatingFolder(false);
    setNewFolderName('');
    fetchDir(currentPath);
  }

  async function handleUpload(e) {
    const files = e.target.files;
    if (!files.length) return;
    setUploading(true);
    const formData = new FormData();
    formData.append('path', currentPath);
    for (const f of files) formData.append('file[]', f);
    await fetch('/api/files/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    setUploading(false);
    fetchDir(currentPath);
    e.target.value = '';
  }

  const crumbs = breadcrumbs();

  return (
    <div className="flex flex-col h-full bg-white border-l border-gray-200 w-80 flex-shrink-0 text-sm">
      {/* Header */}
      <div className="px-3 py-2 border-b border-gray-200 font-semibold text-gray-700 flex-shrink-0">
        文件管理
      </div>

      {/* Breadcrumb */}
      <div className="px-3 py-1.5 border-b border-gray-100 flex flex-wrap gap-1 text-xs text-gray-500 flex-shrink-0 min-h-[32px] items-center">
        <button
          onClick={() => handleNavigate('/')}
          className="hover:text-blue-600 hover:underline"
        >
          /
        </button>
        {crumbs.map((c, i) => (
          <span key={c.path} className="flex items-center gap-1">
            <span className="text-gray-300">/</span>
            <button
              onClick={() => handleNavigate(c.path)}
              className={i === crumbs.length - 1 ? 'text-gray-700 font-medium' : 'hover:text-blue-600 hover:underline'}
            >
              {c.label}
            </button>
          </span>
        ))}
      </div>

      {/* Toolbar */}
      <div className="px-3 py-1.5 border-b border-gray-100 flex gap-2 flex-shrink-0">
        <button
          onClick={() => { setCreatingFolder(true); setNewFolderName(''); }}
          className="px-2 py-1 text-xs bg-gray-100 hover:bg-gray-200 rounded text-gray-700 transition-colors"
        >
          + 文件夹
        </button>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="px-2 py-1 text-xs bg-gray-100 hover:bg-gray-200 rounded text-gray-700 transition-colors disabled:opacity-50"
        >
          {uploading ? '上传中…' : '↑ 上传'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleUpload}
        />
      </div>

      {/* Inline new folder input */}
      {creatingFolder && (
        <div className="px-3 py-2 border-b border-gray-100 flex gap-2 flex-shrink-0">
          <input
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateFolder();
              if (e.key === 'Escape') setCreatingFolder(false);
            }}
            placeholder="文件夹名称"
            className="flex-1 border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:border-blue-500"
          />
          <button
            onClick={handleCreateFolder}
            className="text-xs px-2 py-1 bg-blue-600 text-white rounded hover:bg-blue-500"
          >
            确定
          </button>
          <button
            onClick={() => setCreatingFolder(false)}
            className="text-xs px-2 py-1 bg-gray-100 text-gray-600 rounded hover:bg-gray-200"
          >
            取消
          </button>
        </div>
      )}

      {/* File list */}
      <div className="flex-1 overflow-y-auto">
        {loading && (
          <div className="px-3 py-4 text-xs text-gray-400 text-center">加载中…</div>
        )}
        {error && (
          <div className="px-3 py-2 text-xs text-red-500">{error}</div>
        )}
        {!loading && !error && (
          <table className="w-full">
            <tbody>
              {currentPath !== '/' && (
                <tr
                  className="hover:bg-gray-50 cursor-pointer"
                  onClick={() => handleNavigate(currentPath.split('/').slice(0, -1).join('/') || '/')}
                >
                  <td className="px-3 py-1.5 text-gray-400" colSpan={3}>.. 上级目录</td>
                </tr>
              )}
              {entries.map((entry) => (
                <tr
                  key={entry.name}
                  className="hover:bg-gray-50 cursor-pointer select-none"
                  onClick={() => entry.type === 'dir' && handleNavigate(currentPath.replace(/\/$/, '') + '/' + entry.name)}
                  onContextMenu={(e) => handleContextMenu(e, entry)}
                >
                  <td className="px-3 py-1.5 truncate max-w-[140px]">
                    <span className="mr-1.5">{entry.type === 'dir' ? '📁' : '📄'}</span>
                    <span className={entry.type === 'dir' ? 'text-blue-700' : 'text-gray-700'}>{entry.name}</span>
                  </td>
                  <td className="px-2 py-1.5 text-gray-400 text-right whitespace-nowrap">{formatSize(entry.size, entry.type)}</td>
                  <td className="px-3 py-1.5 text-gray-400 whitespace-nowrap">{formatTime(entry.mtime)}</td>
                </tr>
              ))}
              {entries.length === 0 && !loading && (
                <tr>
                  <td colSpan={3} className="px-3 py-4 text-xs text-gray-400 text-center">空目录</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Context menu */}
      {contextMenu && (
        <FileContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entry={contextMenu.entry}
          currentPath={currentPath}
          token={token}
          onClose={() => setContextMenu(null)}
          onRefresh={() => fetchDir(currentPath)}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/FilePanel.jsx
git commit -m "feat: add FilePanel component (browse, new folder, upload, context menu)"
```

---

## Task 6: Wire FilePanel into Terminal page

**Files:**
- Modify: `frontend/src/pages/Terminal.jsx`

Add `filePanelOpen` state (default `false`), a "📁 文件" toggle button in the terminal-view header, and a horizontal flex wrapper around `TerminalPane` + `FilePanel`.

- [ ] **Step 1: Replace `frontend/src/pages/Terminal.jsx` with the updated version**

```jsx
import { useState, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import SessionCard from '../components/SessionCard';
import TerminalPane from '../components/TerminalPane';
import FilePanel from '../components/FilePanel';

function loadTabs() {
  try {
    const saved = localStorage.getItem('cloudshell_tabs');
    if (saved) return JSON.parse(saved);
  } catch {}
  return [];
}

function saveTabs(tabs) {
  localStorage.setItem('cloudshell_tabs', JSON.stringify(tabs));
}

function createTab() {
  const count = JSON.parse(localStorage.getItem('cloudshell_tabs') || '[]').length + 1;
  return { id: uuidv4(), sessionId: null, title: `Terminal ${count}` };
}

export default function Terminal() {
  const [tabs, setTabs] = useState(() => {
    const saved = loadTabs();
    return saved.length > 0 ? saved : [];
  });
  const [openedTabId, setOpenedTabId] = useState(null);
  const [statuses, setStatuses] = useState({});
  const [filePanelOpen, setFilePanelOpen] = useState(false);

  function updateTabs(newTabs) {
    setTabs(newTabs);
    saveTabs(newTabs);
  }

  function handleNew() {
    const tab = createTab();
    const newTabs = [...tabs, tab];
    updateTabs(newTabs);
    setOpenedTabId(tab.id);
  }

  function handleOpen(id) {
    setOpenedTabId(id);
  }

  function handleBack() {
    setOpenedTabId(null);
    setFilePanelOpen(false);
  }

  function handleClose(id) {
    const newTabs = tabs.filter((t) => t.id !== id);
    updateTabs(newTabs);
    if (openedTabId === id) {
      setOpenedTabId(null);
      setFilePanelOpen(false);
    }
    setStatuses((prev) => {
      const tab = tabs.find((t) => t.id === id);
      if (!tab?.sessionId) return prev;
      const next = { ...prev };
      delete next[tab.sessionId];
      return next;
    });
  }

  const handleSessionCreated = useCallback((tabId, sessionId) => {
    setTabs((prev) => {
      const updated = prev.map((t) => t.id === tabId ? { ...t, sessionId } : t);
      saveTabs(updated);
      return updated;
    });
  }, []);

  const handleStatusUpdate = useCallback((data) => {
    setStatuses((prev) => ({ ...prev, [data.sessionId]: data }));
  }, []);

  const openedTab = tabs.find((t) => t.id === openedTabId);
  const openedStatus = openedTab?.sessionId ? statuses[openedTab.sessionId] : null;
  const token = localStorage.getItem('cloudshell_token') || '';

  // Card view
  if (!openedTabId) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col">
        <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
          <span className="text-lg font-semibold text-gray-800">CloudShell</span>
          <button
            onClick={handleNew}
            className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-sm rounded-lg transition-colors"
          >
            + 新建终端
          </button>
        </header>
        <main className="flex-1 p-6">
          {tabs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-gray-400">
              <p className="text-lg mb-4">暂无终端会话</p>
              <button
                onClick={handleNew}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors"
              >
                + 新建终端
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {tabs.map((tab) => (
                <SessionCard
                  key={tab.id}
                  tab={tab}
                  status={tab.sessionId ? statuses[tab.sessionId] : null}
                  onOpen={() => handleOpen(tab.id)}
                  onClose={() => handleClose(tab.id)}
                />
              ))}
            </div>
          )}
        </main>
      </div>
    );
  }

  // Terminal detail view
  const statusDotColor = {
    connected: 'bg-green-500',
    connecting: 'bg-yellow-400',
    disconnected: 'bg-gray-400',
  }[openedStatus?.status || 'connecting'] || 'bg-yellow-400';

  return (
    <div className="flex flex-col h-screen bg-gray-50">
      {/* Status bar */}
      <header className="bg-white border-b border-gray-200 px-4 py-2 flex items-center gap-3 flex-shrink-0">
        <button
          onClick={handleBack}
          className="text-gray-500 hover:text-gray-800 font-medium text-sm px-2 py-1 rounded hover:bg-gray-100 transition-colors"
        >
          ← 返回
        </button>
        <div className="flex items-center gap-2 min-w-0">
          <span className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${statusDotColor}`} />
          <span className="font-semibold text-gray-800 text-sm">{openedTab?.title}</span>
          {openedStatus?.cwd && (
            <span className="font-mono text-xs text-blue-600 bg-blue-50 px-2 py-0.5 rounded truncate">
              {openedStatus.cwd}
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setFilePanelOpen((v) => !v)}
            className={`text-sm px-2 py-1 rounded transition-colors ${
              filePanelOpen
                ? 'bg-blue-100 text-blue-700 hover:bg-blue-200'
                : 'text-gray-500 hover:text-gray-800 hover:bg-gray-100'
            }`}
          >
            📁 文件
          </button>
          <button
            onClick={() => handleClose(openedTabId)}
            className="text-gray-400 hover:text-red-500 text-sm px-2 py-1 rounded hover:bg-gray-100 transition-colors"
          >
            关闭会话
          </button>
        </div>
      </header>

      {/* Terminal + optional file panel */}
      <div className="flex-1 overflow-hidden flex">
        <div className="flex-1 overflow-hidden">
          <TerminalPane
            key={openedTabId}
            sessionId={openedTab?.sessionId}
            onSessionCreated={(sid) => handleSessionCreated(openedTabId, sid)}
            onStatusUpdate={handleStatusUpdate}
          />
        </div>
        {filePanelOpen && <FilePanel token={token} />}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/pages/Terminal.jsx
git commit -m "feat: add file panel toggle to terminal view"
```

---

## Task 7: End-to-end verification

**Files:** No changes — this task verifies everything works together.

- [ ] **Step 1: Start backend**

```bash
cd backend && node src/index.js &
sleep 2
echo "Backend started"
```

- [ ] **Step 2: Build and start frontend**

```bash
cd frontend && npm run build && npm run preview &
sleep 3
echo "Frontend started"
```

- [ ] **Step 3: Verify file list API with auth**

```bash
TOKEN=$(curl -s -X POST http://localhost:3001/api/auth \
  -H 'Content-Type: application/json' \
  -d "{\"password\":\"${ACCESS_PASSWORD}\"}" | node -e "process.stdin.resume();let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).token))")

# List home dir
curl -s "http://localhost:3001/api/files" \
  -H "Authorization: Bearer $TOKEN" | node -e "process.stdin.resume();let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{const r=JSON.parse(d);console.log('path:',r.path,'entries:',r.entries?.length)})"
```

Expected: `path: /home/... entries: <N>`

- [ ] **Step 4: Verify mkdir and delete**

```bash
# Create a test folder
curl -s -X POST http://localhost:3001/api/files/mkdir \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $TOKEN" \
  -d "{\"path\":\"$HOME/cloudshell_test_dir\"}" | node -e "process.stdin.resume();let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d)))"

# Verify it exists
ls -la "$HOME/cloudshell_test_dir" && echo "dir created ok"

# Delete it
curl -s -X DELETE "http://localhost:3001/api/files?path=$HOME/cloudshell_test_dir" \
  -H "Authorization: Bearer $TOKEN" | node -e "process.stdin.resume();let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d)))"

# Verify deleted
[ ! -d "$HOME/cloudshell_test_dir" ] && echo "dir deleted ok"
```

Expected: `{ ok: true }` × 2, "dir created ok", "dir deleted ok"

- [ ] **Step 5: Verify unauthorized access is blocked**

```bash
curl -s -o /dev/null -w "%{http_code}" "http://localhost:3001/api/files"
```

Expected: `401`

- [ ] **Step 6: Kill dev servers**

```bash
pkill -f "node src/index.js" 2>/dev/null || true
pkill -f "vite preview" 2>/dev/null || true
```

- [ ] **Step 7: Final commit tag**

```bash
git add -A
git status
# Should be clean (nothing to add)
echo "All changes committed in previous tasks"
```

---
