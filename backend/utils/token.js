const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const PLACEHOLDER = /replace[-_ ]?(me|with)|change[-_ ]?me|your[-_ ]?secret|secret123|placeholder|example/i;

/** Fails fast on missing, weak, placeholder or shared JWT secrets. */
function assertSecrets() {
  const a = process.env.JWT_SECRET || '';
  const r = process.env.JWT_REFRESH_SECRET || '';
  if (a.length < 32 || r.length < 32) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must each be at least 32 characters');
  }
  if (PLACEHOLDER.test(a) || PLACEHOLDER.test(r)) {
    throw new Error('JWT secrets still contain placeholder values; generate random ones');
  }
  if (a === r) throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different');
}

/*
 * `tv` (token version) is copied from user.tokenVersion. Bumping it on the
 * user (logout-all, password change/reset) instantly invalidates every
 * outstanding access and refresh token for that user.
 */
function signAccess(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, country: user.country, tv: user.tokenVersion || 0 },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '15m' }
  );
}

function signRefresh(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      type: 'refresh',
      tv: user.tokenVersion || 0,
      jti: crypto.randomBytes(12).toString('hex')
    },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d' }
  );
}

function verifyAccess(token) {
  return jwt.verify(token, process.env.JWT_SECRET);
}

function verifyRefresh(token) {
  return jwt.verify(token, process.env.JWT_REFRESH_SECRET);
}

/** Refresh tokens are stored hashed so a DB leak does not leak sessions. */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

module.exports = { signAccess, signRefresh, verifyAccess, verifyRefresh, hashToken, assertSecrets };
