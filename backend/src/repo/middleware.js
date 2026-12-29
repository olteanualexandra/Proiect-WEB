const HttpError = require('./httpErrors');
const asyncHandler = require('./asyncHandler');
const { forTenant } = require('./tenantScope');

// Autentificarea: organizatia si rolul vin din BAZA DE DATE (nu din token),
// deci o schimbare de rol sau o stergere de cont are efect imediat.
function createAuthenticate({ models, auth }) {
  return asyncHandler(async (req, _res, next) => {
    const token = req.cookies?.[auth.COOKIE_NAME];
    const userId = typeof token === 'string' ? auth.verifyToken(token) : null;
    if (!userId) {
      throw new HttpError(401, 'Autentificare necesara.');
    }

    const user = await models.User.findByPk(userId, {
      include: [{ model: models.Organization, as: 'organization' }]
    });
    if (!user) {
      throw new HttpError(401, 'Autentificare necesara.');
    }

    req.user = user;
    req.organization = user.organization;
    req.tenant = forTenant(models, user.organizationId);
    next();
  });
}

// Aparare suplimentara impotriva CSRF: cookie SameSite=Strict + corpuri doar JSON
// (un formular HTML clasic nu poate trimite application/json fara preflight CORS).
function requireJsonBody(req, _res, next) {
  const hasBody = Number(req.headers['content-length'] || 0) > 0 || req.headers['transfer-encoding'];
  if (['POST', 'PUT', 'PATCH'].includes(req.method) && hasBody && !req.is('application/json')) {
    return next(new HttpError(415, 'Content-Type trebuie sa fie application/json.'));
  }
  return next();
}

module.exports = { createAuthenticate, requireJsonBody };
