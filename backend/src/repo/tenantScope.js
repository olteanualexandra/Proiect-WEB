const { Op } = require('sequelize');

// Pachetul TEN: UNICUL loc prin care rutele ating tabelele care apartin unei organizatii.
// Fiecare metoda adauga automat `organizationId = <organizatia din sesiune>`.
// Rutele nu primesc niciodata modelul "gol", deci nu pot uita filtrul.

function scopeOptions(options, organizationId) {
  const base = options || {};
  const where = base.where
    ? { [Op.and]: [base.where, { organizationId }] }
    : { organizationId };
  return { ...base, where };
}

// Protectie impotriva mass assignment: clientul nu poate alege id-ul sau organizatia.
function stripProtected(values) {
  const { id: _id, organizationId: _organizationId, ...rest } = values || {};
  return rest;
}

function tenantModel(Model, organizationId) {
  if (!Number.isSafeInteger(organizationId) || organizationId < 1) {
    throw new Error('organizationId invalid pentru tenantModel.');
  }

  return Object.freeze({
    findAll: (options) => Model.findAll(scopeOptions(options, organizationId)),
    findOne: (options) => Model.findOne(scopeOptions(options, organizationId)),
    findByPk: (id, options) => Model.findOne(scopeOptions({ ...options, where: { id } }, organizationId)),
    findAndCountAll: (options) => Model.findAndCountAll(scopeOptions(options, organizationId)),
    count: (options) => Model.count(scopeOptions(options, organizationId)),
    create: (values, options) => Model.create({ ...stripProtected(values), organizationId }, options),
    bulkCreate: (rows, options) => Model.bulkCreate(
      rows.map((row) => ({ ...stripProtected(row), organizationId })),
      options
    ),
    update: (values, options) => Model.update(stripProtected(values), scopeOptions(options, organizationId)),
    destroy: (options) => Model.destroy(scopeOptions(options, organizationId))
  });
}

function forTenant(models, organizationId) {
  return Object.freeze({
    organizationId,
    User: tenantModel(models.User, organizationId),
    Folder: tenantModel(models.Folder, organizationId),
    Document: tenantModel(models.Document, organizationId),
    DocumentVersion: tenantModel(models.DocumentVersion, organizationId),
    DocumentVersionFull: tenantModel(models.DocumentVersion.scope('withContent'), organizationId),
    DocumentShare: tenantModel(models.DocumentShare, organizationId)
  });
}

module.exports = { forTenant, tenantModel, scopeOptions };
