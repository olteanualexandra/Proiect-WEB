const express = require('express');
const { Op } = require('sequelize');
const asyncHandler = require('../repo/asyncHandler');
const HttpError = require('../repo/httpErrors');
const { visibleDocumentFilter } = require('../repo/access');

const MAX_EXPORT_ROWS = 5000;

// Previne "CSV injection": celulele care incep cu = + - @ sunt interpretate ca formule in Excel.
function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

module.exports = function createExportsRouter({ models }) {
  const router = express.Router();

  router.get('/documents', asyncHandler(async (req, res) => {
    const format = req.query.format === undefined ? 'json' : req.query.format;
    if (!['json', 'csv'].includes(format)) {
      throw new HttpError(400, 'format trebuie sa fie json sau csv.');
    }

    // Aceleasi doua bariere ca la lista: organizatia (tenantModel) si dreptul de citire.
    const access = await visibleDocumentFilter(req);
    const documents = await req.tenant.Document.findAll({
      where: access ? { [Op.and]: [access] } : {},
      include: [{ model: models.User, as: 'owner', attributes: ['id', 'nume', 'prenume', 'email'] }],
      order: [['id', 'ASC']],
      limit: MAX_EXPORT_ROWS
    });

    const rows = documents.map((document) => ({
      id: document.id,
      title: document.title,
      status: document.status,
      visibility: document.visibility,
      folderId: document.folderId,
      owner: document.owner.email,
      currentVersionNo: document.currentVersionNo,
      tags: document.tags,
      updatedAt: document.updatedAt.toISOString()
    }));

    res.set({
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="documente.${format}"`
    });

    if (format === 'json') {
      return res.json({ data: rows });
    }

    const header = Object.keys(rows[0] || {
      id: 0, title: '', status: '', visibility: '', folderId: '', owner: '', currentVersionNo: 0, tags: '', updatedAt: ''
    });
    const lines = [header.map(csvCell).join(',')];
    for (const row of rows) lines.push(header.map((key) => csvCell(row[key])).join(','));
    res.type('text/csv; charset=utf-8');
    return res.send(`${lines.join('\r\n')}\r\n`);
  }));

  return router;
};

module.exports.csvCell = csvCell;
