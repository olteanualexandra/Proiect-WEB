const createSequelize = require('../repo/database');
const defineOrganization = require('./Organization');
const defineUser = require('./User');
const defineFolder = require('./Folder');
const defineDocument = require('./Document');
const defineDocumentVersion = require('./DocumentVersion');
const defineDocumentShare = require('./DocumentShare');
const { installTenantGuards } = require('./tenantGuards');

function createDatabase({ storage, logging = false } = {}) {
  const sequelize = createSequelize({ storage, logging });

  const Organization = defineOrganization(sequelize);
  const User = defineUser(sequelize);
  const Folder = defineFolder(sequelize);
  const Document = defineDocument(sequelize);
  const DocumentVersion = defineDocumentVersion(sequelize);
  const DocumentShare = defineDocumentShare(sequelize);

  const orgKey = { name: 'organizationId', allowNull: false };
  for (const Model of [User, Folder, Document, DocumentVersion, DocumentShare]) {
    Organization.hasMany(Model, { foreignKey: orgKey, onDelete: 'RESTRICT' });
    Model.belongsTo(Organization, { as: 'organization', foreignKey: orgKey, onDelete: 'RESTRICT' });
  }

  Folder.hasMany(Folder, { as: 'children', foreignKey: 'parentId', onDelete: 'RESTRICT' });
  Folder.belongsTo(Folder, { as: 'parent', foreignKey: 'parentId' });

  Folder.hasMany(Document, { as: 'documents', foreignKey: 'folderId', onDelete: 'RESTRICT' });
  Document.belongsTo(Folder, { as: 'folder', foreignKey: 'folderId' });

  User.hasMany(Document, { as: 'ownedDocuments', foreignKey: { name: 'ownerId', allowNull: false }, onDelete: 'RESTRICT' });
  Document.belongsTo(User, { as: 'owner', foreignKey: { name: 'ownerId', allowNull: false } });

  Document.hasMany(DocumentVersion, { as: 'versions', foreignKey: { name: 'documentId', allowNull: false }, onDelete: 'CASCADE' });
  DocumentVersion.belongsTo(Document, { as: 'document', foreignKey: { name: 'documentId', allowNull: false } });
  DocumentVersion.belongsTo(User, { as: 'createdBy', foreignKey: { name: 'createdById', allowNull: false }, onDelete: 'RESTRICT' });

  Document.hasMany(DocumentShare, { as: 'shares', foreignKey: { name: 'documentId', allowNull: false }, onDelete: 'CASCADE' });
  DocumentShare.belongsTo(Document, { as: 'document', foreignKey: { name: 'documentId', allowNull: false } });
  User.hasMany(DocumentShare, { as: 'shares', foreignKey: { name: 'userId', allowNull: false }, onDelete: 'CASCADE' });
  DocumentShare.belongsTo(User, { as: 'user', foreignKey: { name: 'userId', allowNull: false } });

  const models = { Organization, User, Folder, Document, DocumentVersion, DocumentShare };

  return {
    sequelize,
    models,
    // sync() fara force/alter: creeaza tabelele lipsa si nu sterge date existente.
    async init() {
      // WAL: citirile nu blocheaza scrierile (si invers). Ramane setat in fisierul bazei de date.
      await sequelize.query('PRAGMA journal_mode = WAL');
      await sequelize.sync();
      await installTenantGuards(sequelize);
    },
    // Sterge TOATE tabelele (si datele). Cheile externe sunt RESTRICT, deci le dezactivam doar
    // cat dureaza stergerea; dupa aceea se apeleaza init() pentru recreare.
    async reset() {
      await sequelize.query('PRAGMA foreign_keys = OFF');
      try {
        await sequelize.drop();
      } finally {
        await sequelize.query('PRAGMA foreign_keys = ON');
      }
    },
    close: () => sequelize.close()
  };
}

module.exports = { createDatabase };
