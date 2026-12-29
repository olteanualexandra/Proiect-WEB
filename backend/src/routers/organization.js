const express = require('express');
const asyncHandler = require('../repo/asyncHandler');
const { ensureObject, parseText } = require('../repo/validation');
const { requireAdmin } = require('../repo/access');

module.exports = function createOrganizationRouter({ models }) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const { id, name, slug } = req.organization;
    res.json({ id, name, slug });
  });

  router.put('/', requireAdmin, asyncHandler(async (req, res) => {
    const name = parseText(ensureObject(req.body).name, 'name', { max: 150 });
    // Organizatia se ia din sesiune, nu din URL sau din corp.
    await models.Organization.update({ name }, { where: { id: req.organization.id } });
    res.json({ id: req.organization.id, name, slug: req.organization.slug });
  }));

  return router;
};
