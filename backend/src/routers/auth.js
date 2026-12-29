const express = require('express');
const rateLimit = require('express-rate-limit');
const asyncHandler = require('../repo/asyncHandler');
const HttpError = require('../repo/httpErrors');
const { ensureObject } = require('../repo/validation');
const { serializeUser } = require('../repo/serializers');

function validPassword(value, label) {
  if (typeof value !== 'string' || value.length < 10 || Buffer.byteLength(value) > 72) {
    throw new HttpError(400, `${label} trebuie sa aiba intre 10 si 72 de caractere.`);
  }
}

module.exports = function createAuthRouter({ models, auth, authenticate, writeQueue, loginRateLimit }) {
  const router = express.Router();

  // Numara doar incercarile esuate: protejeaza impotriva ghicirii parolelor.
  const loginLimiter = rateLimit({
    windowMs: loginRateLimit.windowMs,
    limit: loginRateLimit.limit,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: 'Prea multe incercari de autentificare. Reincearca mai tarziu.' })
  });

  function sessionPayload(user, organization) {
    return {
      user: serializeUser(user),
      organization: { id: organization.id, name: organization.name, slug: organization.slug }
    };
  }

  router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
    const body = ensureObject(req.body);
    const { organization: slug, email, password } = body;
    if ([slug, email, password].some((value) => typeof value !== 'string' || value.length === 0 || value.length > 255)) {
      throw new HttpError(400, 'Campuri obligatorii: organization, email, password.');
    }

    const organization = await models.Organization.findOne({ where: { slug: slug.trim().toLowerCase() } });
    const user = organization
      ? await models.User.scope('withPassword').findOne({
        where: { organizationId: organization.id, email: email.trim().toLowerCase() }
      })
      : null;

    // Acelasi mesaj si acelasi cost de calcul indiferent daca organizatia/emailul exista.
    const valid = await auth.verifyPassword(password, user?.passwordHash);
    if (!user || !valid) {
      throw new HttpError(401, 'Organizatie, email sau parola incorecte.');
    }

    res.cookie(auth.COOKIE_NAME, auth.signToken(user.id), auth.cookieOptions);
    res.json(sessionPayload(user, organization));
  }));

  router.post('/logout', (_req, res) => {
    res.clearCookie(auth.COOKIE_NAME, { ...auth.cookieOptions, maxAge: undefined });
    res.status(204).end();
  });

  router.get('/me', authenticate, (req, res) => {
    res.json(sessionPayload(req.user, req.organization));
  });

  router.post('/change-password', authenticate, writeQueue, asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = ensureObject(req.body);
    validPassword(newPassword, 'newPassword');
    const withHash = await models.User.scope('withPassword').findByPk(req.user.id);
    if (typeof currentPassword !== 'string' || !(await auth.verifyPassword(currentPassword, withHash.passwordHash))) {
      throw new HttpError(401, 'Parola curenta este incorecta.');
    }
    await withHash.update({ passwordHash: await auth.hashPassword(newPassword) });
    res.status(204).end();
  }));

  return router;
};

module.exports.validPassword = validPassword;
