// Databasen i telefonen (IndexedDB).
// Ny version av databasen: höj DB_VERSION och lägg till ett nytt "if (old < N)"-block.
// Ändra aldrig ett gammalt block, annars kan gamla pass gå förlorade.
const DB_NAME = 'traningsapp';
const DB_VERSION = 1;
export const STORES = ['workouts', 'exercises', 'settings'];

let opening = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = (e) => {
      const old = e.oldVersion;
      if (old < 1) {
        r.result.createObjectStore('workouts', { keyPath: 'id' }).createIndex('date', 'date');
        r.result.createObjectStore('exercises', { keyPath: 'id' });
        r.result.createObjectStore('settings', { keyPath: 'key' });
      }
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onclose = () => { opening = null; };
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    r.onerror = () => reject(r.error);
  }).catch((e) => { opening = null; throw e; });
  return opening;
}

async function tx(mode, work) {
  const run = async () => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORES, mode);
      const result = work(t);
      t.oncomplete = () => resolve(result);
      t.onerror = t.onabort = () => reject(t.error ?? new Error('Avbruten'));
    });
  };
  try { return await run(); } catch {
    // iPhone kan stänga databasen medan appen ligger i bakgrunden. Öppna igen och försök en gång till.
    opening = null;
    return run();
  }
}

export async function loadAll() {
  const reqs = await tx('readonly', (t) => STORES.map((s) => t.objectStore(s).getAll()));
  return Object.fromEntries(STORES.map((s, i) => [s, reqs[i].result]));
}
export const put = (store, value) => {
  const copy = structuredClone(value); // frys värdet nu, även om ett nytt försök behövs
  return tx('readwrite', (t) => { t.objectStore(store).put(copy); });
};
export const remove = (store, key) => tx('readwrite', (t) => { t.objectStore(store).delete(key); });

// Allt eller inget: går något fel ändras ingenting.
export const importAll = (data, replace) => tx('readwrite', (t) => {
  for (const s of STORES) {
    const os = t.objectStore(s);
    if (replace) os.clear();
    for (const v of data[s]) os.put(v);
  }
});
