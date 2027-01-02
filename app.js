// Skärmarna och allt man kan trycka på. Varje ändring sparas direkt i databasen.
import { BUILTIN, GROUPS, KETTLEBELLS, DEFAULT_SETTINGS, THEMES } from './data.js';
import * as db from './db.js';
import * as L from './logic.js';

const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const S = { workouts: [], exercises: [], settings: { ...DEFAULT_SETTINGS } }; // allt i minnet, kopia av databasen
let editSet = null;   // { itemId, setId, kg, reps, warmup } när ett sparat set ändras
let updateReady = null; // ny version som väntar
let appVersion = '';
let shownToday = L.isoDate();

// ---------- Hjälp ----------
const h = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const go = (hash) => { location.hash = hash; };
const allExercises = () => [...BUILTIN, ...S.exercises];
const exercise = (id) => allExercises().find((e) => e.id === id) ?? { id, name: 'Okänd övning', type: 'barbell' };
const workout = (id) => S.workouts.find((w) => w.id === id);
const active = () => S.workouts.find((w) => !w.endedAt);

const ICONS = {
  home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  bar: '<path d="M2 12h20M6 7v10M18 7v10M9 9v6M15 9v6"/>',
  more: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', check: '<path d="M5 13l4 4L19 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
};
const icon = (n) => `<svg class="i" aria-hidden="true" viewBox="0 0 24 24">${ICONS[n]}</svg>`;

let toastTimer;
function toast(text) {
  $('#toast').textContent = text;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2500);
}

// Frågeruta. Svarar med knappens värde, eller null om den stängs.
function ask(title, text, buttons, extra = '') {
  const d = $('#dialog');
  d.innerHTML = `<form method="dialog"><h2>${h(title)}</h2>${text ? `<p class="muted">${h(text)}</p>` : ''}${extra}
    <div class="stack">${buttons.map(([v, t, c = '']) => `<button class="btn ${c}" value="${v}">${h(t)}</button>`).join('')}
    <button class="btn plain" value="">Avbryt</button></div></form>`;
  d.returnValue = '';
  d.showModal();
  return new Promise((r) => { d.onclose = () => r(d.returnValue || null); });
}

// ---------- Spara ----------
async function persist(promise) {
  try { await promise; return true; } catch (e) {
    console.error(e);
    toast('Kunde inte spara. Stäng appen, öppna den igen och kontrollera passet.');
    return false;
  }
}
function saveWorkout(w, changed = true) {
  if (changed) w.updatedAt = now();
  return persist(db.put('workouts', w));
}
function deleteWorkout(w) {
  S.workouts = S.workouts.filter((x) => x !== w);
  return persist(db.remove('workouts', w.id));
}
function saveSetting(key, value) {
  S.settings[key] = value;
  return persist(db.put('settings', { key, value }));
}

// ---------- Pass ----------
function startWorkout() {
  let w = active();
  if (!w) {
    w = { id: uid(), date: L.isoDate(), startedAt: now(), endedAt: null, updatedAt: now(), items: [] };
    S.workouts.push(w);
    saveWorkout(w);
    navigator.storage?.persist?.().catch(() => {});
  }
  return w;
}

function addPastWorkout(date) {
  const t = L.fromIso(date).toISOString();
  const w = { id: uid(), date, startedAt: t, endedAt: t, updatedAt: now(), items: [] };
  S.workouts.push(w);
  saveWorkout(w);
  return w;
}

function addExercise(w, exerciseId) {
  const ex = exercise(exerciseId);
  // Samma styrkeövning samlas på ett ställe. Två löpningar i samma pass blir två rader.
  let item = w.items.find((i) => i.exerciseId === exerciseId && !(L.isCardio(ex.type) && i.cardio));
  if (!item) {
    item = { id: uid(), exerciseId, sets: [] };
    w.items.push(item);
    const last = L.lastTime(S.workouts, exerciseId, w)?.item;
    if (L.isCardio(ex.type)) {
      item.draft = last ? { ...last.cardio } : ex.type === 'run' ? { sec: 1200, km: 3, kmh: 9, incline: 0 } : { sec: 600, km: 0, kmh: 0, incline: 0 };
      delete item.draft.at;
    } else {
      const first = last?.sets.find((s) => !s.warmup) ?? last?.sets[0];
      const kg = { barbell: S.settings.barKg, kettlebell: 12, bodyweight: 0 }[ex.type];
      item.draft = { kg: first?.kg ?? kg, reps: first?.reps ?? 5, warmup: false };
    }
    saveWorkout(w);
  }
  return item;
}

const loose = ({ kg, reps, warmup }) => ({ kg, reps, warmup });

function copyLast(w, item) {
  const ex = exercise(item.exerciseId);
  const last = L.lastTime(S.workouts, item.exerciseId, w)?.item;
  if (!last) return;
  if (last.cardio) {
    item.draft = { ...last.cardio };
    delete item.draft.at;
    toast(`Ifyllt som förra gången. Tryck på Spara ${ex.type === 'run' ? 'löpning' : 'tid'}.`);
  } else if (w.endedAt) {
    item.sets.push(...last.sets.map((s) => ({ id: uid(), ...loose(s), at: null })));
  } else {
    item.plan = last.sets.map(loose);
    item.draft = { ...item.plan[0] };
  }
  saveWorkout(w);
  render();
}

let lastSave = 0;
function saveSet(w, item) {
  if (Date.now() - lastSave < 450) return; // skydd mot dubbeltryck
  const f = formValues(item);
  if (!(f.reps > 0)) return toast('Ange minst 1 rep.');
  lastSave = Date.now();
  if (editSet) {
    Object.assign(item.sets.find((s) => s.id === editSet.setId) ?? {}, loose(f));
    editSet = null;
  } else {
    item.sets.push({ id: uid(), ...loose(f), at: w.endedAt ? null : now() });
    item.plan?.shift();
    item.draft = item.plan?.length ? { ...item.plan[0] } : loose(f);
  }
  if (!item.plan?.length) delete item.plan;
  saveWorkout(w);
  render();
}

function saveCardio(w, item) {
  const d = item.draft ?? item.cardio;
  if (!(d.sec > 0)) return toast('Ange en tid.');
  item.cardio = { ...d, at: item.cardio?.at ?? (w.endedAt ? null : now()) };
  delete item.draft;
  saveWorkout(w);
  go(`/pass/${w.id}`);
}

async function finish(w) {
  const left = w.items.reduce((n, i) => n + (i.plan?.length ?? 0), 0);
  const undone = w.items.filter((i) => i.draft && !i.cardio && L.isCardio(exercise(i.exerciseId).type));
  if (left) {
    const a = await ask('Alla set är inte klara', left === 1 ? '1 kopierat set är inte markerat som gjort.' : `${left} kopierade set är inte markerade som gjorda.`, [['all', left === 1 ? 'Jag gjorde det, ta med' : 'Jag gjorde dem, ta med'], ['skip', left === 1 ? 'Avsluta utan det' : 'Avsluta utan dem', 'soft']]);
    if (!a) return;
    if (a === 'all') for (const i of w.items) for (const p of i.plan ?? []) i.sets.push({ id: uid(), ...p, at: null });
  }
  if (undone.length) {
    const names = undone.map((i) => exercise(i.exerciseId).name).join(' och ');
    const a = await ask('Något är inte sparat', `${names} är öppnad men inte sparad.`, [['back', 'Gå tillbaka till passet'], ['skip', `Avsluta utan ${names.toLowerCase()}`, 'soft']]);
    if (a !== 'skip') return;
  }
  const wasActive = !w.endedAt;
  w.items = w.items.filter(L.itemHasContent);
  if (!w.items.length) {
    await deleteWorkout(w);
    toast('Passet var tomt och sparades inte.');
  } else {
    for (const i of w.items) { delete i.plan; delete i.draft; }
    w.endedAt ??= now();
    delete w.open;
    if (await saveWorkout(w, wasActive || left > 0) && wasActive) toast('Passet är sparat. Bra jobbat!');
  }
  go(wasActive ? '/' : `/kalender/${w.date}`);
}

// ---------- Säkerhetskopia ----------
function backupFile() {
  const { barKg, stepKg, remindDays, theme } = S.settings;
  const clean = S.workouts.filter(L.hasContent).map(({ id, date, startedAt, endedAt, updatedAt, items }) => ({
    id, date, startedAt, endedAt, updatedAt,
    items: items.filter(L.itemHasContent).map(({ id, exerciseId, sets, plan, cardio }) => ({ id, exerciseId, sets, plan, cardio })),
  }));
  const data = { app: 'traningsapp', format: 1, exportedAt: now(), settings: { barKg, stepKg, remindDays, theme }, exercises: S.exercises, workouts: clean };
  return new File([JSON.stringify(data, null, 1)], `traning-${L.isoDate()}.json`, { type: 'application/json' });
}

async function exportData() {
  const file = backupFile();
  const stamp = now();
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) {
      if (e.name !== 'AbortError') toast('Det gick inte att dela filen. Försök igen.');
      return;
    }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  await saveSetting('lastBackup', stamp);
  toast('Säkerhetskopian är skapad.');
  render();
}

async function importData(file) {
  let b;
  try { b = L.readBackup(await file.text()); } catch (e) { return toast(e.message); }
  const dates = b.workouts.map((w) => w.date).sort();
  const info = `Filen har ${b.workouts.length} pass${dates.length ? `, ${L.shortDate(dates[0])} ${dates[0].slice(0, 4)} till ${L.shortDate(dates.at(-1))} ${dates.at(-1).slice(0, 4)}` : ''}, och ${b.exercises.length} egna övningar. Appen har ${S.workouts.filter(L.hasContent).length} pass nu.`;
  const how = await ask('Importera säkerhetskopia', info, [['merge', 'Lägg till det som saknas'], ['replace', 'Ersätt allt i appen', 'danger']]);
  if (!how) return;
  if (how === 'replace' && S.workouts.some(L.hasContent)
    && await ask('Ersätta allt?', 'Alla pass som finns i appen nu tas bort och ersätts med filens. Det går inte att ångra.', [['yes', 'Ja, ersätt allt', 'danger']]) !== 'yes') return;
  const replace = how === 'replace';
  const have = new Set((replace ? [] : [...S.workouts, ...S.exercises]).map((x) => x.id));
  const data = { workouts: b.workouts.filter((w) => !have.has(w.id)), exercises: b.exercises.filter((e) => !have.has(e.id)), settings: [] };
  let open = replace ? null : active();
  for (const w of data.workouts.filter((x) => !x.endedAt)) { if (open) w.endedAt = w.startedAt; else open = w; } // bara ett pågående pass
  if (replace) data.settings = Object.entries({ ...b.settings, lastBackup: b.exportedAt }).map(([key, value]) => ({ key, value }));
  if (!await persist(db.importAll(data, replace))) return;
  await load();
  toast(`${data.workouts.length} pass importerade.`);
  render();
}

// ---------- Formulär ----------
const formValues = (item) => editSet ?? item.draft;

const stepper = (field, label, unit, inputs) => `<div class="step" data-field="${field}">
  <button class="pm" data-act="step" data-dir="-1" aria-label="Minska ${label.toLowerCase()}">${icon('minus')}</button>
  <div class="val"><span class="muted" id="l-${field}">${label}</span><div class="num">${inputs}<small>${unit}</small></div></div>
  <button class="pm" data-act="step" data-dir="1" aria-label="Öka ${label.toLowerCase()}">${icon('plus')}</button></div>`;
const input = (name, label, mode = 'decimal') => `<input id="f-${name}" data-in="${name}" aria-label="${label}" inputmode="${mode}" autocomplete="off" maxlength="6">`;

// Fyller i värdena utan att rita om, så att tangentbordet och trycket inte avbryts.
function paint(skip) {
  const c = current();
  if (!c.item) return;
  const f = L.isCardio(c.ex.type) ? c.item.draft ?? c.item.cardio : formValues(c.item);
  const set = (n, v) => {
    const el = $(`#f-${n}`);
    if (!el || n === skip) return;
    el.value = v;
    el.size = Math.max(1, v.length);
    el.classList.remove('bad');
  };
  if (L.isCardio(c.ex.type)) {
    set('min', String(Math.floor(f.sec / 60)));
    set('sek', String(f.sec % 60).padStart(2, '0'));
    if (c.ex.type === 'run') {
      for (const k of ['km', 'kmh', 'incline']) set(k, L.num(f[k]));
      const known = L.solveRun(f).known;
      for (const [k, t] of [['sec', 'Tid'], ['km', 'Distans'], ['kmh', 'Hastighet']]) $(`#l-${k}`).textContent = known.includes(k) ? t : `${t}, räknas ut`;
    }
  } else {
    set('kg', L.num(f.kg));
    set('reps', String(f.reps));
    $('#warmup').checked = f.warmup;
  }
}

function change(field, value, skip) {
  const { w, item, ex } = current();
  if (L.isCardio(ex.type)) {
    item.draft = L.solveRun({ ...(item.draft ?? item.cardio), [field]: value }, ex.type === 'run' ? field : null);
  } else {
    formValues(item)[field] = value;
  }
  if (!editSet) saveWorkout(w, false);
  paint(skip);
}

function step(field, dir) {
  const { item, ex } = current();
  const f = L.isCardio(ex.type) ? item.draft ?? item.cardio : formValues(item);
  const round = (v) => Math.round(v * 100) / 100;
  const next = {
    kg: () => L.stepKg(ex.type, f.kg, dir, S.settings),
    reps: () => Math.min(999, Math.max(1, f.reps + dir)),
    sec: () => Math.min(35999, Math.max(0, f.sec + dir * (ex.type === 'run' ? 60 : 30))),
    km: () => Math.max(0, round(f.km + dir * 0.1)),
    kmh: () => Math.max(0, round(f.kmh + dir * 0.1)),
    incline: () => Math.max(0, round(f.incline + dir * 0.5)),
  }[field]();
  if (next !== f[field]) change(field, next);
}

function typed(el) {
  const k = el.dataset.in;
  el.size = Math.max(1, el.value.length);
  const v = L.parseNum(el.value);
  const whole = ['min', 'sek', 'reps'].includes(k);
  const max = { min: 599, sek: 59, reps: 999, kg: 999, km: 500, kmh: 50, incline: 40 }[k];
  const ok = v !== null && v <= max && (!whole || Number.isInteger(v));
  el.classList.toggle('bad', !ok);
  if (!ok) return;
  if (k === 'min' || k === 'sek') {
    const { item } = current();
    const sec = (item.draft ?? item.cardio).sec;
    change('sec', k === 'min' ? v * 60 + (sec % 60) : Math.floor(sec / 60) * 60 + v, k);
  } else change(k, v, k);
}

// ---------- Skärmar ----------
const route = () => location.hash.replace(/^#?\/?/, '').split('/').filter(Boolean);
function current() {
  const [a, wid, b, iid] = route();
  if (a !== 'pass' || b !== 'ovning') return {};
  const w = workout(wid);
  const item = w?.items.find((i) => i.id === iid);
  return item ? { w, item, ex: exercise(item.exerciseId) } : {};
}

const head = (title, { sub = '', back = '', right = '' } = {}) => `<header>${back ? `<a class="sq" href="#${back}" aria-label="Tillbaka">${icon('back')}</a>` : ''}
  <div class="grow"><h1 class="${back ? 'small' : ''}">${h(title)}</h1>${sub ? `<p class="muted">${h(sub)}</p>` : ''}</div>${right}</header>`;
const tabs = (on) => `<nav>${[['', 'Hem', 'home'], ['kalender', 'Kalender', 'cal'], ['ovningar', 'Övningar', 'bar'], ['mer', 'Mer', 'more']]
  .map(([p, t, i]) => `<a href="#/${p}" ${p === on ? 'aria-current="page"' : ''}>${icon(i)}<span>${t}</span></a>`).join('')}</nav>`;
const page = (body, foot = '', nav = null) => `<main>${body}</main>${foot ? `<footer>${foot}</footer>` : ''}${nav === null ? '' : tabs(nav)}`;
const row = (l, r, sub = '') => `<div class="row"><div class="grow"><b>${h(l)}</b>${sub ? `<span class="muted">${h(sub)}</span>` : ''}</div><span class="n">${h(r)}</span></div>`;

function home() {
  const today = L.isoDate();
  const mon = L.mondayOf(today);
  const trained = new Set(S.workouts.filter(L.hasContent).map((w) => w.date));
  const week = S.workouts.filter((w) => w.endedAt && w.date >= mon && w.date <= today).length;
  const act = active();
  const last = S.workouts.filter((w) => w.endedAt && L.hasContent(w)).sort(L.byTime).at(-1);
  const due = L.backupDue(S.workouts, S.settings, today);
  const days = Array.from({ length: 7 }, (_, i) => L.addDays(mon, i));
  return page(`${head(L.cap(L.longDate(today)), { sub: week ? `${week} pass hittills den här veckan` : 'Inga pass den här veckan än' })}
    <div class="week">${days.map((d, i) => dayCell(d, trained, today, null, ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'][i])).join('')}</div>
    ${updateReady ? `<section class="note"><div class="grow"><b>Ny version finns</b><span class="muted">Dina pass finns kvar</span></div><button class="btn soft mid" data-act="update">Uppdatera</button></section>` : ''}
    ${due ? `<section class="note"><div class="grow"><b>Dags att säkerhetskopiera</b><span class="muted">${due.never ? 'Du har ingen kopia än' : `Senast för ${due.days} dagar sedan`}</span></div><button class="btn soft mid" data-act="export">Spara</button></section>` : ''}
    ${last ? `<a class="card" href="#/kalender/${last.date}"><h2>Förra passet, ${h(L.daysBetween(last.date, today) < 7 ? L.longDate(last.date).split(' ')[0] : L.shortDate(last.date))}</h2>
      ${last.items.slice(0, 5).map((i) => { const ex = exercise(i.exerciseId); const n = i.sets.filter((s) => !s.warmup).length; return row(ex.name, L.shortText(i, ex.type), i.cardio ? '' : `${n} set`); }).join('')}
      ${last.items.length > 5 ? `<p class="muted">och ${last.items.length - 5} till</p>` : ''}</a>`
      : act ? '' : '<section class="card"><h2>Välkommen!</h2><p class="muted">Tryck på Starta pass och välj din första övning. Allt du loggar sparas direkt i telefonen.</p></section>'}`,
  act ? `<a class="btn big" href="#/pass/${act.id}">Fortsätt passet${act.date === today ? '' : ` från ${h(L.shortDate(act.date))}`}</a>`
    : `<button class="btn big" data-act="start">${icon('plus')}Starta pass</button>`, '');
}

function dayCell(d, trained, today, sel, label) {
  const c = [trained.has(d) ? 'on' : '', d === today ? 'today' : '', d === sel ? 'sel' : ''].join(' ');
  return `<a class="day ${c}" href="#/kalender/${d}" aria-label="${h(L.shortDate(d))}${trained.has(d) ? ', tränat' : ''}">${label ? `<span class="muted">${label}</span>` : ''}<span class="dot">${Number(d.slice(8))}</span></a>`;
}

const itemLines = (i) => {
  const ex = exercise(i.exerciseId);
  if (i.cardio) return `<p class="n">${h(L.cardioText(i.cardio, ex.type))}</p>`;
  const warm = i.sets.filter((s) => s.warmup);
  const work = i.sets.filter((s) => !s.warmup);
  return `${warm.length ? `<p class="n warm">Uppv. ${h(L.setsText(warm, ex.type))}</p>` : ''}${work.length ? `<p class="n">${h(L.setsText(work, ex.type))}</p>` : ''}`;
};

function workoutPage(w) {
  const on = !w.endedAt;
  const clock = new Date(w.startedAt).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
  return page(`${head(on && w.date === L.isoDate() ? 'Dagens pass' : L.cap(L.longDate(w.date)), { sub: on ? `Startat ${clock}, sparas hela tiden` : 'Ändringar sparas direkt', back: on ? '/' : `/kalender/${w.date}` })}
    ${w.items.map((i) => `<a class="card" href="#/pass/${w.id}/ovning/${i.id}"><div class="line"><h2 class="grow">${h(exercise(i.exerciseId).name)}</h2>${icon('next')}</div>
      ${L.itemHasContent(i) ? itemLines(i) : '<p class="muted">Inget sparat än</p>'}${i.plan ? `<p class="muted">${i.plan.length} set kvar från förra gången</p>` : ''}</a>`).join('')}
    <a class="btn soft" href="#/pass/${w.id}/valj">${icon('plus')}${w.items.length ? 'Lägg till övning' : 'Välj övning'}</a>
    <label class="row"><span class="grow">Datum</span><input type="date" id="w-date" value="${w.date}" max="${L.isoDate()}"></label>
    <button class="btn plain danger" data-act="delete-workout">Ta bort passet</button>`,
  `<button class="btn big ${on ? 'go' : ''}" data-act="finish">${on ? 'Avsluta pass' : 'Klar'}</button>`);
}

function exerciseList(q, w) {
  const s = q.trim().toLowerCase();
  const groups = [...GROUPS.slice(0, 3), [null, 'Kondition']];
  const html = groups.map(([type, title]) => {
    const list = allExercises().filter((e) => !e.archived && (type ? e.type === type : L.isCardio(e.type)) && e.name.toLowerCase().includes(s));
    return list.length ? `<section><h3>${title}</h3>${list.map((e) => {
      const last = L.lastTime(S.workouts, e.id, w);
      const inner = `<b class="grow">${h(e.name)}</b><span class="n muted">${last ? h(L.shortText(last.item, e.type)) : ''}</span>${icon('next')}`;
      return w ? `<button class="row" data-act="pick" data-id="${e.id}">${inner}</button>` : `<a class="row" href="#/ovningar/${e.id}">${inner}</a>`;
    }).join('')}</section>` : '';
  }).join('');
  return html || '<p class="muted">Ingen övning matchar. Du kan lägga till en egen.</p>';
}
const exercisesPage = (w) => page(`${head(w ? 'Välj övning' : 'Övningar', { back: w ? `/pass/${w.id}` : '' })}
  <input id="search" type="search" class="field" placeholder="Sök övning" aria-label="Sök övning" autocomplete="off"><div id="list">${exerciseList('', w)}</div>`,
`<button class="btn soft" data-act="new-exercise">${icon('plus')}Ny egen övning</button>`, w ? null : 'ovningar');

function exercisePage(ex) {
  const hist = S.workouts.flatMap((w) => w.items.filter((i) => i.exerciseId === ex.id && L.itemHasContent(i)).map((i) => ({ w, i }))).sort((a, b) => L.byTime(b.w, a.w)).slice(0, 30);
  return page(`${head(ex.name, { sub: GROUPS.find(([t]) => t === ex.type)[1], back: '/ovningar' })}
    ${hist.length ? hist.map(({ w, i }) => `<a class="card" href="#/pass/${w.id}/ovning/${i.id}"><h2>${h(L.cap(L.longDate(w.date)))}</h2>${itemLines(i)}</a>`).join('') : '<p class="muted">Du har inte loggat den här övningen än.</p>'}
    ${ex.custom ? `<div class="two"><button class="btn soft" data-act="rename-exercise" data-id="${ex.id}">Byt namn</button><button class="btn soft danger" data-act="delete-exercise" data-id="${ex.id}">Ta bort</button></div>` : ''}`,
  `<button class="btn big" data-act="log-exercise" data-id="${ex.id}">${icon('plus')}${active() ? 'Logga i passet' : 'Starta pass med övningen'}</button>`);
}

function lastCard(w, item, ex) {
  const last = L.lastTime(S.workouts, item.exerciseId, w);
  if (!last) return '<section class="card"><p class="muted">Första gången du loggar den här övningen.</p></section>';
  const canCopy = !item.plan && !editSet && !(w.endedAt && item.sets.length);
  return `<section class="card line"><div class="grow"><p class="muted">Förra gången, ${h(L.shortDate(last.workout.date))}</p>${itemLines(last.item)}</div>
    ${canCopy ? `<button class="btn soft mid blue" data-act="copy">${icon('copy')}Kopiera</button>` : ''}</section>`;
}

function logPage(w, item, ex) {
  const back = `/pass/${w.id}`;
  const del = '<button class="btn plain danger" data-act="delete-item">Ta bort övningen från passet</button>';
  if (L.isCardio(ex.type)) {
    const run = ex.type === 'run';
    return page(`${head(ex.name, { back })}${lastCard(w, item, ex)}<div class="steps">
      ${stepper('sec', 'Tid', 'min', `${input('min', 'Minuter', 'numeric')}<i>:</i>${input('sek', 'Sekunder', 'numeric')}`)}
      ${run ? stepper('km', 'Distans', 'km', input('km', 'Distans')) + stepper('kmh', 'Hastighet', 'km/h', input('kmh', 'Hastighet')) + stepper('incline', 'Lutning', '%', input('incline', 'Lutning')) : ''}</div>
      ${run ? '<p class="muted">Fyll i två av tid, distans och hastighet. Den tredje räknas ut.</p>' : ''}${del}`,
    `<button class="btn big" data-act="save-cardio">${icon('check')}${run ? 'Spara löpning' : 'Spara tid'}</button>`);
  }
  let n = 0;
  const rowText = (s) => `${h(L.kgText(s.kg, ex.type))} × ${s.reps}`;
  const label = (s) => (s.warmup ? '<span class="lbl warm">Uppvärmning</span>' : `<span class="lbl">Set ${++n}</span>`);
  const sets = item.sets.map((s) => `<button class="row set ${editSet?.setId === s.id ? 'sel' : ''}" data-act="edit-set" data-id="${s.id}">${label(s)}<span class="n grow">${rowText(s)}</span>${icon('check')}</button>`).join('');
  const plan = (item.plan ?? []).map((s) => `<div class="row set todo">${label(s)}<span class="n grow">${rowText(s)}</span><span class="muted">kvar</span></div>`).join('');
  const nr = item.sets.filter((s) => !s.warmup).length + 1;
  const f = formValues(item);
  return page(`${head(ex.name, { back })}${lastCard(w, item, ex)}
    <div id="sets">${sets}${plan}</div>
    ${item.plan ? '<button class="btn plain" data-act="clear-plan">Ta bort det som är kvar</button>' : ''}${item.sets.length ? '<p class="muted center">Tryck på ett set för att ändra det.</p>' : ''}${del}`,
  `${stepper('kg', ex.type === 'bodyweight' ? 'Extra vikt' : 'Vikt', 'kg', input('kg', 'Vikt'))}${stepper('reps', 'Reps', '', input('reps', 'Reps', 'numeric'))}
    <label class="toggle"><span class="grow">Uppvärmningsset</span><input type="checkbox" id="warmup" role="switch"></label>
    ${editSet ? '<div class="two"><button class="btn soft danger" data-act="delete-set">Ta bort set</button><button class="btn" data-act="save-set">Uppdatera</button></div><button class="btn plain" data-act="cancel-edit">Avbryt ändring</button>'
      : `<button class="btn big" data-act="save-set">${icon('check')}<span id="save-label">${f.warmup ? 'Spara uppvärmning' : `Spara set ${nr}`}</span></button>`}`);
}

function calendarPage(sel) {
  const today = L.isoDate();
  const first = `${sel.slice(0, 8)}01`;
  const trained = new Set(S.workouts.filter(L.hasContent).map((w) => w.date));
  const start = L.mondayOf(first);
  const lead = L.daysBetween(start, first);
  const len = new Date(Number(sel.slice(0, 4)), Number(sel.slice(5, 7)), 0).getDate();
  const days = Array.from({ length: len }, (_, i) => L.addDays(first, i));
  const count = days.filter((d) => trained.has(d)).length;
  const prev = `${L.addDays(first, -1).slice(0, 8)}01`;
  const next = L.addDays(first, len);
  const list = S.workouts.filter((w) => w.date === sel && (L.hasContent(w) || !w.endedAt)).sort(L.byTime);
  return page(`${head(L.cap(L.monthName(sel)), { sub: `${count} ${count === 1 ? 'träningsdag' : 'träningsdagar'}`, right: `<a class="sq" href="#/kalender/${prev}" aria-label="Föregående månad">${icon('back')}</a><a class="sq" href="#/kalender/${next}" aria-label="Nästa månad">${icon('next')}</a>` })}
    <div class="month">${['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'].map((d) => `<span class="muted">${d}</span>`).join('')}${'<span></span>'.repeat(lead)}${days.map((d) => dayCell(d, trained, today, sel)).join('')}</div>
    <h2 class="daytitle">${h(L.cap(L.longDate(sel)))}</h2>
    ${list.map((w) => `<section class="card" data-wid="${w.id}">${w.items.filter(L.itemHasContent).map((i) => `<div class="ex"><b>${h(exercise(i.exerciseId).name)}</b>${itemLines(i)}</div>`).join('') || '<p class="muted">Inget sparat än</p>'}
      <div class="two"><a class="btn soft" href="#/pass/${w.id}">${w.endedAt ? 'Ändra' : 'Fortsätt'}</a><button class="btn soft danger" data-act="delete-workout" data-id="${w.id}">Ta bort</button></div></section>`).join('') || `<p class="muted">${sel > today ? 'Dagen har inte varit än.' : 'Inget pass den här dagen.'}</p>`}
    ${sel <= today ? `<button class="btn plain" data-act="add-past" data-date="${sel}">${icon('plus')}Lägg till pass i efterhand</button>` : ''}`, '', 'kalender');
}

function morePage() {
  const last = S.settings.lastBackup;
  const choice = (key, label, sub, opts, unit) => `<label class="row"><div class="grow"><b>${label}</b><span class="muted">${sub}</span></div>
    <select data-setting="${key}">${[...new Set([...opts, S.settings[key]])].sort((a, b) => a - b).map((o) => `<option value="${o}" ${o === S.settings[key] ? 'selected' : ''}>${L.num(o)} ${unit}</option>`).join('')}</select></label>`;
  const themes = `<section class="card"><h2>Utseende</h2><div class="themes">${THEMES.map(([id, name]) => `<button class="theme" data-act="theme" data-id="${id}" aria-pressed="${id === S.settings.theme}"><i class="t-${id}"></i><span>${name}${id === S.settings.theme ? icon('check') : ''}</span></button>`).join('')}</div></section>`;
  return page(`${head('Mer')}
    <section class="card"><h2>Säkerhetskopia</h2><p class="muted">${last ? `Senast skapad ${h(L.shortDate(L.isoDate(new Date(last))))}.` : 'Du har ingen kopia än.'} Välj Spara i Filer och sedan iCloud Drive.</p>
      <div class="stack"><button class="btn" data-act="export">Exportera all data</button><button class="btn soft" data-act="import">Importera från fil</button></div></section>
    ${themes}
    <section class="card">${choice('remindDays', 'Påminn mig efter', 'Visas på startsidan', [7, 14, 30], 'dagar')}
      ${choice('barKg', 'Stångens vikt', 'Lägsta vikt med minus', [10, 15, 20], 'kg')}
      ${choice('stepKg', 'Viktsteg, skivstång', 'Plus och minus', [1.25, 2.5, 5], 'kg')}</section>
    <section class="card">${row('Appversion', appVersion || '–', updateReady ? 'Ny version finns' : 'Uppdateringar behåller din data')}
      <div class="row"><div class="grow"><b>Skyddad lagring</b><span class="muted">Om telefonen lovar att inte rensa datan</span></div><span class="n" id="persisted">–</span></div>
      ${updateReady ? '<button class="btn" data-act="update">Uppdatera nu</button>' : ''}</section>`, '', 'mer');
}

// ---------- Rita ----------
function applyTheme() {
  const [id, , color] = THEMES.find(([t]) => t === S.settings.theme) ?? THEMES[0];
  if (id === 'original') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = id;
  $('meta[name=theme-color]').content = color;
}
// Höjden på det som ligger fast nederst. Temat Glas låter innehållet rulla in bakom det.
function measure() {
  const tops = [...app.querySelectorAll(':scope > footer, :scope > nav')].map((el) => el.offsetTop);
  const bar = app.clientHeight - Math.min(app.clientHeight, ...tops);
  document.documentElement.style.setProperty('--foot', `${bar}px`);
}

let lastHash = null;
function render() {
  const [a, b, c, d] = route();
  const w = a === 'pass' ? workout(b) : null;
  const item = c === 'ovning' ? w?.items.find((i) => i.id === d) : null;
  const same = lastHash === location.hash;
  const top = same ? $('main')?.scrollTop ?? 0 : 0;
  if (!same) editSet = null;
  lastHash = location.hash;
  let html;
  let log = false;
  if (w && item) {
    const ex = exercise(item.exerciseId);
    if (!L.isCardio(ex.type) && !item.draft) item.draft = item.sets.length ? loose(item.sets.at(-1)) : { kg: 0, reps: 5, warmup: false };
    html = logPage(w, item, ex);
    log = true;
  } else if (w && c === 'valj') html = exercisesPage(w);
  else if (w) html = workoutPage(w);
  else if (a === 'kalender') html = calendarPage(b && L.isoDate(L.fromIso(b)) === b ? b : L.isoDate());
  else if (a === 'ovningar' && b && allExercises().some((e) => e.id === b)) html = exercisePage(exercise(b));
  else if (a === 'ovningar') html = exercisesPage();
  else if (a === 'mer') html = morePage();
  else html = home();
  app.dataset.page = a ?? 'hem';
  app.innerHTML = html;
  measure();
  $('main').scrollTop = top;
  if (log) {
    paint();
    if (!item.cardio && item.sets.length && !editSet) $('.set:nth-last-child(1 of button.set)')?.scrollIntoView({ block: 'nearest' });
  }
  if (a === 'mer') navigator.storage?.persisted?.().then((p) => { const el = $('#persisted'); if (el) el.textContent = p ? 'Ja' : 'Nej'; });
  // Kom ihåg var man var, så att appen öppnas där igen.
  if (w && !w.endedAt) {
    const open = location.hash;
    if (w.open !== open) { w.open = open; saveWorkout(w, false); }
  }
}

async function nameDialog(title, name = '', withType = false) {
  const types = withType ? `<fieldset>${[['barbell', 'Skivstång'], ['kettlebell', 'Kettlebell'], ['bodyweight', 'Kroppsvikt'], ['time', 'Bara tid'], ['run', 'Löpning, distans och hastighet']].map(([v, t], i) => `<label><input type="radio" name="type" value="${v}" ${i ? '' : 'checked'}>${t}</label>`).join('')}</fieldset>` : '';
  const p = ask(title, '', [['ok', 'Spara']], `<input class="field" id="ex-name" value="${h(name)}" placeholder="Namn" aria-label="Namn" maxlength="40" autocomplete="off">${types}`);
  if (await p !== 'ok') return null;
  const value = $('#ex-name').value.trim();
  if (!value) { toast('Övningen behöver ett namn.'); return null; }
  if (value.toLowerCase() !== name.toLowerCase() && allExercises().some((e) => !e.archived && e.name.toLowerCase() === value.toLowerCase())) { toast('Det finns redan en övning med det namnet.'); return null; }
  return { name: value, type: $('#dialog input[name=type]:checked')?.value };
}

const ACTIONS = {
  start: () => go(`/pass/${startWorkout().id}/valj`),
  finish: () => finish(workout(route()[1])),
  pick: (el) => { const w = workout(route()[1]); go(`/pass/${w.id}/ovning/${addExercise(w, el.dataset.id).id}`); },
  'log-exercise': (el) => { const w = startWorkout(); go(`/pass/${w.id}/ovning/${addExercise(w, el.dataset.id).id}`); },
  copy: () => { const { w, item } = current(); copyLast(w, item); },
  'save-set': () => { const { w, item } = current(); if ($('.bad')) return toast('Kontrollera siffrorna.'); saveSet(w, item); },
  'save-cardio': () => { const { w, item } = current(); if ($('.bad')) return toast('Kontrollera siffrorna.'); saveCardio(w, item); },
  'clear-plan': () => { const { w, item } = current(); delete item.plan; saveWorkout(w); render(); },
  'edit-set': (el) => { const { item } = current(); const s = item.sets.find((x) => x.id === el.dataset.id); editSet = { itemId: item.id, setId: s.id, ...loose(s) }; render(); },
  'cancel-edit': () => { editSet = null; render(); },
  'delete-set': () => { const { w, item } = current(); item.sets = item.sets.filter((s) => s.id !== editSet.setId); editSet = null; saveWorkout(w); render(); },
  async 'delete-item'() {
    const { w, item, ex } = current();
    if (L.itemHasContent(item) && await ask(`Ta bort ${ex.name.toLowerCase()}?`, 'Det du har loggat för övningen i det här passet försvinner.', [['yes', 'Ta bort', 'danger']]) !== 'yes') return;
    w.items = w.items.filter((i) => i !== item);
    saveWorkout(w);
    go(`/pass/${w.id}`);
  },
  async 'delete-workout'(el) {
    const w = workout(el.dataset.id ?? route()[1]);
    if (L.hasContent(w) && await ask('Ta bort passet?', `Passet ${L.longDate(w.date)} försvinner. Det går inte att ångra.`, [['yes', 'Ta bort passet', 'danger']]) !== 'yes') return;
    await deleteWorkout(w);
    toast('Passet är borttaget.');
    if (route()[0] === 'pass') go(w.endedAt ? `/kalender/${w.date}` : '/'); else render();
  },
  'add-past': (el) => go(`/pass/${addPastWorkout(el.dataset.date).id}/valj`),
  async 'new-exercise'() {
    const r = await nameDialog('Ny egen övning', '', true);
    if (!r) return;
    const ex = { id: uid(), name: r.name, type: r.type, custom: true, archived: false };
    S.exercises.push(ex);
    await persist(db.put('exercises', ex));
    const [a, wid] = route();
    if (a === 'pass') { const w = workout(wid); go(`/pass/${wid}/ovning/${addExercise(w, ex.id).id}`); } else render();
  },
  async 'rename-exercise'(el) {
    const ex = S.exercises.find((e) => e.id === el.dataset.id);
    const r = await nameDialog('Byt namn', ex.name);
    if (!r) return;
    ex.name = r.name;
    await persist(db.put('exercises', ex));
    render();
  },
  async 'delete-exercise'(el) {
    const ex = S.exercises.find((e) => e.id === el.dataset.id);
    if (await ask('Ta bort övningen?', 'Den försvinner från listan. Gamla pass med övningen finns kvar.', [['yes', 'Ta bort', 'danger']]) !== 'yes') return;
    ex.archived = true;
    await persist(db.put('exercises', ex));
    go('/ovningar');
  },
  theme: (el) => { saveSetting('theme', el.dataset.id); applyTheme(); render(); },
  export: exportData,
  import: () => $('#import-file').click(),
  update: () => { updateReady?.postMessage('update'); },
};

// ---------- Händelser ----------
let hold; let held = false;
const stopHold = () => { clearTimeout(hold); clearInterval(hold); };
app.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-act=step]');
  held = false;
  stopHold();
  if (!b) return;
  const run = () => step(b.closest('[data-field]').dataset.field, Number(b.dataset.dir));
  hold = setTimeout(() => { held = true; run(); hold = setInterval(run, 120); }, 450); // håll inne för att ändra snabbt
});
for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, stopHold);
app.addEventListener('contextmenu', (e) => { if (e.target.closest('.pm')) e.preventDefault(); });

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  if (el.dataset.act === 'step') {
    if (!held) step(el.closest('[data-field]').dataset.field, Number(el.dataset.dir));
    held = false;
  } else ACTIONS[el.dataset.act](el);
});
app.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.in) typed(el);
  if (el.id === 'search') { const [a, b] = route(); $('#list').innerHTML = exerciseList(el.value, a === 'pass' ? workout(b) : undefined); }
});
app.addEventListener('focusin', (e) => { if (e.target.dataset.in) e.target.select(); });
app.addEventListener('focusout', (e) => { if (e.target.dataset.in && !e.target.classList.contains('bad')) paint(); });
app.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'warmup') {
    change('warmup', el.checked);
    const { item } = current();
    if ($('#save-label')) $('#save-label').textContent = el.checked ? 'Spara uppvärmning' : `Spara set ${item.sets.filter((s) => !s.warmup).length + 1}`;
  }
  if (el.dataset.setting) saveSetting(el.dataset.setting, Number(el.value));
  if (el.id === 'w-date') {
    const w = workout(route()[1]);
    if (!el.value || el.value > L.isoDate()) { el.value = w.date; return toast('Välj ett datum som har varit.'); }
    const t = new Date(w.startedAt);
    t.setDate(t.getDate() + L.daysBetween(w.date, el.value)); // samma klockslag, ny dag
    w.startedAt = t.toISOString();
    w.date = el.value;
    saveWorkout(w);
    render();
  }
});
$('#import-file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) await importData(f); e.target.value = ''; });
addEventListener('hashchange', render);
addEventListener('resize', measure);
document.fonts?.addEventListener('loadingdone', measure);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
  if (shownToday !== L.isoDate()) { shownToday = L.isoDate(); render(); } // ny dag sedan sist
});

// ---------- Start ----------
async function load() {
  const all = await db.loadAll();
  S.workouts = all.workouts;
  S.exercises = all.exercises;
  S.settings = { ...DEFAULT_SETTINGS, ...Object.fromEntries(all.settings.map((s) => [s.key, s.value])) };
  applyTheme();
}

async function serviceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let hadOld = !!sw.controller;
  sw.addEventListener('controllerchange', () => { if (hadOld) location.reload(); hadOld = true; askVersion(); });
  function askVersion() {
    if (!sw.controller) return;
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => { appVersion = e.data; if (route()[0] === 'mer') render(); };
    sw.controller.postMessage('version', [ch.port2]);
  }
  askVersion();
  const reg = await sw.register('sw.js', { updateViaCache: 'none' });
  const ready = () => { if (reg.waiting && sw.controller) { updateReady = reg.waiting; if (['mer', undefined].includes(route()[0])) render(); } };
  ready();
  reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', ready));
}

try {
  await load();
  // Tomma efterhandspass som aldrig fylldes i
  for (const w of S.workouts.filter((x) => x.endedAt && !L.hasContent(x))) deleteWorkout(w);
  const a = active();
  if (a && !route().length) history.replaceState(null, '', a.open ?? `#/pass/${a.id}`);
  render();
} catch (e) {
  console.error(e);
  app.innerHTML = '<main><h1>Det gick inte att öppna din data</h1><p class="muted">Stäng appen helt och öppna den igen. Ta inte bort appen från hemskärmen, för då försvinner passen.</p></main>';
}
serviceWorker().catch(console.error);
