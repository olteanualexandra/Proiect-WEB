// Genereaza docs/openapi.json (contract API) - util si ca intrare pentru scanarea ZAP a API-ului.
//   node scripts/gen-openapi.js
const fs = require('node:fs');
const path = require('node:path');

const id = { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } };
const versionNo = { name: 'versionNo', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } };
const query = (name, schema = { type: 'string' }) => ({ name, in: 'query', required: false, schema });
const json = (properties, required = []) => ({
  required: true,
  content: { 'application/json': { schema: { type: 'object', required, properties } } }
});
const str = { type: 'string' };
const file = { type: 'object', required: ['fileName', 'mimeType', 'content'], properties: { fileName: str, mimeType: str, content: str, note: str } };

const ok = (description = 'OK') => ({ [description === 'Creat' ? '201' : '200']: { description } });
const op = (summary, extra = {}) => ({ summary, responses: { ...ok(), '401': { description: 'Neautentificat' }, '404': { description: 'Negasit' } }, ...extra });

const spec = {
  openapi: '3.0.3',
  info: { title: 'API documente multi-tenant', version: '1.0.0', description: 'Toate rutele (in afara de /auth/login si /health) cer cookie-ul de sesiune `token`.' },
  servers: [{ url: 'http://localhost:3000' }],
  components: { securitySchemes: { sessionCookie: { type: 'apiKey', in: 'cookie', name: 'token' } } },
  security: [{ sessionCookie: [] }],
  paths: {
    '/api/health': { get: { summary: 'Stare server', security: [], responses: { 200: { description: 'OK' } } } },
    '/api/auth/login': { post: { summary: 'Autentificare', security: [], requestBody: json({ organization: str, email: str, password: str }, ['organization', 'email', 'password']), responses: { 200: { description: 'OK, seteaza cookie' }, 401: { description: 'Credentiale incorecte' }, 429: { description: 'Prea multe incercari' } } } },
    '/api/auth/logout': { post: { summary: 'Deconectare', security: [], responses: { 204: { description: 'Cookie sters' } } } },
    '/api/auth/me': { get: op('Sesiunea curenta') },
    '/api/auth/change-password': { post: op('Schimba parola', { requestBody: json({ currentPassword: str, newPassword: str }, ['currentPassword', 'newPassword']) }) },
    '/api/organization': { get: op('Organizatia mea'), put: op('Redenumeste organizatia (admin)', { requestBody: json({ name: str }, ['name']) }) },
    '/api/members': { get: op('Membrii organizatiei'), post: op('Adauga membru (admin)', { requestBody: json({ email: str, nume: str, prenume: str, password: str, role: { type: 'string', enum: ['admin', 'member'] } }, ['email', 'nume', 'prenume', 'password']) }) },
    '/api/members/{id}': { parameters: [id], patch: op('Modifica membru (admin)', { requestBody: json({ nume: str, prenume: str, role: str }) }), delete: op('Sterge membru (admin)') },
    '/api/folders': { get: op('Foldere'), post: op('Creeaza folder', { requestBody: json({ name: str, parentId: { type: 'integer', nullable: true } }, ['name']) }) },
    '/api/folders/{id}': { parameters: [id], put: op('Redenumeste/muta folder (admin)', { requestBody: json({ name: str, parentId: { type: 'integer', nullable: true } }) }), delete: op('Sterge folder gol (admin)') },
    '/api/documents': {
      get: op('Lista documente cu filtre, cautare, sortare si paginare', { parameters: [query('page', { type: 'integer' }), query('limit', { type: 'integer' }), query('q'), query('status'), query('visibility'), query('tag'), query('ownerId', { type: 'integer' }), query('folderId'), query('sortBy'), query('sortOrder')] }),
      post: op('Creeaza document cu prima versiune', { requestBody: json({ title: str, description: str, tags: { type: 'array', items: str }, visibility: str, folderId: { type: 'integer' }, file }, ['title', 'file']) })
    },
    '/api/documents/{id}': { parameters: [id], get: op('Detaliu document'), put: op('Modifica metadate (draft)', { requestBody: json({ title: str, description: str, tags: { type: 'array', items: str }, visibility: str, folderId: { type: 'integer', nullable: true } }) }), delete: op('Sterge document') },
    '/api/documents/{id}/transition': { parameters: [id], post: op('Schimba starea', { requestBody: json({ to: { type: 'string', enum: ['draft', 'in_review', 'approved', 'archived'] } }, ['to']) }) },
    '/api/documents/{id}/versions': { parameters: [id], post: op('Adauga versiune (draft)', { requestBody: { required: true, content: { 'application/json': { schema: file } } } }) },
    '/api/documents/{id}/versions/{versionNo}/download': { parameters: [id, versionNo], get: op('Descarca versiunea (doar daca scanarea e curata)') },
    '/api/documents/{id}/versions/{versionNo}/scan': { parameters: [id, versionNo], post: op('Re-scaneaza versiunea') },
    '/api/documents/{id}/shares': { parameters: [id], get: op('Partajari'), put: op('Inlocuieste partajarile', { requestBody: json({ shares: { type: 'array', items: { type: 'object', properties: { userId: { type: 'integer' }, permission: { type: 'string', enum: ['read', 'edit'] } } } } }, ['shares']) }) },
    '/api/export/documents': { get: op('Export documente vizibile', { parameters: [query('format', { type: 'string', enum: ['json', 'csv'] })] }) }
  }
};

const target = path.join(__dirname, '..', '..', 'docs', 'openapi.json');
fs.writeFileSync(target, `${JSON.stringify(spec, null, 2)}\n`);
console.log(`Scris ${target} (${Object.keys(spec.paths).length} cai)`);
