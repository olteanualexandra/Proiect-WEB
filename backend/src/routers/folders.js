const express = require('express');
const asyncHandler = require('../repo/asyncHandler');
const HttpError = require('../repo/httpErrors');
const { ensureObject, parseId, parseText } = require('../repo/validation');
const { requireAdmin } = require('../repo/access');

function serializeFolder(folder) {
  return { id: folder.id, name: folder.name, parentId: folder.parentId };
}

module.exports = function createFoldersRouter() {
  const router = express.Router();

  async function loadFolder(req, id) {
    const folder = await req.tenant.Folder.findByPk(id);
    if (!folder) throw new HttpError(404, 'Folderul nu a fost gasit.');
    return folder;
  }

  async function assertUniqueName(req, name, parentId, exceptId) {
    const sibling = await req.tenant.Folder.findOne({ where: { name, parentId } });
    if (sibling && sibling.id !== exceptId) {
      throw new HttpError(409, 'Exista deja un folder cu acest nume in acelasi loc.');
    }
  }

  // Un folder nu poate fi mutat in propriul subarbore.
  async function assertNoCycle(req, folderId, newParentId) {
    let cursor = newParentId;
    const seen = new Set();
    while (cursor !== null && cursor !== undefined) {
      if (cursor === folderId) throw new HttpError(400, 'Un folder nu poate fi mutat in el insusi sau in subfolderele lui.');
      if (seen.has(cursor)) break;
      seen.add(cursor);
      const parent = await req.tenant.Folder.findByPk(cursor);
      cursor = parent ? parent.parentId : null;
    }
  }

  router.get('/', asyncHandler(async (req, res) => {
    const folders = await req.tenant.Folder.findAll({ order: [['name', 'ASC'], ['id', 'ASC']] });
    res.json({ data: folders.map(serializeFolder) });
  }));

  router.post('/', asyncHandler(async (req, res) => {
    const body = ensureObject(req.body);
    const name = parseText(body.name, 'name', { max: 120 });
    const parentId = body.parentId === undefined || body.parentId === null ? null : parseId(body.parentId, 'parentId');
    if (parentId !== null) await loadFolder(req, parentId);
    await assertUniqueName(req, name, parentId);
    const folder = await req.tenant.Folder.create({ name, parentId });
    res.status(201).json(serializeFolder(folder));
  }));

  router.put('/:id', requireAdmin, asyncHandler(async (req, res) => {
    const folder = await loadFolder(req, parseId(req.params.id));
    const body = ensureObject(req.body);
    const name = body.name === undefined ? folder.name : parseText(body.name, 'name', { max: 120 });
    let parentId = folder.parentId;
    if (Object.hasOwn(body, 'parentId')) {
      parentId = body.parentId === null ? null : parseId(body.parentId, 'parentId');
      if (parentId !== null) await loadFolder(req, parentId);
      await assertNoCycle(req, folder.id, parentId);
    }
    await assertUniqueName(req, name, parentId, folder.id);
    await folder.update({ name, parentId });
    res.json(serializeFolder(folder));
  }));

  router.delete('/:id', requireAdmin, asyncHandler(async (req, res) => {
    const folder = await loadFolder(req, parseId(req.params.id));
    const children = await req.tenant.Folder.count({ where: { parentId: folder.id } });
    const documents = await req.tenant.Document.count({ where: { folderId: folder.id } });
    if (children > 0 || documents > 0) {
      throw new HttpError(409, 'Folderul nu este gol: muta sau sterge continutul inainte.');
    }
    await folder.destroy();
    res.status(204).end();
  }));

  return router;
};
