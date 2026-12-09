// Characters Obsidian refuses in file names, plus the ones that break wiki links.
export const INVALID_NAME_CHARS = /[\\/:*?"<>|#^[\]]/;

export function validateName(name) {
  if (typeof name !== 'string') return 'A name is required.';
  const trimmed = name.trim();
  if (!trimmed) return 'A name is required.';
  if (trimmed !== name) return 'Names cannot start or end with a space.';
  if (trimmed.startsWith('.')) return 'Names cannot start with a dot.';
  if (INVALID_NAME_CHARS.test(trimmed)) return 'Names cannot contain \\ / : * ? " < > | # ^ [ ]';
  if (trimmed.length > 200) return 'That name is too long.';
  if (/[\u0000-\u001f]/.test(trimmed)) return 'Names cannot contain control characters.';
  return null;
}
