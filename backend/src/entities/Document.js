const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define(
  'Document',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    organizationId: { type: DataTypes.INTEGER, allowNull: false },
    folderId: { type: DataTypes.INTEGER, allowNull: true },
    ownerId: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING(200), allowNull: false, validate: { notEmpty: true } },
    description: { type: DataTypes.TEXT, allowNull: true },
    // Etichetele sunt pastrate normalizate, separate prin virgula (ex: "contract,2026").
    tags: { type: DataTypes.STRING(400), allowNull: false, defaultValue: '' },
    status: {
      type: DataTypes.ENUM('draft', 'in_review', 'approved', 'archived'),
      allowNull: false,
      defaultValue: 'draft'
    },
    visibility: {
      type: DataTypes.ENUM('private', 'organization'),
      allowNull: false,
      defaultValue: 'private'
    },
    currentVersionNo: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }
  },
  {
    tableName: 'Document',
    timestamps: true,
    indexes: [
      { fields: ['organizationId', 'status'] },
      { fields: ['organizationId', 'updatedAt'] },
      { fields: ['organizationId', 'folderId'] },
      { fields: ['organizationId', 'ownerId'] }
    ]
  }
);
