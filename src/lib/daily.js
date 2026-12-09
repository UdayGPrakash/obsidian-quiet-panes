// Daily notes, following Obsidian's core Daily Notes plugin: the same folder, the same
// Moment-style date format, so a daily note made in either app is the same file. The
// Periodic Notes plugin adds weekly, monthly, quarterly and yearly notes the same way.
export const DEFAULT_DAILY = { folder: '', format: 'YYYY-MM-DD', template: '' };
// Periodic Notes' own names for each period, its default formats, and our labels.
export const PERIODS = {
  day: { key: 'daily', format: 'YYYY-MM-DD', label: 'Today', noun: 'daily' },
  week: { key: 'weekly', format: 'gggg-[W]ww', label: 'This Week', noun: 'weekly' },
  month: { key: 'monthly', format: 'YYYY-MM', label: 'This Month', noun: 'monthly' },
  quarter: { key: 'quarterly', format: 'YYYY-[Q]Q', label: 'This Quarter', noun: 'quarterly' },
  year: { key: 'yearly', format: 'YYYY', label: 'This Year', noun: 'yearly' },
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TOKEN = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|Mo|M|DDDD|DDD|DD|Do|D|dddd|ddd|dd|d|Q|GGGG|gggg|WW|ww|W|w|HH|H|hh|h|mm|m|ss|s|A|a/g;
const pad = (n, w = 2) => String(n).padStart(w, '0');
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
const dayOfYear = (d) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(d.getFullYear(), 0, 1)) / 86_400_000) + 1;
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const year = t.getUTCFullYear();
  return { year, week: Math.ceil(((t - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7) };
}

// Moment's week of the year in its default English locale, which is what Obsidian uses for
// gggg and ww: weeks start on Sunday and week 1 is the one that holds 1 January.
function localeWeek(d) {
  const offset = (year) => -new Date(year, 0, 1).getDay();
  const year = d.getFullYear();
  const week = Math.floor((dayOfYear(d) - offset(year) - 1) / 7) + 1;
  const weeksIn = (y) => (dayOfYear(new Date(y, 11, 31)) - offset(y) + offset(y + 1)) / 7;
  if (week < 1) return { year: year - 1, week: week + weeksIn(year - 1) };
  return week > weeksIn(year) ? { year: year + 1, week: week - weeksIn(year) } : { year, week };
}

// The first day of the period a date falls in, as Periodic Notes names its notes after it.
export function startOfPeriod(period, date) {
  const y = date.getFullYear();
  const m = date.getMonth();
  if (period === 'week') return new Date(y, m, date.getDate() - date.getDay());
  if (period === 'month') return new Date(y, m, 1);
  if (period === 'quarter') return new Date(y, m - (m % 3), 1);
  if (period === 'year') return new Date(y, 0, 1);
  return new Date(y, m, date.getDate());
}

const FORMATTERS = {
  YYYY: (d) => pad(d.getFullYear(), 4), YY: (d) => pad(d.getFullYear() % 100),
  MMMM: (d) => MONTHS[d.getMonth()], MMM: (d) => MONTHS[d.getMonth()].slice(0, 3), MM: (d) => pad(d.getMonth() + 1), Mo: (d) => ordinal(d.getMonth() + 1), M: (d) => String(d.getMonth() + 1),
  DDDD: (d) => pad(dayOfYear(d), 3), DDD: (d) => String(dayOfYear(d)), DD: (d) => pad(d.getDate()), Do: (d) => ordinal(d.getDate()), D: (d) => String(d.getDate()),
  dddd: (d) => DAYS[d.getDay()], ddd: (d) => DAYS[d.getDay()].slice(0, 3), dd: (d) => DAYS[d.getDay()].slice(0, 2), d: (d) => String(d.getDay()),
  Q: (d) => String(Math.floor(d.getMonth() / 3) + 1),
  GGGG: (d) => String(isoWeek(d).year), gggg: (d) => String(localeWeek(d).year),
  WW: (d) => pad(isoWeek(d).week), ww: (d) => pad(localeWeek(d).week), W: (d) => String(isoWeek(d).week), w: (d) => String(localeWeek(d).week),
  HH: (d) => pad(d.getHours()), H: (d) => String(d.getHours()), hh: (d) => pad(d.getHours() % 12 || 12), h: (d) => String(d.getHours() % 12 || 12),
  mm: (d) => pad(d.getMinutes()), m: (d) => String(d.getMinutes()), ss: (d) => pad(d.getSeconds()), s: (d) => String(d.getSeconds()),
  A: (d) => (d.getHours() < 12 ? 'AM' : 'PM'), a: (d) => (d.getHours() < 12 ? 'am' : 'pm'),
};

export function formatDate(format, date) {
  return format.replace(TOKEN, (token, literal) => (literal !== undefined ? literal : FORMATTERS[token](date)));
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const names = (list, n) => `(${list.map((x) => (n ? x.slice(0, n) : x)).join('|')})`;
const PARSERS = {
  YYYY: ['(\\d{4})', (v, o) => (o.y = +v)], YY: ['(\\d{2})', (v, o) => (o.y = 2000 + +v)],
  MMMM: [names(MONTHS), (v, o) => (o.m = MONTHS.indexOf(v))], MMM: [names(MONTHS, 3), (v, o) => (o.m = MONTHS.findIndex((x) => x.startsWith(v)))],
  MM: ['(\\d{2})', (v, o) => (o.m = v - 1)], M: ['(\\d{1,2})', (v, o) => (o.m = v - 1)],
  DD: ['(\\d{2})', (v, o) => (o.d = +v)], D: ['(\\d{1,2})', (v, o) => (o.d = +v)], Do: ['(\\d{1,2})(?:st|nd|rd|th)', (v, o) => (o.d = +v)],
};

// The local date a formatted string stands for, or null when it does not fit the format
// exactly or the format does not pin down a single day.
export function parseDate(format, text) {
  const setters = [];
  let source = '';
  let last = 0;
  for (const m of format.matchAll(TOKEN)) {
    source += escapeRe(format.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1] !== undefined) source += escapeRe(m[1]);
    else if (PARSERS[m[0]]) {
      source += PARSERS[m[0]][0];
      setters.push(PARSERS[m[0]][1]);
    } else source += '[^/]+?';
  }
  source += escapeRe(format.slice(last));
  const match = new RegExp(`^${source}$`).exec(text);
  if (!match) return null;
  const o = {};
  setters.forEach((set, i) => set(match[i + 1], o));
  if (o.y === undefined || o.m === undefined || o.d === undefined) return null;
  const date = new Date(o.y, o.m, o.d);
  return formatDate(format, date) === text ? date : null;
}

export function dailyConfig(raw, period = 'day') {
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  return {
    folder: str(raw?.folder).replace(/^\/+|\/+$/g, ''),
    format: str(raw?.format) || PERIODS[period].format,
    template: str(raw?.template).replace(/^\/+/, ''),
  };
}

// Where each kind of periodic note goes, from Obsidian's settings files (parsed, or null when
// missing). Today is always there: Periodic Notes' daily settings win when it is switched on
// for daily notes, otherwise the core Daily Notes settings apply. The other periods exist
// only while Periodic Notes is installed, enabled, and has them switched on.
export function periodicConfig({ daily, periodic, plugins }) {
  const on = Array.isArray(plugins) && plugins.includes('periodic-notes') && periodic && typeof periodic === 'object' ? periodic : {};
  const out = { day: dailyConfig(on.daily?.enabled ? on.daily : daily) };
  for (const [period, { key }] of Object.entries(PERIODS)) if (period !== 'day' && on[key]?.enabled) out[period] = dailyConfig(on[key], period);
  return out;
}

// Vault-relative path of the daily note for a date. A format with slashes makes subfolders.
export function dailyPath(config, date) {
  const name = `${formatDate(config.format, date)}.md`;
  return config.folder ? `${config.folder}/${name}` : name;
}

export function dateOfDaily(config, path) {
  const prefix = config.folder ? `${config.folder}/` : '';
  if (!path.startsWith(prefix) || !/\.md$/i.test(path)) return null;
  return parseDate(config.format, path.slice(prefix.length, -3));
}

// Obsidian's template variables: {{date}}, {{time}}, {{title}}, with an optional :FORMAT.
export function fillTemplate(text, { date, now = new Date(), title }) {
  return text.replace(/\{\{\s*(date|time|title)\s*(?::([^}]*))?\}\}/gi, (_, key, format) => {
    key = key.toLowerCase();
    if (key === 'title') return title;
    return key === 'date' ? formatDate(format?.trim() || 'YYYY-MM-DD', date) : formatDate(format?.trim() || 'HH:mm', now);
  });
}

export const dateKey = (d) => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
