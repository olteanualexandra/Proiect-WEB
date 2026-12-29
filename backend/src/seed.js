// Date sintetice si reproductibile (generator pseudo-aleator cu seed fix).
// Nu contin fisiere personale: doar texte generate.

const DEMO_PASSWORD = 'Parola-Demo-2026!';

const ORGANIZATIONS = [
  { name: 'Alpha Consulting SRL', slug: 'alpha', people: ['Admin Alpha', 'Ana Popescu', 'Bogdan Ionescu', 'Carmen Dinu'] },
  { name: 'Beta Studio SA', slug: 'beta', people: ['Admin Beta', 'Dan Matei', 'Elena Radu', 'Filip Neagu'] },
  { name: 'Gamma Labs SRL', slug: 'gamma', people: ['Admin Gamma', 'Gina Stan', 'Horia Tudor', 'Ioana Vasile'] }
];

const FOLDERS = [
  ['Contracte', null], ['Financiar', null], ['Resurse umane', null], ['Proiecte', null],
  ['Furnizori', 'Contracte'], ['Clienti', 'Contracte'], ['Facturi', 'Financiar'], ['Rapoarte', 'Proiecte']
];

const WORDS = ['contract', 'raport', 'factura', 'oferta', 'proces', 'plan', 'audit', 'buget', 'minuta', 'politica',
  'anexa', 'procedura', 'analiza', 'cerere', 'acord', 'specificatie'];
const TOPICS = ['trimestrial', 'anual', 'intern', 'partener', 'investitie', 'achizitii', 'securitate', 'calitate'];
const TAGS = ['urgent', 'intern', 'client', 'legal', 'finante', 'hr', 'arhiva', 'proiect'];
const STATUS_MIX = ['draft', 'draft', 'draft', 'in_review', 'approved', 'approved', 'approved', 'archived'];

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (random, list) => list[Math.floor(random() * list.length)];

function splitName(fullName) {
  const [prenume, ...rest] = fullName.split(' ');
  return { prenume, nume: rest.join(' ') || prenume };
}

async function seedDatabase(database, { docsPerOrg = 400, passwordHash, seed = 20261130 } = {}) {
  const { sequelize, models } = database;
  const { Organization, User, Folder, Document, DocumentVersion, DocumentShare } = models;
  const random = createRandom(seed);
  const hash = passwordHash;
  if (!hash) throw new Error('seedDatabase are nevoie de passwordHash.');

  const summary = [];

  for (const org of ORGANIZATIONS) {
    await sequelize.transaction(async (transaction) => {
      const organization = await Organization.create({ name: org.name, slug: org.slug }, { transaction });
      const organizationId = organization.id;
      const marker = `SECRET-${org.slug.toUpperCase()}`;

      const users = [];
      for (const [index, fullName] of org.people.entries()) {
        const { nume, prenume } = splitName(fullName);
        const email = index === 0 ? `admin@${org.slug}.test` : `${prenume.toLowerCase()}@${org.slug}.test`;
        users.push(await User.create({
          organizationId, email, nume, prenume, passwordHash: hash, role: index === 0 ? 'admin' : 'member'
        }, { transaction }));
      }

      const folderByName = new Map();
      for (const [name, parentName] of FOLDERS) {
        const folder = await Folder.create({
          organizationId, name, parentId: parentName ? folderByName.get(parentName).id : null
        }, { transaction });
        folderByName.set(name, folder);
      }
      const folders = [...folderByName.values()];

      const documentRows = [];
      for (let index = 0; index < docsPerOrg; index += 1) {
        const owner = pick(random, users);
        const status = pick(random, STATUS_MIX);
        const folder = random() < 0.85 ? pick(random, folders) : null;
        const versions = 1 + Math.floor(random() * 3);
        documentRows.push({
          organizationId,
          folderId: folder ? folder.id : null,
          ownerId: owner.id,
          title: `${pick(random, WORDS)} ${pick(random, TOPICS)} ${org.slug}-${index + 1}`,
          description: `Document sintetic ${index + 1} al organizatiei ${org.name}.`,
          tags: [...new Set([pick(random, TAGS), pick(random, TAGS)])].join(','),
          status,
          visibility: random() < 0.6 ? 'organization' : 'private',
          currentVersionNo: versions
        });
      }
      const documents = await Document.bulkCreate(documentRows, { transaction, returning: true });

      const versionRows = [];
      const shareRows = [];
      for (const [index, document] of documents.entries()) {
        const row = documentRows[index];
        for (let versionNo = 1; versionNo <= row.currentVersionNo; versionNo += 1) {
          const content = `${marker} ${row.title} versiunea ${versionNo}. `
            + `Text generat pentru demonstratie, fara date personale. ${pick(random, WORDS)} ${pick(random, TOPICS)}.`;
          versionRows.push({
            organizationId,
            documentId: document.id,
            versionNo,
            fileName: `${row.title.replace(/\s+/g, '-')}-v${versionNo}.txt`,
            mimeType: 'text/plain',
            size: Buffer.byteLength(content),
            checksum: '0'.repeat(64),
            scanStatus: 'clean',
            scanAttempts: 1,
            createdById: row.ownerId,
            content
          });
        }
        if (row.visibility === 'private' && random() < 0.3) {
          const target = pick(random, users);
          if (target.id !== row.ownerId) {
            shareRows.push({
              organizationId, documentId: document.id, userId: target.id,
              permission: random() < 0.5 ? 'edit' : 'read'
            });
          }
        }
      }

      for (let start = 0; start < versionRows.length; start += 500) {
        await DocumentVersion.bulkCreate(versionRows.slice(start, start + 500), { transaction });
      }
      if (shareRows.length > 0) await DocumentShare.bulkCreate(shareRows, { transaction });

      summary.push({ slug: org.slug, organizationId, users: users.length, folders: folders.length, documents: documents.length });
    });
  }

  return summary;
}

module.exports = { seedDatabase, ORGANIZATIONS, DEMO_PASSWORD };
