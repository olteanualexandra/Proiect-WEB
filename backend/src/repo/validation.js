const HttpError = require('./httpErrors');

function ensureObject(body, label = 'Corpul cererii') {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, `${label} trebuie sa fie un obiect JSON.`);
  }
  return body;
}

function requireFields(body, fields) {
  ensureObject(body);
  const missing = fields.filter((field) => (
    typeof body[field] !== 'string' || body[field].trim().length === 0
  ));

  if (missing.length > 0) {
    throw new HttpError(400, `Campuri obligatorii: ${missing.join(', ')}.`);
  }
}

function parseId(value, label = 'id') {
  const valid = typeof value === 'number'
    ? Number.isSafeInteger(value) && value >= 1
    : typeof value === 'string' && /^[1-9]\d{0,14}$/.test(value);
  if (!valid) {
    throw new HttpError(400, `${label} trebuie sa fie un numar intreg pozitiv.`);
  }
  return Number(value);
}

function parseText(value, label, { max, min = 1, optional = false } = {}) {
  if (value === undefined || value === null) {
    if (optional) return null;
    throw new HttpError(400, `${label} este obligatoriu.`);
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, `${label} trebuie sa fie text.`);
  }
  const text = value.trim();
  if (optional && text.length === 0) return null;
  if (text.length < min || (min > 0 && text.length === 0)) {
    throw new HttpError(400, `${label} trebuie sa fie un text nevid.`);
  }
  if (max && text.length > max) {
    throw new HttpError(400, `${label} poate avea cel mult ${max} caractere.`);
  }
  return text;
}

function parseEnum(value, allowed, label) {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw new HttpError(400, `${label} trebuie sa fie una dintre valorile: ${allowed.join(', ')}.`);
  }
  return value;
}

function parsePositiveQuery(value, name, defaultValue) {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new HttpError(400, `${name} trebuie sa fie un numar intreg pozitiv.`);
  }
  return Number(value);
}

function parsePagination(query, { defaultLimit = 10, maxLimit = 100 } = {}) {
  const page = parsePositiveQuery(query.page, 'page', 1);
  const limit = parsePositiveQuery(query.limit, 'limit', defaultLimit);
  if (limit > maxLimit) {
    throw new HttpError(400, `limit nu poate fi mai mare decat ${maxLimit}.`);
  }
  const offset = (page - 1) * limit;
  if (!Number.isSafeInteger(offset)) {
    throw new HttpError(400, 'Combinatia page si limit este prea mare.');
  }
  return { page, limit, offset };
}

function parseSort(query, allowedFields, defaultField, defaultOrder = 'ASC') {
  const sortBy = query.sortBy === undefined ? defaultField : query.sortBy;
  if (typeof sortBy !== 'string' || !allowedFields.includes(sortBy)) {
    throw new HttpError(400, `sortBy trebuie sa fie una dintre valorile: ${allowedFields.join(', ')}.`);
  }
  const rawOrder = query.sortOrder === undefined ? defaultOrder : query.sortOrder;
  const sortOrder = typeof rawOrder === 'string' ? rawOrder.toUpperCase() : '';
  if (sortOrder !== 'ASC' && sortOrder !== 'DESC') {
    throw new HttpError(400, 'sortOrder trebuie sa fie ASC sau DESC.');
  }
  return { sortBy, sortOrder };
}

function queryText(query, name, { max = 200 } = {}) {
  const value = query[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max) {
    throw new HttpError(400, `${name} trebuie sa fie un text nevid de cel mult ${max} caractere.`);
  }
  return value.trim();
}

module.exports = {
  ensureObject,
  requireFields,
  parseId,
  parseText,
  parseEnum,
  parsePagination,
  parseSort,
  queryText
};
