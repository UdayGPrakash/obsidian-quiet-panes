// Path helpers for vault-relative paths.
export const dirname = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
export const basename = (p) => p.slice(p.lastIndexOf('/') + 1);
export const stripMd = (p) => (/\.md$/i.test(p) ? p.slice(0, -3) : p);
export const titleOf = (p) => stripMd(basename(p));
