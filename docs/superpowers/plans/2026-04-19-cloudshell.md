# CloudShell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a web-based persistent terminal system with password authentication, session persistence, and multi-tab support.

**Architecture:** Node.js backend (Express + socket.io + node-pty) manages PTY sessions in memory with 240-minute auto-cleanup; React frontend (xterm.js + Tailwind) handles auth, multi-tab UI, and session recovery from localStorage.

**Tech Stack:** Node.js, Express, socket.io, node-pty, jsonwebtoken, dotenv / React, Vite, xterm.js, xterm-addon-fit, socket.io-client, Tailwind CSS

---

## File Map

**Backend (`backend/`)**
- `package.json` — dependencies: express, socket.io, node-pty, jsonwebtoken, dotenv, uuid, cors
- `src/index.js` — Express server + socket.io + static file serving
- `src/auth.js` — POST /api/auth handler + JWT sign/verify utilities
- `src/sessionManager.js` — PTY lifecycle: create, reuse, disconnect timer, kill
- `src/terminalHandler.js` — socket event wiring: input, resize, close-session, disconnect

**Frontend (`frontend/`)**
- `package.json` — dependencies: react, react-dom, vite, xterm, xterm-addon-fit, socket.io-client, tailwindcss
- `vite.config.js` — proxy /api and socket to localhost:3001
- `src/main.jsx` — React entry point
- `src/App.jsx` — JWT check → route to Login or Terminal
- `src/pages/Login.jsx` — password form → POST /api/auth → store JWT → navigate
- `src/pages/Terminal.jsx` — tab state management, sessionId persistence
- `src/components/TabBar.jsx` — tab list UI: new/switch/close
- `src/components/TerminalPane.jsx` — xterm.js instance + fitAddon + socket connection

**Root**
- `.env.example` — template with all required vars
- `.gitignore` — node_modules, .env, frontend/dist

---

## Task 1: Project Scaffolding

**Files:**
- Create: `backend/package.json`
- Create: `frontend/package.json`
- Create: `.env.example`
- Create: `.gitignore`

- [ ] **Step 1: Create backend package.json**

```json
{
  "name": "cloudshell-backend",
  "version": "1.0.0",
  "type": "commonjs",
  "main": "src/index.js",
  "scripts": {
    "start": "node src/index.js",
    "dev": "node --watch src/index.js"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^4.19.2",
    "jsonwebtoken": "^9.0.2",
    "node-pty": "^1.0.0",
    "socket.io": "^4.7.5",
    "uuid": "^10.0.0"
  }
}
```

- [ ] **Step 2: Install backend dependencies**

```bash
cd backend && npm install
```

Expected: `node_modules/` created, no errors.

- [ ] **Step 3: Scaffold frontend with Vite**

```bash
cd .. && npm create vite@latest frontend -- --template react
cd frontend && npm install
npm install xterm xterm-addon-fit socket.io-client
npm install -D tailwindcss @tailwindcss/vite
```

- [ ] **Step 4: Create .env.example**

```
ACCESS_PASSWORD=
JWT_SECRET=
PORT=3001
SESSION_TIMEOUT_MINUTES=240
```

- [ ] **Step 5: Create .env (fill in values)**

```
ACCESS_PASSWORD=cloudshell123
JWT_SECRET=super-secret-jwt-key-change-this
PORT=3001
SESSION_TIMEOUT_MINUTES=240
```

- [ ] **Step 6: Create .gitignore**

```
node_modules/
.env
frontend/dist
backend/node_modules
frontend/node_modules
```

- [ ] **Step 7: Commit**

```bash
git add backend/package.json backend/package-lock.json frontend/ .env.example .gitignore
git commit -m "chore: scaffold backend and frontend projects"
```

---

## Task 2: Backend Auth Module

**Files:**
- Create: `backend/src/auth.js`

- [ ] **Step 1: Create `backend/src/auth.js`**

```js
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET;
const ACCESS_PASSWORD = process.env.ACCESS_PASSWORD;

function signToken() {
  return jwt.sign({ authenticated: true }, JWT_SECRET, { expiresIn: '24h' });
}

function verifyToken(token) {
  try {
    jwt.verify(token, JWT_SECRET);
    return true;
  } catch {
    return false;
  }
}

function authHandler(req, res) {
  const { password } = req.body;
  if (!password || password !== ACCESS_PASSWORD) {
    return res.status(401).json({ error: 'Invalid password' });
  }
  const token = signToken();
  res.json({ token });
}

module.exports = { authHandler, verifyToken };
```

- [ ] **Step 2: Test auth logic manually**

Create a temporary test file `backend/test-auth.js`:

```js
process.env.JWT_SECRET = 'test-secret';
process.env.ACCESS_PASSWORD = 'test123';
const { authHandler, verifyToken } = require('./src/auth');

// Test verifyToken
const jwt = require('jsonwebtoken');
const token = jwt.sign({ authenticated: true }, 'test-secret', { expiresIn: '24h' });
console.assert(verifyToken(token) === true, 'valid token should pass');
console.assert(verifyToken('bad-token') === false, 'bad token should fail');
console.log('auth tests passed');
```

Run:
```bash
cd backend && node test-auth.js
```

Expected: `auth tests passed`

- [ ] **Step 3: Remove temporary test file**

```bash
rm backend/test-auth.js
```

- [ ] **Step 4: Commit**

```bash
git add backend/src/auth.js
git commit -m "feat: add JWT auth module"
```

---

## Task 3: Backend Session Manager

**Files:**
- Create: `backend/src/sessionManager.js`

- [ ] **Step 1: Create `backend/src/sessionManager.js`**

```js
const pty = require('node-pty');
const { v4: uuidv4 } = require('uuid');

const sessions = new Map();
const TIMEOUT_MS = (parseInt(process.env.SESSION_TIMEOUT_MINUTES) || 240) * 60 * 1000;

function createSession() {
  const sessionId = uuidv4();
  const ptyProcess = pty.spawn(process.env.SHELL || 'bash', [], {
    name: 'xterm-color',
    cols: 80,
    rows: 24,
    cwd: process.env.HOME,
    env: process.env,
  });
  sessions.set(sessionId, {
    pty: ptyProcess,
    lastActive: Date.now(),
    disconnectTimer: null,
  });
  return sessionId;
}

function getSession(sessionId) {
  return sessions.get(sessionId) || null;
}

function startDisconnectTimer(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return;
  session.disconnectTimer = setTimeout(() => {
    destroySession(sessionId);
  }, TIMEOUT_MS);
}

function clearDisconnectTimer(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return;
  if (session.disconnectTimer) {
    clearTimeout(session.disconnectTimer);
    session.disconnectTimer = null;
  }
}

function destroySession(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return;
  clearDisconnectTimer(sessionId);
  try { session.pty.kill(); } catch {}
  sessions.delete(sessionId);
}

function touchSession(sessionId) {
  const session = sessions.get(sessionId);
  if (session) session.lastActive = Date.now();
}

module.exports = { createSession, getSession, startDisconnectTimer, clearDisconnectTimer, destroySession, touchSession };
```

- [ ] **Step 2: Test session manager manually**

Create `backend/test-session.js`:

```js
process.env.SESSION_TIMEOUT_MINUTES = '240';
process.env.SHELL = '/bin/bash';
process.env.HOME = process.env.HOME || '/root';
const sm = require('./src/sessionManager');

const id = sm.createSession();
console.assert(typeof id === 'string' && id.length > 0, 'should return sessionId');
const session = sm.getSession(id);
console.assert(session !== null, 'should find session');
console.assert(session.pty !== null, 'pty should exist');

sm.startDisconnectTimer(id);
sm.clearDisconnectTimer(id);
sm.destroySession(id);
console.assert(sm.getSession(id) === null, 'session should be gone after destroy');
console.log('sessionManager tests passed');
process.exit(0);
```

Run:
```bash
cd backend && node test-session.js
```

Expected: `sessionManager tests passed`

- [ ] **Step 3: Remove temporary test file**

```bash
rm backend/test-session.js
```

- [ ] **Step 4: Commit**

```bash
git add backend/src/sessionManager.js
git commit -m "feat: add PTY session manager with 240min auto-cleanup"
```

---

## Task 4: Backend Terminal Handler

**Files:**
- Create: `backend/src/terminalHandler.js`

- [ ] **Step 1: Create `backend/src/terminalHandler.js`**

```js
const { createSession, getSession, startDisconnectTimer, clearDisconnectTimer, destroySession, touchSession } = require('./sessionManager');

function registerTerminalHandlers(socket) {
  let currentSessionId = null;
  let ptyDataListener = null;

  function detachPty(sessionId) {
    const session = getSession(sessionId);
    if (!session || !ptyDataListener) return;
    session.pty.removeListener('data', ptyDataListener);
    ptyDataListener = null;
  }

  function attachPty(sessionId) {
    const session = getSession(sessionId);
    if (!session) return false;
    ptyDataListener = (data) => socket.emit('output', data);
    session.pty.on('data', ptyDataListener);
    return true;
  }

  // Client requests to join or create a session
  socket.on('join-session', ({ sessionId }) => {
    const existing = sessionId && getSession(sessionId);
    if (existing) {
      currentSessionId = sessionId;
      clearDisconnectTimer(sessionId);
    } else {
      currentSessionId = createSession();
    }
    touchSession(currentSessionId);
    attachPty(currentSessionId);
    socket.emit('session-ready', { sessionId: currentSessionId });
  });

  // Terminal input from client
  socket.on('input', (data) => {
    if (!currentSessionId) return;
    const session = getSession(currentSessionId);
    if (!session) return;
    touchSession(currentSessionId);
    session.pty.write(data);
  });

  // Terminal resize from client
  socket.on('resize', ({ cols, rows }) => {
    if (!currentSessionId) return;
    const session = getSession(currentSessionId);
    if (!session) return;
    session.pty.resize(cols, rows);
  });

  // Client explicitly closes this session/tab
  socket.on('close-session', () => {
    if (!currentSessionId) return;
    detachPty(currentSessionId);
    destroySession(currentSessionId);
    currentSessionId = null;
  });

  // WebSocket disconnected — keep PTY alive, start timer
  socket.on('disconnect', () => {
    if (!currentSessionId) return;
    detachPty(currentSessionId);
    startDisconnectTimer(currentSessionId);
    currentSessionId = null;
  });
}

module.exports = { registerTerminalHandlers };
```

- [ ] **Step 2: Commit**

```bash
git add backend/src/terminalHandler.js
git commit -m "feat: add terminal socket event handler"
```

---

## Task 5: Backend Entry Point

**Files:**
- Create: `backend/src/index.js`

- [ ] **Step 1: Create `backend/src/index.js`**

```js
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const { authHandler, verifyToken } = require('./auth');
const { registerTerminalHandlers } = require('./terminalHandler');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

app.use(cors());
app.use(express.json());

// Auth endpoint
app.post('/api/auth', authHandler);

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

- [ ] **Step 2: Verify backend starts**

```bash
cd backend && node src/index.js
```

Expected: `CloudShell backend running on http://localhost:3001`

Press Ctrl+C to stop.

- [ ] **Step 3: Commit**

```bash
git add backend/src/index.js
git commit -m "feat: add Express + socket.io server entry point"
```

---

## Task 6: Frontend Config (Vite + Tailwind)

**Files:**
- Modify: `frontend/vite.config.js`
- Modify: `frontend/src/index.css`

- [ ] **Step 1: Update `frontend/vite.config.js` with proxy**

```js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': 'http://localhost:3001',
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
      },
    },
  },
})
```

- [ ] **Step 2: Replace `frontend/src/index.css`**

```css
@import "tailwindcss";
```

- [ ] **Step 3: Commit**

```bash
git add frontend/vite.config.js frontend/src/index.css
git commit -m "chore: configure Vite proxy and Tailwind CSS"
```

---

## Task 7: Login Page

**Files:**
- Create: `frontend/src/pages/Login.jsx`

- [ ] **Step 1: Create `frontend/src/pages/Login.jsx`**

```jsx
import { useState } from 'react';

export default function Login({ onLogin }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      localStorage.setItem('cloudshell_token', data.token);
      onLogin();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center">
      <div className="bg-gray-900 border border-gray-700 rounded-lg p-8 w-full max-w-sm">
        <h1 className="text-green-400 text-2xl font-mono font-bold mb-6 text-center">
          CloudShell
        </h1>
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            placeholder="Enter access password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full bg-gray-800 border border-gray-600 text-gray-100 font-mono px-4 py-2 rounded focus:outline-none focus:border-green-500"
            autoFocus
          />
          {error && (
            <p className="text-red-400 font-mono text-sm">{error}</p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-green-600 hover:bg-green-500 disabled:bg-gray-700 text-white font-mono py-2 rounded transition-colors"
          >
            {loading ? 'Connecting...' : 'Connect'}
          </button>
        </form>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/pages/Login.jsx
git commit -m "feat: add login page with password auth"
```

---

## Task 8: TerminalPane Component

**Files:**
- Create: `frontend/src/components/TerminalPane.jsx`

- [ ] **Step 1: Create `frontend/src/components/TerminalPane.jsx`**

```jsx
import { useEffect, useRef } from 'react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { io } from 'socket.io-client';
import 'xterm/css/xterm.css';

export default function TerminalPane({ sessionId, isActive, onSessionCreated, onClose }) {
  const containerRef = useRef(null);
  const termRef = useRef(null);
  const fitAddonRef = useRef(null);
  const socketRef = useRef(null);
  const sessionIdRef = useRef(sessionId);

  useEffect(() => {
    const token = localStorage.getItem('cloudshell_token');
    const term = new Terminal({
      theme: { background: '#030712', foreground: '#d1fae5', cursor: '#4ade80' },
      fontFamily: 'monospace',
      fontSize: 14,
      cursorBlink: true,
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    termRef.current = term;
    fitAddonRef.current = fitAddon;

    const socket = io({ auth: { token } });
    socketRef.current = socket;

    socket.on('connect', () => {
      term.writeln('\r\n\x1b[32mConnecting...\x1b[0m');
      socket.emit('join-session', { sessionId: sessionIdRef.current });
    });

    socket.on('session-ready', ({ sessionId: newId }) => {
      sessionIdRef.current = newId;
      onSessionCreated?.(newId);
      term.write('\x1b[2K\r\x1b[32mConnected.\x1b[0m\r\n');
    });

    socket.on('output', (data) => term.write(data));

    socket.on('connect_error', () => {
      term.writeln('\r\n\x1b[31mAuthentication failed. Please refresh.\x1b[0m');
    });

    term.onData((data) => socket.emit('input', data));

    const handleResize = () => {
      fitAddon.fit();
      socket.emit('resize', { cols: term.cols, rows: term.rows });
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      socket.disconnect();
      term.dispose();
    };
  }, []);

  // Re-fit when tab becomes active
  useEffect(() => {
    if (isActive && fitAddonRef.current && termRef.current) {
      setTimeout(() => {
        fitAddonRef.current.fit();
        socketRef.current?.emit('resize', {
          cols: termRef.current.cols,
          rows: termRef.current.rows,
        });
      }, 50);
    }
  }, [isActive]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full"
      style={{ display: isActive ? 'block' : 'none' }}
    />
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/TerminalPane.jsx
git commit -m "feat: add xterm.js terminal pane component"
```

---

## Task 9: TabBar Component

**Files:**
- Create: `frontend/src/components/TabBar.jsx`

- [ ] **Step 1: Create `frontend/src/components/TabBar.jsx`**

```jsx
export default function TabBar({ tabs, activeId, onSelect, onNew, onClose }) {
  return (
    <div className="flex items-center bg-gray-900 border-b border-gray-700 px-2 h-9 gap-1 overflow-x-auto">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          onClick={() => onSelect(tab.id)}
          className={`flex items-center gap-2 px-3 py-1 rounded-t font-mono text-sm cursor-pointer select-none whitespace-nowrap
            ${tab.id === activeId
              ? 'bg-gray-800 text-green-400 border border-gray-600 border-b-gray-800'
              : 'text-gray-400 hover:text-gray-200'
            }`}
        >
          <span>{tab.title}</span>
          <button
            onClick={(e) => { e.stopPropagation(); onClose(tab.id); }}
            className="text-gray-500 hover:text-red-400 leading-none"
          >
            ×
          </button>
        </div>
      ))}
      <button
        onClick={onNew}
        className="text-gray-400 hover:text-green-400 px-2 font-mono text-lg leading-none"
        title="New terminal"
      >
        +
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/TabBar.jsx
git commit -m "feat: add tab bar component"
```

---

## Task 10: Terminal Page (Tab Orchestration)

**Files:**
- Create: `frontend/src/pages/Terminal.jsx`

- [ ] **Step 1: Create `frontend/src/pages/Terminal.jsx`**

```jsx
import { useState, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import TabBar from '../components/TabBar';
import TerminalPane from '../components/TerminalPane';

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

function createTab(sessionId = null) {
  return { id: uuidv4(), sessionId, title: 'Terminal' };
}

export default function Terminal() {
  const [tabs, setTabs] = useState(() => {
    const saved = loadTabs();
    if (saved.length > 0) return saved;
    return [createTab()];
  });
  const [activeId, setActiveId] = useState(() => tabs[0]?.id);

  function updateTabs(newTabs) {
    setTabs(newTabs);
    saveTabs(newTabs);
  }

  function handleNew() {
    const tab = createTab();
    const newTabs = [...tabs, tab];
    updateTabs(newTabs);
    setActiveId(tab.id);
  }

  function handleClose(id) {
    const newTabs = tabs.filter((t) => t.id !== id);
    if (newTabs.length === 0) {
      const tab = createTab();
      updateTabs([tab]);
      setActiveId(tab.id);
    } else {
      updateTabs(newTabs);
      if (activeId === id) setActiveId(newTabs[newTabs.length - 1].id);
    }
  }

  const handleSessionCreated = useCallback((tabId, sessionId) => {
    setTabs((prev) => {
      const updated = prev.map((t) => t.id === tabId ? { ...t, sessionId } : t);
      saveTabs(updated);
      return updated;
    });
  }, []);

  return (
    <div className="flex flex-col h-screen bg-gray-950">
      <TabBar
        tabs={tabs}
        activeId={activeId}
        onSelect={setActiveId}
        onNew={handleNew}
        onClose={handleClose}
      />
      <div className="flex-1 overflow-hidden">
        {tabs.map((tab) => (
          <TerminalPane
            key={tab.id}
            sessionId={tab.sessionId}
            isActive={tab.id === activeId}
            onSessionCreated={(sid) => handleSessionCreated(tab.id, sid)}
          />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Install uuid in frontend**

```bash
cd frontend && npm install uuid
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/pages/Terminal.jsx frontend/package.json frontend/package-lock.json
git commit -m "feat: add terminal page with multi-tab orchestration"
```

---

## Task 11: App Router

**Files:**
- Modify: `frontend/src/App.jsx`
- Modify: `frontend/src/main.jsx`

- [ ] **Step 1: Replace `frontend/src/App.jsx`**

```jsx
import { useState } from 'react';
import Login from './pages/Login';
import Terminal from './pages/Terminal';

function isTokenValid() {
  const token = localStorage.getItem('cloudshell_token');
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

export default function App() {
  const [authed, setAuthed] = useState(isTokenValid);

  function handleLogin() {
    setAuthed(true);
  }

  if (!authed) return <Login onLogin={handleLogin} />;
  return <Terminal />;
}
```

- [ ] **Step 2: Replace `frontend/src/main.jsx`**

```jsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/App.jsx frontend/src/main.jsx
git commit -m "feat: add app router with JWT auth check"
```

---

## Task 12: End-to-End Verification

- [ ] **Step 1: Start backend**

```bash
cd backend && node src/index.js
```

Expected: `CloudShell backend running on http://localhost:3001`

- [ ] **Step 2: Start frontend dev server (new terminal)**

```bash
cd frontend && npm run dev
```

Expected: Vite server at `http://localhost:5173`

- [ ] **Step 3: Open browser and test login**

Navigate to `http://localhost:5173`.

- Login page should appear.
- Enter wrong password → error message shown.
- Enter correct password (from `.env`) → terminal page loads.

- [ ] **Step 4: Test terminal interaction**

- Type `echo hello` → output appears.
- Type `pwd` → current directory shown.
- Resize browser window → terminal re-fits without layout issues.

- [ ] **Step 5: Test session persistence**

- Run a long command: `sleep 300 &; echo "PID: $!"`
- Note the PID.
- Close and reopen the browser tab.
- Page should reconnect → run `ps aux | grep sleep` to confirm process still alive.

- [ ] **Step 6: Test multi-tab**

- Click `+` to add a new tab → new PTY session created.
- Switch between tabs → each tab maintains its own shell state.
- Close a tab → that PTY is destroyed.

- [ ] **Step 7: Final commit**

```bash
git add .
git commit -m "chore: complete CloudShell implementation"
```
