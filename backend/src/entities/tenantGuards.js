// Plasa de siguranta la nivel de baza de date (pachetul TEN, "constrangeri").
// Chiar daca o ruta are un bug si uita filtrul pe organizatie, SQLite refuza sa lege
// intre ele randuri din organizatii diferite si refuza schimbarea organizatiei unui rand.

const TENANT_TABLES = ['User', 'Folder', 'Document', 'DocumentVersion', 'DocumentShare'];

const CROSS_REFERENCES = [
  { table: 'Folder', column: 'parentId', refTable: 'Folder', nullable: true },
  { table: 'Document', column: 'folderId', refTable: 'Folder', nullable: true },
  { table: 'Document', column: 'ownerId', refTable: 'User', nullable: false },
  { table: 'DocumentVersion', column: 'documentId', refTable: 'Document', nullable: false },
  { table: 'DocumentVersion', column: 'createdById', refTable: 'User', nullable: false },
  { table: 'DocumentShare', column: 'documentId', refTable: 'Document', nullable: false },
  { table: 'DocumentShare', column: 'userId', refTable: 'User', nullable: false }
];

function triggerStatements() {
  const statements = [];

  for (const { table, column, refTable, nullable } of CROSS_REFERENCES) {
    for (const event of ['INSERT', 'UPDATE']) {
      const guard = nullable ? `NEW."${column}" IS NOT NULL AND ` : '';
      statements.push(`
        CREATE TRIGGER IF NOT EXISTS "tenant_${table}_${column}_${event.toLowerCase()}"
        BEFORE ${event} ON "${table}"
        WHEN ${guard}(SELECT "organizationId" FROM "${refTable}" WHERE "id" = NEW."${column}") IS NOT NEW."organizationId"
        BEGIN
          SELECT RAISE(ABORT, 'tenant_violation');
        END`);
    }
  }

  for (const table of TENANT_TABLES) {
    statements.push(`
      CREATE TRIGGER IF NOT EXISTS "tenant_${table}_immutable"
      BEFORE UPDATE OF "organizationId" ON "${table}"
      WHEN NEW."organizationId" IS NOT OLD."organizationId"
      BEGIN
        SELECT RAISE(ABORT, 'tenant_immutable');
      END`);
  }

  return statements;
}

async function installTenantGuards(sequelize) {
  for (const statement of triggerStatements()) {
    await sequelize.query(statement);
  }
}

module.exports = { installTenantGuards, TENANT_TABLES };
