const crypto = require('node:crypto');
const express = require('express');
const { Op, literal } = require('sequelize');
const asyncHandler = require('../repo/asyncHandler');
const HttpError = require('../repo/httpErrors');
const {
  ensureObject,
  parseId,
  parseText,
  parseEnum,
  parsePagination,
  parseSort,
  queryText
} = require('../repo/validation');
const { visibleDocumentFilter, loadDocument } = require('../repo/access');
const { STATUSES, requiredActor, allowedTransitions } = require('../repo/workflow');
const { serializeDocument, serializeVersion } = require('../repo/serializers');

const VISIBILITIES = ['private', 'organization'];
const SORTABLE = ['title', 'status', 'updatedAt', 'createdAt'];
const MAX_CONTENT_CHARS = 1_000_000;
const MIME_PATTERN = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,60}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,60}$/i;
// eslint-disable-next-line no-control-regex
const BAD_FILE_NAME = /[\\/\u0000-\u001f\u007f]/;

function parseTags(value) {
  if (!Array.isArray(value) || value.length > 10) {
    throw new HttpError(400, 'tags trebuie sa fie un array cu cel mult 10 elemente.');
  }
  const tags = value.map((tag) => {
    if (typeof tag !== 'string' || !/^[\p{L}\p{N}_-]{1,30}$/u.test(tag.trim())) {
      throw new HttpError(400, 'Fiecare eticheta are 1-30 de litere, cifre, "-" sau "_".');
    }
    return tag.trim().toLowerCase();
  });
  return [...new Set(tags)].join(',');
}

function parseFile(body) {
  const fileName = parseText(body.fileName, 'fileName', { max: 200 });
  if (BAD_FILE_NAME.test(fileName) || fileName === '.' || fileName === '..') {
    throw new HttpError(400, 'fileName nu poate contine separatori de cale sau caractere de control.');
  }
  const mimeType = parseText(body.mimeType, 'mimeType', { max: 100 });
  if (!MIME_PATTERN.test(mimeType)) {
    throw new HttpError(400, 'mimeType trebuie sa aiba forma tip/subtip.');
  }
  if (typeof body.content !== 'string' || body.content.length === 0) {
    throw new HttpError(400, 'content trebuie sa fie un text nevid.');
  }
  if (body.content.length > MAX_CONTENT_CHARS) {
    throw new HttpError(413, `content poate avea cel mult ${MAX_CONTENT_CHARS} caractere.`);
  }
  const note = body.note === undefined || body.note === null ? null : parseText(body.note, 'note', { max: 300 });
  return {
    fileName,
    mimeType: mimeType.toLowerCase(),
    content: body.content,
    note,
    size: Buffer.byteLength(body.content),
    checksum: crypto.createHash('sha256').update(body.content).digest('hex')
  };
}

function safeAttachmentName(fileName) {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\;]/g, '_');
  return { ascii, encoded: encodeURIComponent(fileName) };
}

module.exports = function createDocumentsRouter({ models, scanner }) {
  const router = express.Router();
  const { User } = models;
  const ownerInclude = { model: User, as: 'owner', attributes: ['id', 'nume', 'prenume'] };

  async function scanVersion(version, content) {
    const result = await scanner.scan(content);
    await version.update({ scanStatus: result.status, scanAttempts: result.attempts });
    return version;
  }

  async function detail(req, document, permissions) {
    const versions = await req.tenant.DocumentVersion.findAll({
      where: { documentId: document.id },
      include: [{ model: User, as: 'createdBy', attributes: ['id', 'nume', 'prenume'] }],
      order: [['versionNo', 'DESC']]
    });
    const owner = await User.findByPk(document.ownerId, { attributes: ['id', 'nume', 'prenume'] });
    document.owner = owner;

    const data = serializeDocument(document, permissions);
    data.versions = versions.map(serializeVersion);
    if (permissions.canManage) {
      const shares = await req.tenant.DocumentShare.findAll({
        where: { documentId: document.id },
        include: [{ model: User, as: 'user', attributes: ['id', 'nume', 'prenume', 'email'] }],
        order: [['id', 'ASC']]
      });
      data.shares = shares.map((share) => ({
        userId: share.userId,
        permission: share.permission,
        user: { id: share.user.id, nume: share.user.nume, prenume: share.user.prenume, email: share.user.email }
      }));
    }
    return data;
  }

  // Construieste filtrul listei: acces (cine ce vede) + filtre cerute + cautare.
  async function buildListQuery(req) {
    const { query, tenant } = req;
    const and = [];
    const replacements = {};

    const access = await visibleDocumentFilter(req);
    if (access) and.push(access);

    if (query.status !== undefined) and.push({ status: parseEnum(query.status, STATUSES, 'status') });
    if (query.visibility !== undefined) and.push({ visibility: parseEnum(query.visibility, VISIBILITIES, 'visibility') });
    if (query.ownerId !== undefined) and.push({ ownerId: parseId(query.ownerId, 'ownerId') });
    if (query.folderId !== undefined) {
      and.push({ folderId: query.folderId === 'none' ? null : parseId(query.folderId, 'folderId') });
    }

    const tag = queryText(query, 'tag', { max: 30 });
    if (tag) {
      replacements.tagNeedle = `,${tag.toLowerCase()},`;
      and.push(literal('instr(\',\' || "Document"."tags" || \',\', :tagNeedle) > 0'));
    }

    // Cautare "contine", fara diferenta intre litere mari/mici (ASCII), cu parametri legati;
    // instr() evita caracterele joker din LIKE (% si _) si nu permite injectie SQL.
    const q = queryText(query, 'q');
    if (q) {
      replacements.needle = q.toLowerCase();
      replacements.searchOrganizationId = tenant.organizationId;
      and.push({
        [Op.or]: [
          literal('instr(lower("Document"."title"), :needle) > 0'),
          literal('instr(lower(COALESCE("Document"."description", \'\')), :needle) > 0'),
          literal('instr("Document"."tags", :needle) > 0'),
          literal(`EXISTS (
            SELECT 1 FROM "DocumentVersion" AS "dv"
            WHERE "dv"."documentId" = "Document"."id"
              AND "dv"."versionNo" = "Document"."currentVersionNo"
              AND "dv"."organizationId" = :searchOrganizationId
              AND (instr(lower("dv"."fileName"), :needle) > 0 OR instr(lower("dv"."content"), :needle) > 0)
          )`)
        ]
      });
    }

    return { where: and.length > 0 ? { [Op.and]: and } : {}, replacements };
  }

  router.get('/', asyncHandler(async (req, res) => {
    const { page, limit, offset } = parsePagination(req.query);
    const { sortBy, sortOrder } = parseSort(req.query, SORTABLE, 'updatedAt', 'DESC');
    const { where, replacements } = await buildListQuery(req);

    const result = await req.tenant.Document.findAndCountAll({
      where,
      replacements,
      include: [ownerInclude],
      distinct: true,
      order: [[sortBy, sortOrder], ['id', 'ASC']],
      limit,
      offset
    });

    res.json({
      data: result.rows.map((document) => serializeDocument(document)),
      pagination: { page, limit, total: result.count, totalPages: Math.ceil(result.count / limit) }
    });
  }));

  router.post('/', asyncHandler(async (req, res) => {
    const body = ensureObject(req.body);
    const title = parseText(body.title, 'title', { max: 200 });
    const description = body.description === undefined ? null : parseText(body.description, 'description', { max: 2000, optional: true });
    const tags = body.tags === undefined ? '' : parseTags(body.tags);
    const visibility = body.visibility === undefined ? 'private' : parseEnum(body.visibility, VISIBILITIES, 'visibility');
    const file = parseFile(ensureObject(body.file, 'file'));

    let folderId = null;
    if (body.folderId !== undefined && body.folderId !== null) {
      folderId = parseId(body.folderId, 'folderId');
      if (!(await req.tenant.Folder.findByPk(folderId))) {
        throw new HttpError(404, 'Folderul nu a fost gasit.');
      }
    }

    const { document, version } = await models.Document.sequelize.transaction(async (transaction) => {
      const created = await req.tenant.Document.create({
        title, description, tags, visibility, folderId, ownerId: req.user.id, currentVersionNo: 1
      }, { transaction });
      const firstVersion = await req.tenant.DocumentVersion.create({
        documentId: created.id, versionNo: 1, createdById: req.user.id, ...file
      }, { transaction });
      return { document: created, version: firstVersion };
    });

    await scanVersion(version, file.content);
    const permissions = { canRead: true, canEdit: true, canManage: true, isAdmin: req.user.role === 'admin', allowedTransitions: allowedTransitions('draft', { canEdit: true, isAdmin: req.user.role === 'admin' }) };
    res.status(201).json(await detail(req, document, permissions));
  }));

  router.get('/:id', asyncHandler(async (req, res) => {
    const { document, permissions } = await loadDocument(req, parseId(req.params.id));
    res.json(await detail(req, document, permissions));
  }));

  router.put('/:id', asyncHandler(async (req, res) => {
    const { document, permissions } = await loadDocument(req, parseId(req.params.id), 'edit');
    const body = ensureObject(req.body);
    if (document.status !== 'draft') {
      throw new HttpError(409, 'Metadatele pot fi modificate doar cat timp documentul este draft.');
    }

    const changes = {};
    if (body.title !== undefined) changes.title = parseText(body.title, 'title', { max: 200 });
    if (body.description !== undefined) changes.description = parseText(body.description, 'description', { max: 2000, optional: true });
    if (body.tags !== undefined) changes.tags = parseTags(body.tags);
    if (body.visibility !== undefined) {
      if (!permissions.canManage) throw new HttpError(403, 'Doar proprietarul sau un administrator poate schimba vizibilitatea.');
      changes.visibility = parseEnum(body.visibility, VISIBILITIES, 'visibility');
    }
    if (Object.hasOwn(body, 'folderId')) {
      if (body.folderId === null) {
        changes.folderId = null;
      } else {
        changes.folderId = parseId(body.folderId, 'folderId');
        if (!(await req.tenant.Folder.findByPk(changes.folderId))) {
          throw new HttpError(404, 'Folderul nu a fost gasit.');
        }
      }
    }
    if (Object.keys(changes).length === 0) {
      throw new HttpError(400, 'Trimite cel putin un camp pentru actualizare.');
    }

    await document.update(changes);
    res.json(await detail(req, document, permissions));
  }));

  router.delete('/:id', asyncHandler(async (req, res) => {
    const { document } = await loadDocument(req, parseId(req.params.id), 'manage');
    await document.destroy();
    res.status(204).end();
  }));

  router.post('/:id/transition', asyncHandler(async (req, res) => {
    const { document, permissions } = await loadDocument(req, parseId(req.params.id));
    const to = parseEnum(ensureObject(req.body).to, STATUSES, 'to');
    const from = document.status;

    const actor = requiredActor(from, to);
    if (!actor) {
      throw new HttpError(409, `Tranzitia ${from} -> ${to} nu este permisa.`);
    }
    const authorized = actor === 'admin' ? permissions.isAdmin : permissions.canEdit;
    if (!authorized) {
      throw new HttpError(403, 'Nu ai dreptul sa efectuezi aceasta tranzitie.');
    }

    if (to === 'approved') {
      const current = await req.tenant.DocumentVersion.findOne({
        where: { documentId: document.id, versionNo: document.currentVersionNo }
      });
      if (!current || current.scanStatus !== 'clean') {
        throw new HttpError(409, 'Versiunea curenta trebuie sa fie scanata si curata inainte de aprobare.');
      }
    }

    // Actualizare conditionata: daca altcineva a schimbat deja starea, nu suprascriem.
    const [changed] = await req.tenant.Document.update({ status: to }, { where: { id: document.id, status: from } });
    if (changed === 0) {
      throw new HttpError(409, 'Documentul si-a schimbat starea intre timp; reincarca si reincearca.');
    }

    const fresh = await req.tenant.Document.findByPk(document.id);
    const updated = await loadDocument(req, fresh.id);
    res.json(await detail(req, updated.document, updated.permissions));
  }));

  router.post('/:id/versions', asyncHandler(async (req, res) => {
    const { document, permissions } = await loadDocument(req, parseId(req.params.id), 'edit');
    const file = parseFile(ensureObject(req.body));
    if (document.status !== 'draft') {
      throw new HttpError(409, 'Versiuni noi pot fi adaugate doar cat timp documentul este draft.');
    }

    const version = await models.Document.sequelize.transaction(async (transaction) => {
      const nextNo = document.currentVersionNo + 1;
      // Conditie pe versiunea curenta: doua incarcari simultane nu pot obtine acelasi numar.
      const [changed] = await req.tenant.Document.update(
        { currentVersionNo: nextNo },
        { where: { id: document.id, currentVersionNo: document.currentVersionNo, status: 'draft' }, transaction }
      );
      if (changed === 0) {
        throw new HttpError(409, 'Documentul a fost modificat in paralel; reincearca.');
      }
      return req.tenant.DocumentVersion.create({
        documentId: document.id, versionNo: nextNo, createdById: req.user.id, ...file
      }, { transaction });
    });

    await scanVersion(version, file.content);
    const fresh = await req.tenant.Document.findByPk(document.id);
    res.status(201).json(await detail(req, fresh, permissions));
  }));

  router.post('/:id/versions/:versionNo/scan', asyncHandler(async (req, res) => {
    const { document, permissions } = await loadDocument(req, parseId(req.params.id), 'edit');
    const versionNo = parseId(req.params.versionNo, 'versionNo');
    const version = await req.tenant.DocumentVersionFull.findOne({ where: { documentId: document.id, versionNo } });
    if (!version) throw new HttpError(404, 'Versiunea nu a fost gasita.');
    await scanVersion(version, version.content);
    res.json(await detail(req, document, permissions));
  }));

  router.get('/:id/versions/:versionNo/download', asyncHandler(async (req, res) => {
    const { document } = await loadDocument(req, parseId(req.params.id));
    const versionNo = parseId(req.params.versionNo, 'versionNo');
    const version = await req.tenant.DocumentVersionFull.findOne({ where: { documentId: document.id, versionNo } });
    if (!version) throw new HttpError(404, 'Versiunea nu a fost gasita.');
    if (version.scanStatus !== 'clean') {
      throw new HttpError(423, 'Fisierul nu poate fi descarcat: scanarea nu a confirmat ca este curat.');
    }

    const { ascii, encoded } = safeAttachmentName(version.fileName);
    res.set({
      'Content-Type': version.mimeType,
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`,
      'Content-Security-Policy': 'sandbox',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store'
    });
    res.send(version.content);
  }));

  router.get('/:id/shares', asyncHandler(async (req, res) => {
    const { document, permissions } = await loadDocument(req, parseId(req.params.id), 'manage');
    const data = await detail(req, document, permissions);
    res.json({ data: data.shares });
  }));

  router.put('/:id/shares', asyncHandler(async (req, res) => {
    const { document, permissions } = await loadDocument(req, parseId(req.params.id), 'manage');
    const body = ensureObject(req.body);
    if (!Array.isArray(body.shares) || body.shares.length > 50) {
      throw new HttpError(400, 'shares trebuie sa fie un array cu cel mult 50 de elemente.');
    }

    const shares = body.shares.map((share) => {
      ensureObject(share, 'Fiecare partajare');
      return {
        userId: parseId(share.userId, 'userId'),
        permission: parseEnum(share.permission, ['read', 'edit'], 'permission')
      };
    });
    const ids = shares.map((share) => share.userId);
    if (new Set(ids).size !== ids.length) {
      throw new HttpError(400, 'Un utilizator poate aparea o singura data in lista de partajari.');
    }
    if (ids.includes(document.ownerId)) {
      throw new HttpError(400, 'Proprietarul are deja acces complet.');
    }

    // Utilizatorii se cauta DOAR in organizatia sesiunii: un id din alta organizatie da 404.
    const users = ids.length > 0 ? await req.tenant.User.findAll({ where: { id: ids } }) : [];
    if (users.length !== ids.length) {
      throw new HttpError(404, 'Unul sau mai multi utilizatori nu au fost gasiti.');
    }

    await models.Document.sequelize.transaction(async (transaction) => {
      await req.tenant.DocumentShare.destroy({ where: { documentId: document.id }, transaction });
      if (shares.length > 0) {
        await req.tenant.DocumentShare.bulkCreate(
          shares.map((share) => ({ ...share, documentId: document.id })),
          { transaction }
        );
      }
    });

    const data = await detail(req, document, permissions);
    res.json({ data: data.shares });
  }));

  return router;
};
