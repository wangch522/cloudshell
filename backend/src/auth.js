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
