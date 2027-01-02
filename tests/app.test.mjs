// Provar hela appen i en webbläsare i iPhone-storlek. Kräver Playwright: npm i playwright
// Kör: node tests/app.test.mjs [mapp för skärmbilder]
import { chromium } from 'playwright';
import http from 'node:http';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.resolve(import.meta.dirname, '..');
const shots = process.argv[2];
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
let version = '1.0.0'; let online = true;
const server = http.createServer(async (q, r) => {
  if (!online) return r.destroy();
  const p = new URL(q.url, 'http://x').pathname.replace('/Traningsapp/', '') || 'index.html';
  try {
    let body = await readFile(path.join(root, p));
    if (p === 'sw.js') body = String(body).replace(/VERSION = '[^']+'/, `VERSION = '${version}'`);
    r.writeHead(200, { 'content-type': mime[p.split('.').pop()] ?? 'text/plain' }).end(body);
  } catch { r.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/Traningsapp/`;
const dir = await mkdtemp(path.join(tmpdir(), 'traning-'));
const errors = [];
let ctx; let p;
async function launch(time = '2027-01-15T17:05:00') {
  ctx = await chromium.launchPersistentContext(dir, { viewport: { width: 440, height: 956 }, hasTouch: true, locale: 'sv-SE', timezoneId: 'Europe/Stockholm', acceptDownloads: true });
  p = ctx.pages()[0];
  p.setDefaultTimeout(3000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 62, bottom: 34 } });
  await p.clock.install({ time: new Date(`${time}+01:00`) });
  await p.goto(url);
}
const shot = async (n) => { if (shots) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(shots, `${n}.png`) }); } };
const btn = (t) => p.getByRole('button', { name: t, exact: true });
const see = (t) => p.getByText(t, { exact: true }).first().waitFor();
const val = (n) => p.locator(`#f-${n}`).inputValue();
const save = async (t) => { await btn(t).click(); await p.waitForTimeout(500); };
const step = async (name, f) => { try { await f(); console.log('ok   ', name); } catch (e) { console.log('FEL  ', name); await p.screenshot({ path: path.join(shots ?? dir, 'fel.png') }); console.log(e.stack, errors); process.exit(1); } };
const noOverflow = async () => assert.equal(await p.evaluate(() => [...document.querySelectorAll('main, footer, body')].some((e) => e.scrollWidth > e.clientWidth)), false, 'något sticker ut i sidled');

await launch();
await step('startsidan är tom och visar rätt dag', async () => {
  await see('Fredag 15 januari'); await see('Välkommen!'); await noOverflow(); await shot('01-hem-tom');
});
await step('pass i efterhand via kalendern', async () => {
  await p.getByRole('link', { name: 'Kalender' }).click();
  await p.getByRole('link', { name: '13 januari', exact: true }).click();
  await btn('Lägg till pass i efterhand').click();
  await p.getByRole('button', { name: /^Bänkpress/ }).click();
  await p.locator('#f-kg').fill('40'); await p.locator('#warmup').check(); await save('Spara uppvärmning');
  await p.locator('#warmup').uncheck();
  await p.locator('#f-kg').fill('62,5');
  await save('Spara set 1'); await save('Spara set 2'); await save('Spara set 3');
  await p.getByRole('link', { name: 'Tillbaka' }).click();
  await see('62,5 kg × 5, 5, 5'); await see('Uppv. 40 kg × 5');
  await btn('Klar').click();
  await see('Onsdag 13 januari'); await see('1 träningsdag');
});
await step('starta pass, förra gången och kopiera med ett tryck', async () => {
  await p.getByRole('link', { name: 'Hem' }).click();
  await see('Förra passet, onsdag');
  await btn('Starta pass').click();
  await shot('02-valj');
  await p.getByRole('button', { name: /^Bänkpress/ }).click();
  await see('Förra gången, 13 januari');
  await btn('Kopiera').click();
  assert.equal(await p.locator('.todo').count(), 4);
  assert.equal(await val('kg'), '40');
  await save('Spara uppvärmning');
  assert.equal(await val('kg'), '62,5');
  await shot('03-kopierat'); await noOverflow();
  await save('Spara set 1');
});
await step('plus, minus, hålla inne och decimalkomma', async () => {
  await btn('Öka vikt').click(); assert.equal(await val('kg'), '65');
  await btn('Minska vikt').click(); assert.equal(await val('kg'), '62,5');
  await btn('Öka reps').click(); assert.equal(await val('reps'), '6');
  const b = await btn('Öka vikt').boundingBox();
  await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up();
  const v = Number((await val('kg')).replace(',', '.')); assert.ok(v >= 67.5 && v < 90, `hålla inne gav ${v}`);
  await p.locator('#f-kg').fill('61,25');
});
await step('pågående pass och ifyllda värden överlever att appen stängs', async () => {
  await ctx.close();
  await launch('2027-01-15T17:20:00');
  await see('Bänkpress'); // öppnas där man var
  assert.equal(await val('kg'), '61,25'); assert.equal(await val('reps'), '6');
  assert.equal(await p.locator('button.set').count(), 2); assert.equal(await p.locator('.todo').count(), 2);
});
await step('dubbeltryck ger bara ett set', async () => {
  await btn('Spara set 2').dblclick(); await p.waitForTimeout(500);
  assert.equal(await p.locator('button.set').count(), 3);
});
await step('ändra och ta bort set', async () => {
  await p.locator('button.set').nth(2).click();
  await p.locator('#f-reps').fill('4'); await btn('Uppdatera').click();
  await see('61,25 kg × 4'); await p.waitForTimeout(500);
  await p.locator('button.set').nth(2).click(); await shot('04-andra'); await noOverflow(); await btn('Ta bort set').click();
  assert.equal(await p.locator('button.set').count(), 2);
  await p.locator('#f-kg').fill('abc'); await btn('Spara set 2').click(); await see('Kontrollera siffrorna.');
  await p.locator('#f-kg').fill('62,5');
  await shot('05-set');
});
await step('löpning räknar ut distansen och sparas', async () => {
  await p.getByRole('link', { name: 'Tillbaka' }).click();
  await p.getByRole('link', { name: 'Lägg till övning' }).click();
  await p.locator('#search').fill('löp');
  await p.getByRole('button', { name: /^Löpning/ }).click();
  await p.locator('#f-kmh').fill('9,6');
  assert.equal(await val('km'), '3,2');
  await p.locator('#f-sek').fill('30'); await p.locator('#f-min').fill('25');
  assert.equal(await val('km'), '4,08');
  await btn('Öka lutning').click(); await btn('Öka lutning').click();
  await shot('06-lopning'); await noOverflow();
  await btn('Spara löpning').click();
  await see('25:30, 4,08 km, 9,6 km/h, 1 %');
});
await step('hopprep och kettlebell', async () => {
  await p.getByRole('link', { name: 'Lägg till övning' }).click();
  await p.getByRole('button', { name: /^Hopprep/ }).click();
  await btn('Spara tid').click(); await see('10:00');
  await p.getByRole('link', { name: 'Lägg till övning' }).click();
  await p.getByRole('button', { name: /^Kettlebellsving/ }).click();
  await btn('Öka vikt').click(); assert.equal(await val('kg'), '20');
  await save('Spara set 1');
});
await step('egen övning med samma namn stoppas, ny sparas', async () => {
  await p.getByRole('link', { name: 'Tillbaka' }).click();
  await p.getByRole('link', { name: 'Lägg till övning' }).click();
  await btn('Ny egen övning').click(); await p.locator('#ex-name').fill('knäböj'); await btn('Spara').click();
  await see('Det finns redan en övning med det namnet.');
  await btn('Ny egen övning').click(); await shot('07-egen'); await p.locator('#ex-name').fill('Dips <b>'); await p.getByLabel('Kroppsvikt').check(); await btn('Spara').click();
  await p.getByRole('heading', { name: 'Dips <b>' }).waitFor();
  await save('Spara set 1'); await p.getByRole('link', { name: 'Tillbaka' }).click();
  await see('Kroppsvikt × 5'); await shot('08-pass');
});
await step('avsluta frågar om kopierade set som inte är gjorda', async () => {
  await btn('Avsluta pass').click(); await see('1 kopierat set är inte markerat som gjort.'); await shot('09-fraga');
  await btn('Jag gjorde det, ta med').click();
  await see('Passet är sparat. Bra jobbat!'); await see('2 pass hittills den här veckan'); await shot('10-hem'); await noOverflow();
});
await step('kalender: visa, ändra datum, ta bort', async () => {
  await p.getByRole('link', { name: /^15 januari/ }).click();
  await see('62,5 kg × 5, 5'); await shot('11-kalender'); await noOverflow();
  await p.getByRole('link', { name: 'Ändra' }).click();
  await p.locator('#w-date').fill('2027-01-14'); await btn('Klar').click();
  await see('Torsdag 14 januari'); await see('2 träningsdagar');
  await btn('Lägg till pass i efterhand').click();
  await p.getByRole('button', { name: /^Knäböj/ }).click(); await save('Spara set 1');
  await p.getByRole('link', { name: 'Tillbaka' }).click(); await btn('Klar').click();
  await btn('Ta bort').nth(0).click(); await btn('Ta bort passet').click();
  await see('Passet är borttaget.'); assert.equal(await p.locator('[data-wid]').count(), 1);
});
let backup;
await step('export, ersätt och slå ihop', async () => {
  await p.getByRole('link', { name: 'Mer' }).click(); await shot('12-mer'); await noOverflow();
  const dl = p.waitForEvent('download'); await btn('Exportera all data').click();
  backup = path.join(dir, 'kopia.json'); await (await dl).saveAs(backup);
  assert.equal(JSON.parse(await readFile(backup, 'utf8')).workouts.length, 2);
  await see('Säkerhetskopian är skapad.');
  await p.getByRole('link', { name: 'Kalender' }).click(); await p.getByRole('link', { name: /^14 januari/ }).click();
  await btn('Ta bort').click(); await btn('Ta bort passet').click(); await see('1 träningsdag');
  await p.getByRole('link', { name: 'Mer' }).click();
  await writeFile(path.join(dir, 'fel.json'), '{"a":1}');
  await p.locator('#import-file').setInputFiles(path.join(dir, 'fel.json')); await see('Det här är inte en säkerhetskopia från träningsappen.');
  await p.locator('#import-file').setInputFiles(backup); await btn('Lägg till det som saknas').click(); await see('1 pass importerade.');
  await p.locator('#import-file').setInputFiles(backup); await btn('Ersätt allt i appen').click(); await btn('Ja, ersätt allt').click(); await see('2 pass importerade.');
  await p.getByRole('link', { name: 'Kalender' }).click(); await see('2 träningsdagar');
});
await step('tema byts, sparas och följer med i kopian', async () => {
  await p.getByRole('link', { name: 'Mer' }).click();
  for (const [name, id] of [['Norrsken', 'norrsken'], ['Tävling', 'tavling'], ['Glas', 'glas'], ['Original', undefined], ['Retro 80', 'retro']]) {
    await btn(name).click();
    assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), id);
  }
  // I Glas rullar innehållet bakom knapparna. Det sista måste ändå gå att nå.
  await btn('Glas').click();
  for (const tab of ['Kalender', 'Mer', 'Hem']) {
    await p.getByRole('link', { name: tab, exact: true }).click();
    const gap = await p.evaluate(() => { const m = document.querySelector('main'); m.scrollTop = 1e6; const bar = Math.min(...[...document.querySelectorAll('#app > footer, #app > nav')].map((e) => e.getBoundingClientRect().top)); return bar - m.lastElementChild.getBoundingClientRect().bottom; });
    assert.ok(gap >= 0, `${tab} döljs av knapparna: ${gap}`);
  }
  await p.getByRole('link', { name: 'Mer' }).click(); await btn('Retro 80').click();
  const dl = p.waitForEvent('download'); await btn('Exportera all data').click();
  await (await dl).saveAs(backup); assert.equal(JSON.parse(await readFile(backup, 'utf8')).settings.theme, 'retro');
});
await step('offline efter omstart, och påminnelse efter 14 dagar', async () => {
  await p.evaluate(() => navigator.serviceWorker.ready); await ctx.close(); online = false;
  await launch('2027-02-02T08:00:00'); assert.equal(await p.evaluate(async () => (await fetch('themes/retro.svg')).ok), true); await see('Tisdag 2 februari'); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'retro'); await see('Förra passet, 14 januari');
  await p.getByRole('link', { name: 'Övningar' }).click(); await p.getByRole('link', { name: /^Bänkpress/ }).click(); await see('Torsdag 14 januari'); await shot('13-historik');
  await btn('Starta pass med övningen').click(); await save('Spara set 1'); await btn('Kopiera').waitFor();
  online = true; errors.length = 0; // misslyckad uppdateringskoll offline är väntad
  await p.getByRole('link', { name: 'Tillbaka' }).click(); await btn('Avsluta pass').click(); await see('Dags att säkerhetskopiera'); await shot('14-paminnelse');
});
await step('uppdatering till ny version behåller passen', async () => {
  version = '1.0.1'; await p.reload(); await see('Ny version finns');
  await btn('Uppdatera').click(); await p.waitForEvent('load');
  await p.getByRole('link', { name: 'Mer' }).click(); await see('1.0.1');
  await p.getByRole('link', { name: 'Kalender' }).click(); await see('1 träningsdag');
  assert.deepEqual(await p.evaluate(() => caches.keys()), ['traningsapp-1.0.1']);
});
await step('inga fel i webbläsaren', async () => assert.deepEqual(errors, []));
await ctx.close(); server.close();
