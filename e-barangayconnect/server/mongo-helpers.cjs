const jwt = require('jsonwebtoken');

const DAY_SECONDS = 7 * 24 * 60 * 60;

function getJwtSecret() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters.');
  }
  return process.env.JWT_SECRET;
}

function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, getJwtSecret(), { expiresIn: DAY_SECONDS });
}

function verifyToken(token) {
  return jwt.verify(token, getJwtSecret());
}

function safeUser(user) {
  const record = typeof user.toObject === 'function' ? user.toObject() : user;
  const { password, __v, ...safe } = record;
  return safe;
}

function validateFullName(value) {
  if (typeof value !== 'string') return false;
  const name = value.trim();
  return name.length >= 2 && name.length <= 120 && /^[A-Za-zÀ-ÿ .'-]+$/.test(name);
}

function sanitizeInput(value, depth = 0) {
  if (depth > 8) return undefined;
  if (typeof value === 'string') return value.trim().slice(0, 5000);
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => sanitizeInput(item, depth + 1));
  if (value && typeof value === 'object') {
    const clean = {};
    for (const [key, item] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.')) continue;
      const sanitized = sanitizeInput(item, depth + 1);
      if (sanitized !== undefined) clean[key] = sanitized;
    }
    return clean;
  }
  return value;
}

function requireAuth(request, response, next) {
  const authorization = request.get('authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return response.status(401).json({ success: false, error: 'Authentication required.' });
  try {
    request.auth = verifyToken(token);
    return next();
  } catch (error) {
    return response.status(401).json({ success: false, error: 'Invalid or expired authentication token.' });
  }
}

function requireAdmin(request, response, next) {
  if (!request.auth) return response.status(401).json({ success: false, error: 'Authentication required.' });
  if (request.auth.role !== 'admin') return response.status(403).json({ success: false, error: 'Administrator access required.' });
  return next();
}

function createRateLimiter({ limit = 20, windowMs = 15 * 60 * 1000 } = {}) {
  const attempts = new Map();
  return (request, response, next) => {
    const now = Date.now();
    const key = request.ip || request.socket.remoteAddress || 'unknown';
    const prior = attempts.get(key);
    const current = !prior || now - prior.start >= windowMs ? { start: now, count: 0 } : prior;
    current.count += 1;
    attempts.set(key, current);
    if (current.count > limit) {
      return response.status(429).json({ success: false, error: 'Too many requests. Please try again later.' });
    }
    return next();
  };
}

function sendError(response, status, error) {
  return response.status(status).json({ success: false, error });
}

function sendSuccess(response, status, data, message) {
  return response.status(status).json({ success: true, data, ...(message ? { message } : {}) });
}

module.exports = {
  createRateLimiter,
  requireAdmin,
  requireAuth,
  safeUser,
  sanitizeInput,
  sendError,
  sendSuccess,
  signToken,
  verifyToken,
  validateFullName,
};
