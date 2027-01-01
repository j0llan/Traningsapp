// Kör: node --test tests/logic.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';
import { DEFAULT_SETTINGS as D } from '../data.js';

test('decimalkomma och punkt', () => {
  assert.equal(L.parseNum('62,5'), 62.5);
  assert.equal(L.parseNum('62.5'), 62.5);
  for (const t of ['', 'abc', '1,2,3', '-5']) assert.equal(L.parseNum(t), null);
  assert.equal(L.num(62.5), '62,5');
});
test('plus och minus för vikt', () => {
  assert.equal(L.stepKg('barbell', 60, 1, D), 62.5);
  assert.equal(L.stepKg('barbell', 61, 1, D), 62.5);
  assert.equal(L.stepKg('barbell', 20, -1, D), 20);
  assert.equal(L.stepKg('kettlebell', 12, 1, D), 20);
  assert.equal(L.stepKg('kettlebell', 20, 1, D), 20);
  assert.equal(L.stepKg('kettlebell', 4, -1, D), 4);
  assert.equal(L.stepKg('bodyweight', 0, -1, D), 0);
});
test('löpning räknar ut det tredje värdet', () => {
  assert.equal(L.solveRun({ sec: 1200, km: 0, kmh: 9.6, known: ['sec', 'kmh'] }).km, 3.2);
  assert.equal(L.solveRun({ sec: 1200, km: 3, kmh: 9.6, known: ['sec', 'kmh'] }, 'km').known.join(), 'km,sec');
  assert.equal(L.solveRun({ sec: 1200, km: 3, kmh: 9.6, known: ['sec', 'kmh'] }, 'km').kmh, 9);
  assert.equal(L.solveRun({ sec: 0, km: 5, kmh: 10, known: ['km', 'kmh'] }).sec, 1800);
  assert.equal(L.solveRun({ sec: 0, km: 5, kmh: 0, known: ['km', 'sec'] }).kmh, 0);
});
test('veckan börjar på måndag, även över årsskifte och sommartid', () => {
  assert.equal(L.mondayOf('2027-01-01'), '2026-12-28');
  assert.equal(L.mondayOf('2027-01-03'), '2026-12-28');
  assert.equal(L.addDays('2027-03-27', 2), '2027-03-29');
  assert.equal(L.daysBetween('2027-03-27', '2027-03-29'), 2);
});
const W = (id, date, items, extra = {}) => ({ id, date, startedAt: `${date}T10:00:00.000Z`, endedAt: `${date}T11:00:00.000Z`, updatedAt: `${date}T11:00:00.000Z`, items, ...extra });
const I = (kg, n = 1) => ({ id: 'i', exerciseId: 'knaboj', sets: Array.from({ length: n }, (_, k) => ({ id: `s${k}`, kg, reps: 5, warmup: false, at: null })) });
test('förra gången är passet närmast före', () => {
  const a = W('a', '2027-01-01', [I(60)]); const b = W('b', '2027-01-05', [I(70)]); const c = W('c', '2027-01-09', [I(80)]);
  assert.equal(L.lastTime([c, a, b], 'knaboj', b).workout.id, 'a');
  assert.equal(L.lastTime([c, a, b], 'knaboj').workout.id, 'c');
  assert.equal(L.lastTime([a], 'knaboj', a), null);
});
test('text för set', () => {
  assert.equal(L.setsText([{ kg: 80, reps: 5 }, { kg: 80, reps: 4 }, { kg: 82.5, reps: 3 }], 'barbell'), '80 kg × 5, 4 · 82,5 kg × 3');
  assert.equal(L.setsText([{ kg: 0, reps: 8 }], 'bodyweight'), 'Kroppsvikt × 8');
});
test('påminnelse om kopia', () => {
  const w = [W('a', '2027-01-01', [I(60)])];
  assert.equal(L.backupDue(w, D, '2027-01-14'), null);
  assert.deepEqual(L.backupDue(w, D, '2027-01-15'), { days: 14, never: true });
  assert.equal(L.backupDue(w, { ...D, lastBackup: '2027-01-02T00:00:00.000Z' }, '2027-03-01'), null);
  assert.equal(L.backupDue([], D, '2027-03-01'), null);
});
test('trasiga filer avvisas', () => {
  const ok = { app: 'traningsapp', format: 1, exportedAt: '2027-01-01T10:00:00.000Z', exercises: [], workouts: [W('a', '2027-01-01', [I(60)])] };
  assert.equal(L.readBackup(JSON.stringify(ok)).workouts.length, 1);
  for (const bad of ['hej', '{}', JSON.stringify({ ...ok, format: 2 }), JSON.stringify({ ...ok, workouts: [{ id: 'x' }] }), JSON.stringify({ ...ok, workouts: [W('"><b', '2027-01-01', [])] }), JSON.stringify({ ...ok, workouts: [W('a', '2027-02-31', [])] })]) assert.throws(() => L.readBackup(bad));
});
