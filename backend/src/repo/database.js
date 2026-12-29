const path = require('node:path');
const { Sequelize } = require('sequelize');

// Fabrica de conexiuni: fiecare aplicatie (si fiecare test) isi poate crea baza ei.
function createSequelize({ storage, logging = false } = {}) {
  const sequelize = new Sequelize({
    dialect: 'sqlite',
    storage: storage || process.env.DATABASE_STORAGE || path.join(process.cwd(), 'data.sqlite'),
    logging
  });

  return sequelize;
}

module.exports = createSequelize;
