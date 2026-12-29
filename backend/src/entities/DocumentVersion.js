const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define(
  'DocumentVersion',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    organizationId: { type: DataTypes.INTEGER, allowNull: false },
    documentId: { type: DataTypes.INTEGER, allowNull: false },
    versionNo: { type: DataTypes.INTEGER, allowNull: false },
    fileName: { type: DataTypes.STRING(200), allowNull: false },
    mimeType: { type: DataTypes.STRING(100), allowNull: false },
    size: { type: DataTypes.INTEGER, allowNull: false },
    checksum: { type: DataTypes.STRING(64), allowNull: false },
    note: { type: DataTypes.STRING(300), allowNull: true },
    // Rezultatul simulatorului de scanare (integrarea externa): pending | clean | infected | failed
    scanStatus: {
      type: DataTypes.ENUM('pending', 'clean', 'infected', 'failed'),
      allowNull: false,
      defaultValue: 'pending'
    },
    scanAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    createdById: { type: DataTypes.INTEGER, allowNull: false },
    // Continutul demonstrativ (text) este pastrat in baza de date; nu se citeste in liste.
    content: { type: DataTypes.TEXT, allowNull: false }
  },
  {
    tableName: 'DocumentVersion',
    timestamps: true,
    defaultScope: { attributes: { exclude: ['content'] } },
    scopes: { withContent: { attributes: { include: ['content'] } } },
    indexes: [
      { unique: true, fields: ['documentId', 'versionNo'] },
      { fields: ['organizationId'] }
    ]
  }
);
