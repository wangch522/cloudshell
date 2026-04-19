const { createSession, getSession, startDisconnectTimer, clearDisconnectTimer, destroySession, touchSession, updateSessionMeta } = require('./sessionManager');

// Strip ANSI escape sequences
function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '');
}

// Extract last non-empty line, truncated to 60 chars
function extractLastLine(raw) {
  const clean = stripAnsi(raw);
  const lines = clean.split(/[\r\n]+/).map(l => l.trim()).filter(Boolean);
  const last = lines[lines.length - 1] || '';
  return last.slice(0, 60);
}

// Extract cwd from common shell prompt patterns: user@host:~/path$ or (~/path)
function extractCwd(raw) {
  const clean = stripAnsi(raw);
  const patterns = [
    /[^:]+:([~\/][^\s$#>]*)\s*[$#>]/,  // bash: user@host:~/path$
    /\(([~\/][^)]*)\)/,                  // fish/zsh: (~/path)
    /^([~\/][^\s$#>\r\n]*)[$#>]/m,       // plain: ~/path$
  ];
  for (const re of patterns) {
    const m = clean.match(re);
    if (m) return m[1].trim();
  }
  return null;
}

function registerTerminalHandlers(socket) {
  let currentSessionId = null;
  let ptyDataListener = null;
  let statusThrottleTimer = null;

  function emitStatus(sessionId, status) {
    const session = getSession(sessionId);
    if (!session) return;
    socket.emit('session-status', {
      sessionId,
      status,
      cwd: session.cwd,
      lastLine: session.lastLine,
      lastActive: session.lastActive,
    });
  }

  function scheduleStatusEmit(sessionId) {
    if (statusThrottleTimer) return;
    statusThrottleTimer = setTimeout(() => {
      statusThrottleTimer = null;
      if (currentSessionId === sessionId) emitStatus(sessionId, 'connected');
    }, 1000);
  }

  function detachPty(sessionId) {
    const session = getSession(sessionId);
    if (!session || !ptyDataListener) return;
    session.pty.removeListener('data', ptyDataListener);
    ptyDataListener = null;
    if (statusThrottleTimer) {
      clearTimeout(statusThrottleTimer);
      statusThrottleTimer = null;
    }
  }

  function attachPty(sessionId) {
    const session = getSession(sessionId);
    if (!session) return false;
    ptyDataListener = (data) => {
      socket.emit('output', data);
      const lastLine = extractLastLine(data);
      const cwd = extractCwd(data);
      updateSessionMeta(sessionId, {
        lastLine: lastLine || undefined,
        cwd: cwd || undefined,
      });
      scheduleStatusEmit(sessionId);
    };
    session.pty.on('data', ptyDataListener);
    return true;
  }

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
    emitStatus(currentSessionId, 'connected');
  });

  socket.on('input', (data) => {
    if (!currentSessionId) return;
    const session = getSession(currentSessionId);
    if (!session) return;
    touchSession(currentSessionId);
    session.pty.write(data);
  });

  socket.on('resize', ({ cols, rows }) => {
    if (!currentSessionId) return;
    const session = getSession(currentSessionId);
    if (!session) return;
    session.pty.resize(cols, rows);
  });

  socket.on('close-session', () => {
    if (!currentSessionId) return;
    detachPty(currentSessionId);
    destroySession(currentSessionId);
    currentSessionId = null;
  });

  socket.on('disconnect', () => {
    if (!currentSessionId) return;
    detachPty(currentSessionId);
    startDisconnectTimer(currentSessionId);
    currentSessionId = null;
  });
}

module.exports = { registerTerminalHandlers };
