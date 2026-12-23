// Absolam mode across two devices (desktop + phone) sharing a mocked vault.
// Run:  node tests/absolam.mjs
import { ROOT, OUT, BASE, devices, server, browser, errors, device, check, remoteItems, connect, syncNow, gh } from './bench.mjs';

import fs from 'node:fs';
const FILES = fs.readdirSync(`${ROOT}/words`).length;
const quiet = extra => JSON.stringify({ sounds: false, sceneTime: 'dusk', weather: 'drizzle', ...extra });
const open = (page, id) => page.evaluate(i => window.carver.select(i), id).then(() => page.waitForSelector('#page'));
const html = page => page.evaluate(() => document.querySelector('#page').innerHTML);
const text = page => page.evaluate(() => document.querySelector('#page').innerText);
const stored = (page, id) => page.evaluate(i => window.carver.store.get(i).content, id);
const remote = id => remoteItems().find(i => i.id === id);
const copies = () => remoteItems().filter(i => /conflict copy/.test(i.title)).length;
const marks = page => page.evaluate(() => CSS.highlights.get('absolam')?.size || 0);
async function turnOn(page) {
  await page.click('[data-cmd=absolam]');
  await page.waitForFunction(() => (CSS.highlights.get('absolam')?.size || 0) > 0);
  await syncNow(page);
}
// Tap the nth place a word appears, as a finger or mouse would.
async function tap(page, word) {
  const at = await page.evaluate(w => {
    const walk = document.createTreeWalker(document.querySelector('#page'), NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      const i = n.data.search(new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, 'u'));
      if (i < 0) continue;
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length);
      const s = document.querySelector('.scroller'), b0 = r.getBoundingClientRect(), box = s.getBoundingClientRect();
      if (b0.top < box.top + 10 || b0.bottom > box.bottom - 10) s.scrollTop += b0.top - box.top - 60;
      const b = r.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    }
  }, word);
  if (!at) throw new Error(`no “${word}” on the page`);
  if (await page.evaluate(() => 'ontouchstart' in window)) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
  await page.waitForSelector('#absolam.open');
}
const pick = async (page, n = 0) => { const b = page.locator('.abs-pick').nth(n); const w = await b.locator('b').innerText(); await b.click(); return w; };

const A = await device('desktop', { viewport: { width: 1440, height: 900 } });
const B = await device('phone', { ...devices['iPhone 13'] });
for (const p of [A, B]) { await p.evaluate(s => localStorage.setItem('faulkner.settings', s), quiet()); await p.reload(); await p.waitForSelector('.welcome'); }
const LONG = Array.from({ length: 30 }, (_, i) => `<p>The river ran past the old mill, number ${i}, and nobody spoke of it.</p>`).join('');
const id = await A.evaluate(long => {
  const s = window.carver.store;
  const p = s.create({ type: 'project', title: 'Crossing' });
  const m = s.create({ type: 'folder', parentId: p.id, role: 'manuscript', title: 'Manuscript' });
  return s.create({ type: 'doc', parentId: m.id, title: 'Scene', content: `<p>The old man <i>walked</i> across the dark field. Grace said nothing.</p><p>He was afraid of a ghost, and the horses were quiet.</p>${long}` }).id;
}, LONG);
await connect(A); await connect(B);
await open(A, id); await open(B, id);

// ---- Off by default, and inert
const fresh = await html(B);
check(await B.locator('#absolam').isHidden() && await marks(B) === 0, 'the mode starts off');
await B.evaluate(() => { const n = document.querySelector('#page p').firstChild; getSelection().setBaseAndExtent(n, 4, n, 7); });
await B.waitForTimeout(200);
check(await B.locator('#absolam').isHidden(), 'selecting a word while writing does nothing');
const btn = await B.locator('[data-cmd=absolam]').boundingBox();
check(btn.x >= 0 && btn.x + btn.width <= 391, 'the button is on screen on a phone');
await B.screenshot({ path: `${OUT}/a1-phone-off.png` });

// ---- Turning it on never counts as an edit
const refBefore = gh.ref;
await turnOn(B); await B.waitForTimeout(600); await syncNow(B); await syncNow(A); await syncNow(B);
check(await html(B) === fresh, 'underlines leave the page markup alone');
check(gh.ref === refBefore, 'turning the mode on syncs no phantom change');
check(await B.evaluate(() => document.querySelector('#page').contentEditable) === 'false', 'typing is paused, so the keyboard stays down');
await B.screenshot({ path: `${OUT}/a2-phone-on.png` });

// ---- Phone swap reaches the computer, one word only
await tap(B, 'dark');
await B.screenshot({ path: `${OUT}/a3-phone-panel.png` });
const box = await B.evaluate(() => { const r = [...CSS.highlights.get('absolam-pick')][0].getBoundingClientRect(), p = document.querySelector('#absolam').getBoundingClientRect(); return { word: r.bottom, panel: p.top, h: p.height, vh: innerHeight }; });
check(box.word < box.panel && box.h < box.vh * .5, 'the panel does not cover the tapped word');
await B.click('.abs-chips button:has-text("Adjectives")');
check((await B.locator('.abs-pick em').allInnerTexts()).every(t => t.includes('adjective')), 'suggestions filter by part of speech');
const dark = await pick(B);
await syncNow(B); await syncNow(A);
const want = fresh.replace('dark', dark);
check(await html(A) === want, `computer shows the phone's swap and nothing else changed (dark → ${dark})`);
check(copies() === 0, 'no conflict copy');

// ---- Italics, endings
await tap(B, 'walked');
const walked = await pick(B, 1);
check(/ed$/.test(walked) && (await html(B)).includes(`<i>${walked}</i>`), `formatting and ending kept (walked → ${walked})`);

// ---- Undo in the mode, put back, and undo after leaving
await B.click('#absolam .btn:has-text("Undo")');
check((await html(B)).includes('<i>walked</i>'), 'Undo restores the word');
await tap(B, dark);
await B.click('.abs-back');
check((await text(B)).includes('the dark field'), 'a swapped word offers to put the first one back');
await tap(B, 'dark'); await pick(B);
await B.click('#absolam .btn:has-text("Done")');
check(await B.evaluate(() => document.querySelector('#page').contentEditable) === 'true' && await marks(B) === 0, 'Done returns to writing');
await B.click('#toolbar [data-cmd=undo]');
check((await text(B)).includes('the dark field'), "Carver's own Undo button takes back a swap after leaving");
await B.waitForFunction(() => window.carver.sync.getState().status === 'idle'); await syncNow(B); await syncNow(A);
check((await stored(A, id)) === (await stored(B, id)) && remote(id).content === await stored(A, id), 'both devices and the vault agree');

// ---- Computer: typing, swapping, typing, then undoing it all never scrambles the text
await A.click('#page p:nth-child(2)'); await A.keyboard.press('End'); await A.keyboard.type(' Then rain.');
await turnOn(A);
await tap(A, 'ghost'); const ghost = await pick(A);
await A.screenshot({ path: `${OUT}/a4-desktop.png` });
await A.keyboard.press('Escape');
check(await A.locator('#absolam').isHidden(), 'Escape leaves the mode');
await A.click('#page p:nth-child(2)'); await A.keyboard.press('End'); await A.keyboard.type(' Snow.');
const typed = await text(A);
// Each step back should be a state the page was really in: typing first, then the swap.
await A.keyboard.press('Control+z');
const oneBack = await text(A);
await A.keyboard.press('Control+z');
const twoBack = await text(A);
for (let i = 0; i < 40; i++) await A.keyboard.press('Control+z');
check(oneBack === typed.replace(' Snow.', '') && twoBack === oneBack.replace(ghost, 'ghost') && await text(A) === twoBack, 'undo steps back through typing, then the swap, and cannot scramble older text');
await A.keyboard.type(' Hail.');
check((await text(A)).includes('Then rain. Hail.'), 'the caret stays put after undoing a swap');
await A.waitForTimeout(500); await syncNow(A); await syncNow(B);

// ---- An edit arrives from the computer while the phone has a panel open
await turnOn(B);
await tap(B, 'dark');
await A.click('#page p:first-child'); await A.keyboard.press('End'); await A.keyboard.type(' The computer wrote this.');
await A.waitForTimeout(550); await syncNow(A); await syncNow(B); await B.waitForTimeout(200);
check((await text(B)).includes('The computer wrote this.'), 'text from the computer arrives mid-pass');
check(!await B.evaluate(() => document.querySelector('#absolam').classList.contains('open')), 'the stale panel closes rather than swapping the wrong word');
await tap(B, 'dark'); const dark2 = await pick(B);
await syncNow(B); await syncNow(A);
const both = await text(A);
check(both.includes('The computer wrote this.') && both.includes(dark2) && copies() === 0, 'both edits survive, with no conflict copy');

// ---- Undo cannot throw away the other device's newer work
await A.click('#page p:first-child'); await A.keyboard.press('End'); await A.keyboard.type(' And this.');
await A.waitForTimeout(550); await syncNow(A); await syncNow(B); await B.waitForTimeout(200);
check(await B.locator('#absolam .btn:has-text("Undo")').isDisabled() && (await text(B)).includes('And this.'), 'Undo steps aside once newer text has arrived');
await tap(B, dark2); check(await B.locator('.abs-back').count() === 1, 'the original word can still be put back');
await B.keyboard.press('Escape');

// ---- Offline pass on the phone, handed over later
await B.evaluate(files => new Promise(r => { const t = setInterval(async () => { const c = await caches.open('carver-words-3'); if ((await c.keys()).length >= files) { clearInterval(t); r(); } }, 100); }), FILES);
await B.context().setOffline(true);
await tap(B, 'afraid'); const afraid = await pick(B);
check((await stored(B, id)).includes(afraid), `works with no signal, saved on the phone (afraid → ${afraid})`);
await B.context().setOffline(false);
await syncNow(B); await syncNow(B); await syncNow(A);
check((await text(A)).includes(afraid), 'the offline swap reaches the computer once back online');

// ---- Same scene changed on both while apart: Carver keeps both
await A.evaluate(i => window.carver.store.update(i, { content: window.carver.store.get(i).content.replace('nothing', 'nothing at all') }), id);
await tap(B, 'quiet'); const hush = await pick(B);
await syncNow(A); await syncNow(B); await syncNow(A);
const all = remoteItems().filter(i => i.title.startsWith('Scene')).map(i => i.content).join('|');
check(copies() === 1 && all.includes('nothing at all') && all.includes(hush), 'a true clash still keeps both versions');

// ---- The mode belongs to one device and one sitting
check(!JSON.stringify(remoteItems()).match(/absolam/i), 'nothing about the mode is written to the vault');
await B.reload(); await B.waitForSelector('#page');
check(await B.locator('#absolam').isHidden(), 'reopening Carver starts with the mode off');

// ---- Phones redraw the page when typing pauses, without disturbing anything
await open(B, id);
await B.tap('#page p:first-child'); await B.keyboard.type(' flame');
await B.waitForTimeout(100);
const look = () => B.evaluate(() => { const r = getSelection().getRangeAt(0), n = r.startContainer; return { style: document.querySelector('#page').style.opacity, html: document.querySelector('#page').innerHTML, at: r.startOffset, near: n.data?.slice(r.startOffset - 6, r.startOffset) }; });
const typedNow = await look(); await B.waitForTimeout(700); const drawn = await look();
check(typedNow.style !== drawn.style && typedNow.html === drawn.html && typedNow.at === drawn.at && drawn.near === ' flame', 'phone redraws after typing with text and caret untouched');
check((await stored(B, id)).includes('flame') && !/opacity/.test(await stored(B, id)), 'the redraw never reaches the saved text');

// ---- King James words, and ones already in the right tense
const psalm = await A.evaluate(() => { const s = window.carver.store, m = s.allItems().find(i => i.role === 'manuscript'); return s.create({ type: 'doc', parentId: m.id, title: 'Psalm', content: '<p>He was struck down. Struck again, he spoke of cows.</p>' }).id; });
await open(A, psalm); await turnOn(A);
await tap(A, 'struck');
await A.click('.abs-chips button:has-text("King James")');
check((await A.locator('.abs-pick em').allInnerTexts()).every(t => t.includes('King James')), 'suggestions filter to the King James Bible');
await A.locator('.abs-pick', { hasText: 'smote' }).first().click();
await tap(A, 'Struck'); await A.locator('.abs-pick', { hasText: /^Smote/ }).first().click();
await tap(A, 'cows'); await A.locator('.abs-pick', { hasText: 'kine' }).first().click();
check(await text(A) === 'He was smote down. Smote again, he spoke of kine.', `past and plural forms go in unchanged (${await text(A)})`);
await A.click('[data-cmd=absolam]');

// ---- Everyday synonyms sit below the stranger words, and keep the sentence's grammar
for (const [p, name] of [[A, 'computer'], [B, 'phone']]) {
  const usual = await p.evaluate(() => { const s = window.carver.store, m = s.allItems().find(i => i.role === 'manuscript'); return s.create({ type: 'doc', parentId: m.id, title: 'Usual', content: '<p>He walked to the river. He had walked a long way in the darker woods.</p><p>The children were tenebrous.</p>' }).id; });
  await open(p, usual); await turnOn(p); await tap(p, 'walked');
  const order = await p.evaluate(() => { const a = document.querySelector('.abs-pick'), b = document.querySelector('.abs-words button'); return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); });
  check(order, `${name}: stranger words come first, everyday ones below`);
  await p.locator('.abs-words').first().scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/a5-everyday-${name}.png` });
  const n = await p.locator('.abs-pick').count(); await p.click('.abs-all');
  check(await p.locator('.abs-pick').count() > n && n === 8, `${name}: the rest of the stranger words open with a tap`);
  await p.click('.abs-chips button:has-text("Everyday")');
  check(await p.locator('.abs-pick').count() === 0 && await p.locator('.abs-words button').count() > 5, `${name}: Everyday shows only ordinary words`);
  await p.screenshot({ path: `${OUT}/a6-everyday-only-${name}.png` });
  await p.locator('.abs-words button', { hasText: /^strode$/ }).click();
  await tap(p, 'walked');
  await p.click('.abs-chips button:has-text("Everyday")');
  await p.locator('.abs-words button', { hasText: /^stridden$/ }).click();
  await tap(p, 'darker'); await p.locator('.abs-words button', { hasText: /^dimmer$/ }).click();
  check((await text(p)).startsWith('He strode to the river. He had stridden a long way in the dimmer woods.'), `${name}: everyday swaps keep tense and comparison (${(await text(p)).split('\n')[0]})`);
  await tap(p, 'children');
  check(await p.locator('.abs-words button', { hasText: /^(kids|youngsters|babies)$/ }).count() > 0, `${name}: plurals stay plural`);
  await p.click('[data-cmd=absolam]'); await syncNow(p);
}
await syncNow(A); await syncNow(B); await syncNow(A);
check(copies() === 1 && remoteItems().filter(i => i.title === 'Usual').every(i => i.content.includes('stridden')), 'everyday swaps sync like any other edit');

// ---- Old thesauruses file insults under the names of peoples: none may come through
const lists = Object.assign({}, ...fs.readdirSync(`${ROOT}/words`).filter(f => /^c?\d+\.json$/.test(f)).map(f => { const d = JSON.parse(fs.readFileSync(`${ROOT}/words/${f}`)); return Object.fromEntries(Object.entries(d).map(([k, v]) => [f[0] + ':' + k, v])); }));
const heads = Object.keys(lists).map(k => k.split(':')[1]), offered = new Set(Object.values(lists).flatMap(v => Array.isArray(v) ? v.map(r => r[0]) : Object.values(v).flatMap(l => l.split(' '))));
check(!['jew', 'indian', 'african', 'negro', 'gypsy', 'irish'].some(w => heads.includes(w)), 'names of peoples get no suggestions');
check(!['gook', 'polack', 'kike', 'coon', 'darky', 'negro', 'redskin', 'squaw', 'homo', 'faggot', 'spastic'].some(w => offered.has(w)), 'slurs are never suggested');

// ---- Songs: syllables beside each word, labels left alone
const song = await A.evaluate(() => {
  const s = window.carver.store, p = s.create({ type: 'project', title: 'Songs', kind: 'songs' }), m = s.create({ type: 'folder', parentId: p.id, role: 'manuscript', title: 'Songs' });
  return s.create({ type: 'doc', parentId: m.id, title: 'Tune', content: '<p class="so-sec">Verse</p><p class="so-line">The river is dark tonight</p>' }).id;
});
await open(A, song); await turnOn(A); await tap(A, 'dark');
check(/syl\./.test(await A.locator('.abs-pick em').first().innerText()), 'songs show syllables for each word');
const before = await A.locator('#page .so-line').getAttribute('data-syl');
if (await A.locator('.abs-all').count()) await A.click('.abs-all');
await A.locator('.abs-pick', { hasText: 'tenebrous' }).click();
check(+await A.locator('#page .so-line').getAttribute('data-syl') === +before + 2, 'the line count updates with the swap');
await A.waitForTimeout(200);
check(!(await stored(A, song)).includes('data-syl'), 'counts stay out of the saved text');

// ---- Updating Carver leaves other apps' caches on the same address alone
const C = await device('installed', { viewport: { width: 900, height: 700 }, serviceWorkers: 'allow' });
await C.evaluate(async () => { for (const n of ['absolam-data', 'carver-v12', 'carver-words-3']) await caches.open(n); const r = await navigator.serviceWorker.getRegistration(); await r?.unregister(); await navigator.serviceWorker.register('sw.js?again'); });
await C.waitForFunction(async () => !(await caches.keys()).includes('carver-v12'), null, { polling: 200 });
const kept = await C.evaluate(() => caches.keys());
check(kept.includes('absolam-data') && kept.includes('carver-words-3'), `an update clears only Carver's old files (${kept.join(', ')})`);

check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
await browser.close(); server.close();
