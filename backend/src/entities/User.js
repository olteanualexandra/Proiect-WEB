const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const User = sequelize.define(
    'User',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      organizationId: { type: DataTypes.INTEGER, allowNull: false },
      email: {
        type: DataTypes.STRING(255),
        allowNull: false,
        validate: { isEmail: true }
      },
      passwordHash: { type: DataTypes.STRING(100), allowNull: false },
      nume: { type: DataTypes.STRING(100), allowNull: false, validate: { notEmpty: true } },
      prenume: { type: DataTypes.STRING(100), allowNull: false, validate: { notEmpty: true } },
      role: {
        type: DataTypes.ENUM('admin', 'member'),
        allowNull: false,
        defaultValue: 'member'
      }
    },
    {
      tableName: 'User',
      timestamps: true,
      // Hash-ul parolei nu iese niciodata din model decat daca este cerut explicit.
      defaultScope: { attributes: { exclude: ['passwordHash'] } },
      scopes: { withPassword: { attributes: { include: ['passwordHash'] } } },
      // Emailul este unic DOAR in interiorul organizatiei: nu dezvaluim ce emailuri exista in alta organizatie.
      indexes: [{ unique: true, fields: ['organizationId', 'email'] }]
    }
  );
  return User;
};
