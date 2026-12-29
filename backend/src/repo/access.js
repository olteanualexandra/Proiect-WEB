const { Op } = require('sequelize');
const HttpError = require('./httpErrors');
const { allowedTransitions } = require('./workflow');

const NOT_FOUND = 'Documentul nu a fost gasit.';

function isAdmin(user) {
  return user.role === 'admin';
}

// Ce documente are voie sa VADA utilizatorul (in cadrul organizatiei lui; organizatia
// este aplicata separat de tenantModel).
async function visibleDocumentFilter(req) {
  const { user, tenant } = req;
  if (isAdmin(user)) return null;

  const shares = await tenant.DocumentShare.findAll({
    where: { userId: user.id },
    attributes: ['documentId']
  });
  return {
    [Op.or]: [
      { visibility: 'organization' },
      { ownerId: user.id },
      { id: { [Op.in]: shares.map((share) => share.documentId) } }
    ]
  };
}

async function permissionsFor(req, document) {
  const { user, tenant } = req;
  const admin = isAdmin(user);
  const owner = document.ownerId === user.id;
  let share = null;
  if (!admin && !owner) {
    share = await tenant.DocumentShare.findOne({ where: { documentId: document.id, userId: user.id } });
  }

  const canRead = admin || owner || document.visibility === 'organization' || Boolean(share);
  const canEdit = admin || owner || share?.permission === 'edit';
  const canManage = admin || owner;

  return {
    canRead,
    canEdit,
    canManage,
    isAdmin: admin,
    allowedTransitions: canRead ? allowedTransitions(document.status, { canEdit, isAdmin: admin }) : []
  };
}

// Incarca documentul DOAR din organizatia sesiunii si verifica dreptul cerut.
// Un document din alta organizatie sau privat si nepartajat primeste acelasi 404,
// ca sa nu confirmam ca exista.
async function loadDocument(req, id, need = 'read') {
  const document = await req.tenant.Document.findByPk(id);
  if (!document) {
    throw new HttpError(404, NOT_FOUND);
  }

  const permissions = await permissionsFor(req, document);
  if (!permissions.canRead) {
    throw new HttpError(404, NOT_FOUND);
  }
  if (need === 'edit' && !permissions.canEdit) {
    throw new HttpError(403, 'Nu ai dreptul sa modifici acest document.');
  }
  if (need === 'manage' && !permissions.canManage) {
    throw new HttpError(403, 'Doar proprietarul sau un administrator poate face aceasta operatie.');
  }
  return { document, permissions };
}

function requireAdmin(req, _res, next) {
  if (!isAdmin(req.user)) {
    return next(new HttpError(403, 'Operatie permisa doar administratorilor organizatiei.'));
  }
  return next();
}

module.exports = { isAdmin, visibleDocumentFilter, permissionsFor, loadDocument, requireAdmin };
