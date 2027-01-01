// Rena funktioner utan skärm eller databas. Lätta att testa.
import { KETTLEBELLS, DEFAULT_SETTINGS, GROUPS, THEMES } from './data.js';

const nf = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 2, useGrouping: false });
export const num = (n) => nf.format(n);

// "62,5" och "62.5" blir 62.5. Ogiltigt blir null.
export function parseNum(text) {
  const t = String(text).trim().replace(',', '.');
  return /^\d{1,5}(\.\d{0,3})?$/.test(t) ? Number(t) : null;
}

export const time = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return isoDate(d); };
export const daysBetween = (a, b) => Math.round((fromIso(b) - fromIso(a)) / 864e5);
export const mondayOf = (s) => addDays(s, -((fromIso(s).getDay() + 6) % 7));
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const df = (o) => { const f = new Intl.DateTimeFormat('sv-SE', o); return (s) => f.format(fromIso(s)); };
export const longDate = df({ weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = df({ day: 'numeric', month: 'long' });
export const monthName = df({ month: 'long', year: 'numeric' });

// Nästa vikt när man trycker plus (dir 1) eller minus (dir -1).
export function stepKg(type, kg, dir, settings) {
  if (type === 'kettlebell') {
    const next = dir > 0 ? KETTLEBELLS.find((k) => k > kg) : KETTLEBELLS.findLast((k) => k < kg);
    return next ?? kg;
  }
  const s = settings.stepKg;
  const q = kg / s;
  const next = (dir > 0 ? Math.floor(q + 1e-9) + 1 : Math.ceil(q - 1e-9) - 1) * s;
  const min = type === 'barbell' ? Math.min(kg, settings.barKg) : 0;
  return Math.min(999, Math.max(min, Math.round(next * 1000) / 1000));
}

// Löpning: de två fält som ändrades senast gäller, det tredje räknas ut.
export function solveRun(r, field) {
  const keys = ['sec', 'km', 'kmh'];
  let known = (r.known ?? ['sec', 'kmh']).filter((k) => keys.includes(k));
  if (field && keys.includes(field)) known = [field, ...known.filter((k) => k !== field)].slice(0, 2);
  const out = { ...r, known };
  const calc = keys.find((k) => !known.includes(k));
  if (calc === 'km') out.km = Math.round(r.kmh * r.sec / 36) / 100;
  if (calc === 'kmh') out.kmh = r.sec > 0 ? Math.round(r.km * 36000 / r.sec) / 10 : 0;
  if (calc === 'sec') out.sec = r.kmh > 0 ? Math.round(r.km * 3600 / r.kmh) : 0;
  return out;
}

export const isCardio = (type) => type === 'run' || type === 'time';
export const itemHasContent = (i) => (i.sets?.length ?? 0) > 0 || !!i.cardio;
export const hasContent = (w) => w.items.some(itemHasContent);
export const byTime = (a, b) => (a.date + a.startedAt < b.date + b.startedAt ? -1 : 1);

// Senaste tillfället för en övning, före passet `before` (eller över huvud taget).
export function lastTime(workouts, exerciseId, before) {
  let best = null;
  for (const w of workouts) {
    if (before && (w.id === before.id || byTime(w, before) > 0)) continue;
    const item = w.items.findLast((i) => i.exerciseId === exerciseId && itemHasContent(i));
    if (item && (!best || byTime(best.workout, w) < 0)) best = { workout: w, item };
  }
  return best;
}

export const kgText = (kg, type) =>
  type === 'bodyweight' ? (kg ? `+${num(kg)} kg` : 'Kroppsvikt') : `${num(kg)} kg`;

// [80×5, 80×5, 82,5×5] blir "80 kg × 5, 5 · 82,5 kg × 5"
export function setsText(sets, type) {
  const g = [];
  for (const s of sets) {
    if (g.at(-1)?.kg === s.kg) g.at(-1).reps.push(s.reps);
    else g.push({ kg: s.kg, reps: [s.reps] });
  }
  return g.map((x) => `${kgText(x.kg, type)} × ${x.reps.join(', ')}`).join(' · ');
}

export function cardioText(c, type) {
  return type === 'run'
    ? `${time(c.sec)}, ${num(c.km)} km, ${num(c.kmh)} km/h, ${num(c.incline)} %`
    : time(c.sec);
}

// Kort sammanfattning: tyngsta arbetssetet, eller tiden.
export function shortText(item, type) {
  if (item.cardio) return time(item.cardio.sec);
  const work = item.sets.filter((s) => !s.warmup);
  const top = (work.length ? work : item.sets).reduce((a, b) => (b.kg > a.kg ? b : a));
  return `${kgText(top.kg, type)} × ${top.reps}`;
}

export function backupDue(workouts, settings, today) {
  const done = workouts.filter(hasContent);
  if (!done.length) return null;
  const last = settings.lastBackup;
  if (last && !done.some((w) => w.updatedAt > last)) return null;
  const from = last ? isoDate(new Date(last)) : done.map((w) => w.date).sort()[0];
  const days = daysBetween(from, today);
  return days >= settings.remindDays ? { days, never: !last } : null;
}

// Kontrollerar och städar en säkerhetskopia. Kastar ett fel med svensk text om filen inte duger.
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('Filen går inte att läsa. Välj en fil som du har exporterat från appen.'); }
  if (d?.app !== 'traningsapp' || !Array.isArray(d.workouts) || !Array.isArray(d.exercises)) throw new Error('Det här är inte en säkerhetskopia från träningsappen.');
  if (!(d.format <= 1)) throw new Error('Filen kommer från en nyare version av appen. Uppdatera appen först.');
  const bad = () => { throw new Error('Filen är skadad. Ingenting har ändrats.'); };
  const id = (v) => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : bad());
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e6 ? v : bad());
  const ts = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : bad());
  const date = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && isoDate(fromIso(v)) === v ? v : bad());
  const arr = (v) => (Array.isArray(v) ? v : bad());
  const set = (s) => ({ id: id(s.id), kg: n(s.kg), reps: n(s.reps), warmup: !!s.warmup, at: s.at ? ts(s.at) : null });
  const loose = (s) => ({ kg: n(s.kg), reps: n(s.reps), warmup: !!s.warmup });
  const cardio = (c) => ({ sec: n(c.sec), km: n(c.km ?? 0), kmh: n(c.kmh ?? 0), incline: n(c.incline ?? 0), known: Array.isArray(c.known) ? c.known.filter((k) => ['sec', 'km', 'kmh'].includes(k)).slice(0, 2) : undefined, at: c.at ? ts(c.at) : null });
  const item = (i) => {
    const o = { id: id(i.id), exerciseId: id(i.exerciseId), sets: arr(i.sets).map(set) };
    if (i.plan) o.plan = arr(i.plan).map(loose);
    if (i.cardio) o.cardio = cardio(i.cardio);
    return o;
  };
  try {
    const st = d.settings ?? {};
    const num0 = (k, lo, hi) => (typeof st[k] === 'number' && st[k] >= lo && st[k] <= hi ? st[k] : DEFAULT_SETTINGS[k]);
    return {
      exportedAt: ts(d.exportedAt),
      workouts: d.workouts.map((w) => ({ id: id(w.id), date: date(w.date), startedAt: ts(w.startedAt), endedAt: w.endedAt ? ts(w.endedAt) : null, updatedAt: ts(w.updatedAt), items: arr(w.items).map(item) })),
      exercises: d.exercises.map((e) => ({ id: id(e.id), name: String(e.name).slice(0, 60), type: GROUPS.some(([t]) => t === e.type) ? e.type : bad(), custom: true, archived: !!e.archived })),
      settings: { barKg: num0('barKg', 0, 50), stepKg: num0('stepKg', 0.25, 20), remindDays: num0('remindDays', 1, 365), theme: THEMES.some(([t]) => t === st.theme) ? st.theme : DEFAULT_SETTINGS.theme },
    };
  } catch { return bad(); }
}
