const { DataTypes } = require('sequelize');

module.exports = (sequelize) => sequelize.define(
  'Organization',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(150), allowNull: false, validate: { notEmpty: true } },
    slug: {
      type: DataTypes.STRING(50),
      allowNull: false,
      unique: true,
      validate: { is: /^[a-z0-9]+(-[a-z0-9]+)*$/ }
    }
  },
  { tableName: 'Organization', timestamps: true }
);
