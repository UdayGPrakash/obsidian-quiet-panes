// Theme tokens. The stylesheet, the settings and the contrast test all read from this one
// table. Surfaces follow one pattern: a softly tinted sidebar, with the
// note list and the editor sharing a single background.
export const THEMES = {
  paper: {
    label: 'Paper', scheme: 'light',
    'sidebar-bg': '#F1EEE9', 'sidebar-text': '#24211E', 'sidebar-selected': '#E1DCD4', 'sidebar-muted': '#5F5951',
    'list-bg': '#FDFCFA', 'editor-bg': '#FDFCFA', text: '#24211E', muted: '#6A645C', border: '#E4E0D9',
    accent: '#B4452F', 'accent-hover': '#8E3422', 'on-accent': '#FFFFFF', card: '#FFFFFF',
    'link-active': '#F7E6E1', saved: '#3E7D5A',
  },
  graphite: {
    label: 'Graphite', scheme: 'dark',
    'sidebar-bg': '#2A2927', 'sidebar-text': '#E3DED7', 'sidebar-selected': '#3C3A37', 'sidebar-muted': '#B3ADA4',
    'list-bg': '#1F1E1C', 'editor-bg': '#1F1E1C', text: '#E8E4DE', muted: '#A39D94', border: '#36332F',
    accent: '#E87A63', 'accent-hover': '#F09481', 'on-accent': '#1F1E1C', card: '#2C2A28',
    'link-active': '#4A2A23', saved: '#6FBF8E',
  },
  sand: {
    label: 'Sand', scheme: 'light',
    'sidebar-bg': '#EFE6D3', 'sidebar-text': '#3B3024', 'sidebar-selected': '#E2D6BD', 'sidebar-muted': '#6B5B45',
    'list-bg': '#FBF5E9', 'editor-bg': '#FBF5E9', text: '#3B3024', muted: '#6B5B45', border: '#E2D6BD',
    accent: '#9A5B13', 'accent-hover': '#7A4709', 'on-accent': '#FFFFFF', card: '#FFFDF8',
    'link-active': '#F1DFC0', saved: '#4C7A4A',
  },
  midnight: {
    label: 'Midnight', scheme: 'dark',
    'sidebar-bg': '#1F262F', 'sidebar-text': '#DCE2EA', 'sidebar-selected': '#2F3946', 'sidebar-muted': '#A9B4C2',
    'list-bg': '#161B22', 'editor-bg': '#161B22', text: '#E3E8EF', muted: '#9AA6B5', border: '#2B3440',
    accent: '#6CB0F5', 'accent-hover': '#93C5F8', 'on-accent': '#0F1318', card: '#1F2630',
    'link-active': '#1E3A5A', saved: '#6FBF8E',
  },
};
export const THEME_IDS = Object.keys(THEMES);
export const LIGHT_THEMES = THEME_IDS.filter((t) => THEMES[t].scheme === 'light');
export const DARK_THEMES = THEME_IDS.filter((t) => THEMES[t].scheme === 'dark');

function channel(v) {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
