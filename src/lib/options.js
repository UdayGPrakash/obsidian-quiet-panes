import { LIGHT_THEMES, DARK_THEMES } from './themes.js';

// The buttons of the formatting bar, in the order they appear. Each has its own switch.
export const FORMAT_BUTTONS = [
  ['heading', 'Heading'], ['task', 'Checkbox'], ['list', 'List'],
  ['bold', 'Bold'], ['italic', 'Italic'], ['highlight', 'Highlight'],
  ['link', 'Link'], ['table', 'Table'], ['image', 'Image'],
];
export const DENSITIES = { auto: 'Automatic', comfortable: 'Comfortable', compact: 'Compact' };

// Every control Quiet Panes adds to Obsidian has a switch here, so any of them can be hidden.
export const DEFAULT_SETTINGS = {
  // Appearance
  skin: true,
  lightTheme: 'paper',
  darkTheme: 'graphite',
  density: 'auto',
  // Sidebar pane
  showHeader: true,
  showSettingsButton: true,
  showPeriods: true,
  showPinned: true,
  showFavourites: true,
  showCounts: true,
  showNewStack: true,
  // Note list pane
  showNewNote: true,
  showSearch: true,
  showPreviews: true,
  showDates: true,
  showFlags: true,
  showLocation: true,
  pinnedFirst: true,
  // On a note
  pinButton: true,
  favouriteButton: true,
  dailyNav: true,
  formatBar: true,
  formatButtons: Object.fromEntries(FORMAT_BUTTONS.map(([id]) => [id, true])),
  taskShortcut: true,
  // Behaviour
  ribbonIcon: true,
  followOpen: true,
  openOnStart: true,
  hiddenFolders: [],
  // Kept by the plugin itself
  pinnedOrder: [],
  notebookIcons: {},
  firstRunDone: false,
  showWelcome: false,
};

// Settings arrive from data.json, which the user (or a sync conflict) can edit by hand.
export function normaliseSettings(raw) {
  const given = raw && typeof raw === 'object' ? raw : {};
  // Keep unknown persisted keys (including the retired chips option) for older installs.
  const s = { ...DEFAULT_SETTINGS, ...given };
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) if (typeof v === 'boolean' && typeof s[k] !== 'boolean') s[k] = v;
  if (!LIGHT_THEMES.includes(s.lightTheme)) s.lightTheme = DEFAULT_SETTINGS.lightTheme;
  if (!DARK_THEMES.includes(s.darkTheme)) s.darkTheme = DEFAULT_SETTINGS.darkTheme;
  if (!Object.hasOwn(DENSITIES, s.density)) s.density = DEFAULT_SETTINGS.density;
  const buttons = given.formatButtons && typeof given.formatButtons === 'object' ? given.formatButtons : {};
  s.formatButtons = Object.fromEntries(FORMAT_BUTTONS.map(([id]) => [id, buttons[id] !== false]));
  s.hiddenFolders = Array.isArray(s.hiddenFolders) ? s.hiddenFolders.filter((f) => typeof f === 'string' && f.trim()) : [];
  s.pinnedOrder = Array.isArray(s.pinnedOrder) ? s.pinnedOrder.filter((p) => typeof p === 'string') : [];
  s.notebookIcons = s.notebookIcons && typeof s.notebookIcons === 'object' && !Array.isArray(s.notebookIcons)
    ? Object.fromEntries(Object.entries(s.notebookIcons).filter(([, v]) => typeof v === 'string')) : {};
  return s;
}
