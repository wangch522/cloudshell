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

// Serve frontend in production (after API routes)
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
