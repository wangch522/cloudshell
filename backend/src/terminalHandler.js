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
