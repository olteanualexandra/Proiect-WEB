// Test end-to-end in browser real (Chromium): aplicatia de productie (Express + build React) pe o baza proaspata.
// Ruleaza cu:  npm run build --prefix ../frontend  &&  npm run e2e
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { chromium } = require('playwright');
const { createDatabase } = require('../src/entities');
const { createApp } = require('../src/app');
const { seedDatabase, DEMO_PASSWORD } = require('../src/seed');

const CLIENT_DIST = path.resolve(__dirname, '../../frontend/dist');

test('flux complet in browser: creare, versiuni, aprobare, descarcare si izolare intre organizatii', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'e2e-'));
  const database = createDatabase({ storage: path.join(directory, 'e2e.sqlite') });
  await database.init();
  await seedDatabase(database, { docsPerOrg: 10, passwordHash: await bcrypt.hash(DEMO_PASSWORD, 4) });
  const app = createApp({ database, jwtSecret: 'e2e-secret-0123456789abcdef0123456789', bcryptRounds: 4, clientDist: CLIENT_DIST });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const browser = await chromium.launch();
  t.after(async () => {
    await browser.close();
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    await database.close();
    await fs.rm(directory, { recursive: true, force: true });
  });

  const login = async (page, organization, email, password = DEMO_PASSWORD) => {
    await page.goto(`${base}/login`);
    await page.getByLabel('Organizație (cod)').fill(organization);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Parolă').fill(password);
    await page.getByRole('button', { name: 'Intră în cont' }).click();
  };

  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('pageerror', (error) => consoleErrors.push(error.message));

  await t.test('utilizatorul neautentificat este trimis la login, iar parola gresita arata o eroare', async () => {
    await page.goto(`${base}/documents`);
    await page.waitForURL('**/login');
    await login(page, 'alpha', 'ana@alpha.test', 'parola-gresita-1');
    await page.getByRole('alert').waitFor();
    assert.match(await page.getByRole('alert').innerText(), /incorecte/);
  });

  let documentUrl;
  const title = `Contract E2E ${Date.now()}`;

  await t.test('Ana se autentifica, creeaza un document si adauga o versiune', async () => {
    await login(page, 'alpha', 'ana@alpha.test');
    await page.waitForURL('**/documents');
    await page.getByRole('heading', { name: 'Documente' }).waitFor();

    await page.getByRole('button', { name: 'Document nou' }).click();
    await page.getByLabel('Titlu').fill(title);
    await page.getByLabel('Etichete').fill('e2e, contract');
    await page.setInputFiles('input[type=file]', { name: 'contract.txt', mimeType: 'text/plain', buffer: Buffer.from('Textul contractului E2E, prima versiune') });
    await page.getByRole('button', { name: 'Creează' }).click();

    await page.waitForURL(/\/documents\/\d+$/);
    documentUrl = page.url();
    await page.getByRole('heading', { name: title }).waitFor();
    await page.getByText('Ciornă').first().waitFor();
    await page.getByRole('cell', { name: 'Curat' }).waitFor();

    await page.setInputFiles('input[aria-label="Fișier versiune nouă"]', { name: 'contract-v2.txt', mimeType: 'text/plain', buffer: Buffer.from('A doua versiune a contractului') });
    await page.getByRole('cell', { name: 'v2', exact: true }).waitFor();
    assert.equal(await page.getByRole('row').filter({ hasText: 'contract-v2.txt' }).count(), 1);
  });

  await t.test('Ana trimite la revizuire, dar nu poate aproba; un link direct functioneaza (fallback SPA)', async () => {
    await page.getByRole('button', { name: 'Trimite la revizuire' }).click();
    await page.getByText('În revizuire').first().waitFor();
    assert.equal(await page.getByRole('button', { name: 'Aprobă' }).count(), 0);

    await page.goto(documentUrl);
    await page.getByRole('heading', { name: title }).waitFor();
  });

  await t.test('adminul gaseste documentul prin cautare, il aproba si descarca versiunea', async () => {
    await page.getByRole('button', { name: 'Ieșire' }).click();
    await page.waitForURL('**/login');
    await login(page, 'alpha', 'admin@alpha.test');
    await page.waitForURL('**/documents');

    await page.getByLabel('Caută în titlu, descriere, etichete și conținut').fill('A doua versiune');
    await page.getByRole('button', { name: 'Caută' }).click();
    await page.getByRole('link', { name: title }).click();
    await page.getByRole('button', { name: 'Aprobă' }).click();
    await page.getByText('Aprobat').first().waitFor();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('row').filter({ hasText: 'contract-v2.txt' }).getByRole('link', { name: 'Descarcă' }).click()
    ]);
    assert.equal(download.suggestedFilename(), 'contract-v2.txt');
    assert.equal(await fs.readFile(await download.path(), 'utf8'), 'A doua versiune a contractului');
  });

  await t.test('un administrator din alta organizatie nu poate vedea documentul', async () => {
    const otherContext = await browser.newContext();
    const other = await otherContext.newPage();
    await login(other, 'beta', 'admin@beta.test');
    await other.waitForURL('**/documents');
    await other.goto(documentUrl);
    await other.getByText('Documentul nu a fost gasit.').waitFor();
    assert.equal(await other.getByRole('heading', { name: title }).count(), 0);

    await other.goto(`${base}/documents`);
    await other.getByLabel('Caută în titlu, descriere, etichete și conținut').fill(title);
    await other.getByRole('button', { name: 'Caută' }).click();
    await other.getByText('Nu există documente pentru filtrele alese.').waitFor();
    await otherContext.close();
  });

  await t.test('pagina de membri arata doar organizatia proprie', async () => {
    await page.goto(`${base}/members`);
    await page.getByRole('heading', { name: 'Membri' }).waitFor();
    const emails = await page.getByRole('cell').allInnerTexts();
    assert.ok(emails.some((text) => text.endsWith('@alpha.test')));
    assert.ok(!emails.some((text) => text.endsWith('@beta.test') || text.endsWith('@gamma.test')));
  });

  assert.deepEqual(consoleErrors, []);
});
