const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'token';
const TOKEN_TTL_SECONDS = 8 * 60 * 60;

function createAuth({ jwtSecret, bcryptRounds = 10, secureCookies = false }) {
  if (typeof jwtSecret !== 'string' || jwtSecret.length < 16) {
    throw new Error('JWT_SECRET trebuie sa aiba cel putin 16 caractere.');
  }

  // Hash fals folosit cand emailul nu exista, ca timpul de raspuns sa nu dezvaluie conturile.
  const dummyHash = bcrypt.hashSync('parola-fals-pentru-timing', bcryptRounds);

  return {
    hashPassword: (password) => bcrypt.hash(password, bcryptRounds),
    async verifyPassword(password, hash) {
      return bcrypt.compare(password, hash || dummyHash).then((ok) => ok && Boolean(hash));
    },
    signToken: (userId) => jwt.sign({ sub: String(userId) }, jwtSecret, {
      algorithm: 'HS256',
      expiresIn: TOKEN_TTL_SECONDS
    }),
    verifyToken(token) {
      try {
        const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
        const id = Number(payload.sub);
        return Number.isSafeInteger(id) && id > 0 ? id : null;
      } catch {
        return null;
      }
    },
    cookieOptions: {
      httpOnly: true,
      sameSite: 'strict',
      secure: secureCookies,
      path: '/',
      maxAge: TOKEN_TTL_SECONDS * 1000
    },
    COOKIE_NAME
  };
}

module.exports = { createAuth, COOKIE_NAME };
