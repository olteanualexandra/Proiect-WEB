// Initializeaza baza (tabele + garduri de tenant) si o populeaza cu 3 organizatii sintetice.
//   node scripts/seed.js --docs-per-org=400
//   node scripts/seed.js --force      (sterge si recreeaza TOATE tabelele)
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { createDatabase } = require('../src/entities');
const { seedDatabase, DEMO_PASSWORD } = require('../src/seed');

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const docsArg = args.find((arg) => arg.startsWith('--docs-per-org='));
  const docsPerOrg = docsArg ? Number(docsArg.split('=')[1]) : 400;
  if (!Number.isInteger(docsPerOrg) || docsPerOrg < 1) {
    throw new Error('--docs-per-org trebuie sa fie un intreg pozitiv.');
  }

  const database = createDatabase({ storage: process.env.DATABASE_STORAGE });
  try {
    if (force) {
      await database.reset();
    }
    await database.init();

    if (await database.models.Organization.count() > 0) {
      console.log('Baza contine deja date. Foloseste --force pentru a o recrea.');
      return;
    }

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, Number(process.env.BCRYPT_ROUNDS) || 10);
    const startedAt = Date.now();
    const summary = await seedDatabase(database, { docsPerOrg, passwordHash });
    console.table(summary);
    console.log(`Seed terminat in ${Date.now() - startedAt} ms. Parola demo pentru toate conturile: ${DEMO_PASSWORD}`);
    console.log('Exemple de login: organization=alpha, email=admin@alpha.test');
  } finally {
    await database.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
