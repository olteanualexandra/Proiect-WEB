const express = require('express');
const asyncHandler = require('../repo/asyncHandler');
const HttpError = require('../repo/httpErrors');
const { ensureObject, parseId, parseText, parseEnum, requireFields } = require('../repo/validation');
const { serializeUser } = require('../repo/serializers');
const { requireAdmin } = require('../repo/access');
const { validPassword } = require('./auth');

const ROLES = ['admin', 'member'];

module.exports = function createMembersRouter({ auth }) {
  const router = express.Router();

  async function adminCount(req) {
    return req.tenant.User.count({ where: { role: 'admin' } });
  }

  async function loadMember(req) {
    const member = await req.tenant.User.findByPk(parseId(req.params.id));
    if (!member) throw new HttpError(404, 'Membrul nu a fost gasit.');
    return member;
  }

  router.get('/', asyncHandler(async (req, res) => {
    const members = await req.tenant.User.findAll({ order: [['nume', 'ASC'], ['prenume', 'ASC'], ['id', 'ASC']] });
    res.json({ data: members.map(serializeUser) });
  }));

  router.post('/', requireAdmin, asyncHandler(async (req, res) => {
    const body = ensureObject(req.body);
    requireFields(body, ['email', 'nume', 'prenume']);
    validPassword(body.password, 'password');
    const role = body.role === undefined ? 'member' : parseEnum(body.role, ROLES, 'role');
    const email = body.email.trim().toLowerCase();

    const existing = await req.tenant.User.findOne({ where: { email } });
    if (existing) throw new HttpError(409, 'Exista deja un membru cu acest email in organizatie.');

    const member = await req.tenant.User.create({
      email,
      nume: body.nume.trim(),
      prenume: body.prenume.trim(),
      role,
      passwordHash: await auth.hashPassword(body.password)
    });
    res.status(201).json(serializeUser(member));
  }));

  router.patch('/:id', requireAdmin, asyncHandler(async (req, res) => {
    const member = await loadMember(req);
    const body = ensureObject(req.body);
    const changes = {};
    if (body.nume !== undefined) changes.nume = parseText(body.nume, 'nume', { max: 100 });
    if (body.prenume !== undefined) changes.prenume = parseText(body.prenume, 'prenume', { max: 100 });
    if (body.role !== undefined) changes.role = parseEnum(body.role, ROLES, 'role');
    if (Object.keys(changes).length === 0) {
      throw new HttpError(400, 'Trimite cel putin un camp pentru actualizare: nume, prenume, role.');
    }
    if (member.role === 'admin' && changes.role === 'member' && (await adminCount(req)) <= 1) {
      throw new HttpError(409, 'Organizatia trebuie sa pastreze cel putin un administrator.');
    }
    await member.update(changes);
    res.json(serializeUser(member));
  }));

  router.delete('/:id', requireAdmin, asyncHandler(async (req, res) => {
    const member = await loadMember(req);
    if (member.role === 'admin' && (await adminCount(req)) <= 1) {
      throw new HttpError(409, 'Organizatia trebuie sa pastreze cel putin un administrator.');
    }
    const owned = await req.tenant.Document.count({ where: { ownerId: member.id } });
    if (owned > 0) {
      throw new HttpError(409, 'Membrul detine documente; sterge-le sau transfera-le inainte de stergerea contului.');
    }
    const authored = await req.tenant.DocumentVersion.count({ where: { createdById: member.id } });
    if (authored > 0) {
      throw new HttpError(409, 'Membrul a incarcat versiuni de documente si nu poate fi sters.');
    }
    await member.destroy();
    res.status(204).end();
  }));

  return router;
};
