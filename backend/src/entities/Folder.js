const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define(
  'Folder',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    organizationId: { type: DataTypes.INTEGER, allowNull: false },
    parentId: { type: DataTypes.INTEGER, allowNull: true },
    name: { type: DataTypes.STRING(120), allowNull: false, validate: { notEmpty: true } }
  },
  {
    tableName: 'Folder',
    timestamps: true,
    indexes: [{ fields: ['organizationId', 'parentId'] }]
  }
);
