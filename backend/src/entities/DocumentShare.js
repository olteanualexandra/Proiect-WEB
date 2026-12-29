const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define(
  'DocumentShare',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    organizationId: { type: DataTypes.INTEGER, allowNull: false },
    documentId: { type: DataTypes.INTEGER, allowNull: false },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    permission: {
      type: DataTypes.ENUM('read', 'edit'),
      allowNull: false,
      defaultValue: 'read'
    }
  },
  {
    tableName: 'DocumentShare',
    timestamps: true,
    indexes: [
      { unique: true, fields: ['documentId', 'userId'] },
      { fields: ['organizationId', 'userId'] }
    ]
  }
);
