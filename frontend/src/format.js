export const STATUS_LABELS = {
  draft: 'Ciornă',
  in_review: 'În revizuire',
  approved: 'Aprobat',
  archived: 'Arhivat'
};

export const STATUS_COLORS = {
  draft: 'default',
  in_review: 'warning',
  approved: 'success',
  archived: 'info'
};

export const TRANSITION_LABELS = {
  in_review: 'Trimite la revizuire',
  approved: 'Aprobă',
  draft: 'Readu la ciornă',
  archived: 'Arhivează'
};

export const SCAN_LABELS = {
  pending: 'În așteptare',
  clean: 'Curat',
  infected: 'Infectat',
  failed: 'Scanare eșuată'
};

export const SCAN_COLORS = {
  pending: 'default',
  clean: 'success',
  infected: 'error',
  failed: 'warning'
};

export const VISIBILITY_LABELS = {
  private: 'Privat',
  organization: 'Toată organizația'
};

export const formatDate = (value) => new Date(value).toLocaleString('ro-RO');

export const formatSize = (bytes) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`);

export const fullName = (person) => (person ? `${person.prenume} ${person.nume}` : '—');

export const MAX_FILE_CHARS = 1_000_000;

// Citeste un fisier text ales de utilizator; serverul accepta continut text (demo).
export async function readTextFile(file) {
  const content = await file.text();
  if (content.length === 0) throw new Error('Fișierul este gol.');
  if (content.length > MAX_FILE_CHARS) throw new Error('Fișierul depășește 1.000.000 de caractere.');
  return { fileName: file.name, mimeType: file.type || 'text/plain', content };
}
