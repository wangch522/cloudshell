const pty = require('node-pty');
const { v4: uuidv4 } = require('uuid');

const sessions = new Map();
const TIMEOUT_MS = (parseInt(process.env.SESSION_TIMEOUT_MINUTES) || 240) * 60 * 1000;

function createSession() {
  const sessionId = uuidv4();
  const ptyProcess = pty.spawn(process.env.SHELL || 'bash', [], {
    name: 'xterm-256color',
    cols: 80,
    rows: 24,
    cwd: process.env.HOME,
    env: {
      ...process.env,
      LANG: process.env.LANG || 'en_US.UTF-8',
      LC_ALL: process.env.LC_ALL || 'en_US.UTF-8',
      TERM: 'xterm-256color',
    },
  });
  sessions.set(sessionId, {
    pty: ptyProcess,
    lastActive: Date.now(),
    disconnectTimer: null,
    cwd: process.env.HOME || '~',
    lastLine: '',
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

function updateSessionMeta(sessionId, { cwd, lastLine }) {
  const session = sessions.get(sessionId);
  if (!session) return;
  if (cwd !== undefined) session.cwd = cwd;
  if (lastLine !== undefined) session.lastLine = lastLine;
  session.lastActive = Date.now();
}

module.exports = { createSession, getSession, startDisconnectTimer, clearDisconnectTimer, destroySession, touchSession, updateSessionMeta };
