// Masina de stari explicita pentru documente (pachetul STA nu e obligatoriu aici,
// dar regula "multi-stare" din specificatia generala cere tranzitii si actori clari).
//
// 'edit'  = proprietarul, un editor cu care s-a partajat sau un admin
// 'admin' = doar rolul privilegiat al organizatiei

const STATUSES = ['draft', 'in_review', 'approved', 'archived'];

const TRANSITIONS = {
  draft: { in_review: 'edit', archived: 'admin' },
  in_review: { approved: 'admin', draft: 'edit' },
  approved: { archived: 'admin' },
  archived: { draft: 'admin' }
};

function requiredActor(from, to) {
  return TRANSITIONS[from] ? TRANSITIONS[from][to] || null : null;
}

function allowedTransitions(from, { canEdit, isAdmin }) {
  const next = TRANSITIONS[from] || {};
  return Object.entries(next)
    .filter(([, actor]) => (actor === 'admin' ? isAdmin : canEdit))
    .map(([to]) => to);
}

module.exports = { STATUSES, TRANSITIONS, requiredActor, allowedTransitions };
