// Swapped words can be put back later: after changing scenes, reopening Carver, or on another device.
// Run:  node tests/putback.mjs
import { devices, server, browser, errors, device, check, remoteItems, connect, syncNow, gh } from './bench.mjs';

const open = (p, id) => p.evaluate(i => window.carver.select(i), id).then(() => p.waitForSelector('#page'));
const text = p => p.evaluate(() => document.querySelector('#page').innerText);
const item = (p, id) => p.evaluate(i => { const { snapshots = [], swaps = [], content, _dirty } = window.carver.store.get(i); return { snapshots, swaps, content, dirty: !!_dirty }; }, id);
const size = (p, n) => p.evaluate(k => CSS.highlights.get(k)?.size || 0, n);
const on = async p => { if (!await p.evaluate(() => window.carver.absolam.on)) await p.click('[data-cmd=absolam]'); await p.waitForFunction(() => CSS.highlights.get('absolam')?.size > 0); await syncNow(p); };
// Tap the nth place a word appears, then wait for the panel to answer.
async function tap(p, word, nth = 0) {
  const at = await p.evaluate(([w, k]) => {
    const walk = document.createTreeWalker(document.querySelector('#page'), NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) for (const m of n.data.matchAll(new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, 'gu'))) {
      if (k--) continue;
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + w.length);
      const b = r.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];
    }
  }, [word, nth]);
  await p.mouse.click(...at);
  await p.waitForFunction(w => document.querySelector('.abs-hint').textContent.includes(w) && document.querySelector('.abs-body').children.length, word);
}
const swap = async (p, word, nth) => { await tap(p, word, nth); await p.locator('.abs-list .abs-pick').first().click(); return p.evaluate(() => document.querySelector('.abs-hint').textContent.split(' → ')[1]); };
const back = p => p.locator('.abs-back').count();

const A = await device('desktop', { viewport: { width: 1280, height: 860 } });
await A.evaluate(() => localStorage.setItem('faulkner.settings', JSON.stringify({ sounds: false, typewriter: false })));
await A.reload(); await A.waitForSelector('.welcome');
const [id, other] = await A.evaluate(() => {
  const s = window.carver.store, p = s.create({ type: 'project', title: 'T' }), m = s.create({ type: 'folder', parentId: p.id, role: 'manuscript', title: 'M' });
  return [s.create({ type: 'doc', parentId: m.id, title: 'One', content: '<p>The river ran dark beneath the old bridge that evening.</p><p>She walked home <i>slowly</i>, afraid of the quiet road.</p>' }).id,
    s.create({ type: 'doc', parentId: m.id, title: 'Two', content: '<p>Another dark scene altogether.</p>' }).id];
});
const original = (await item(A, id)).content;
await connect(A);
await open(A, id); await on(A);

const dark = await swap(A, 'dark');
let i = await item(A, id);
check(i.swaps.length === 1 && i.swaps[0].was === 'dark' && i.swaps[0].now === dark, `a swap is remembered (dark → ${dark})`);
check(i.snapshots.length === 1 && i.snapshots[0].content === original && i.snapshots[0].note === 'Before word swaps', 'the scene is snapshotted as it was before the first swap');
await swap(A, 'afraid');
check((await item(A, id)).snapshots.length === 1, 'one snapshot per pass, not one per swap');
await A.waitForFunction(() => CSS.highlights.get('absolam-swapped')?.size === 2);
check(true, 'swapped words are marked');

// ---- change scenes, close Carver, come back
await open(A, other); await open(A, id);
await tap(A, dark);
check(await back(A) === 1 && /dark/.test(await A.locator('.abs-back').innerText()), 'still offered after visiting another scene');
await syncNow(A);
await A.reload(); await A.waitForFunction(() => window.carver?.scene() && document.querySelector('#page'));
const ref = gh.ref;
await on(A); await A.waitForTimeout(150); await tap(A, dark); await syncNow(A);
check(gh.ref === ref && !(await item(A, id)).dirty, 'reopening and looking writes nothing');
check(await back(A) === 1, 'still offered after closing and reopening Carver');

// ---- the same word used on purpose elsewhere is not mistaken for the swap
await A.evaluate(([k, w]) => { const s = window.carver.store; s.update(k, { content: s.get(k).content + `<p>Nobody could say why the ${w} door stayed shut.</p>` }); }, [id, dark]);
await open(A, other); await open(A, id); await A.waitForTimeout(150);
await tap(A, dark, 1);
check(await back(A) === 0, 'the same word written elsewhere has nothing to put back');
await tap(A, dark, 0);
check(await back(A) === 1, 'the swapped one still does');

// ---- on the phone, with the sentence around it edited since
await syncNow(A);
const B = await device('phone', { ...devices['iPhone 13'] });
await connect(B);
await B.evaluate(k => { const s = window.carver.store; s.update(k, { content: s.get(k).content.replace('The river ran', 'Below, the river had run') }); }, id);
await open(B, id); await on(B); await tap(B, dark);
check(await back(B) === 1, 'offered on the phone, even after editing the sentence');
await B.click('.abs-back');
check(/river had run dark beneath/.test(await text(B)) && (await item(B, id)).swaps.length === 1, 'put back, leaving the other swap and later edits alone');
await syncNow(B); await syncNow(A);
check(/river had run dark beneath/.test((await item(A, id)).content) && remoteItems().every(x => !/conflict/.test(x.title)), 'the change reaches the computer without a conflict copy');

// ---- undo forgets the swap as well
const n = (await item(A, id)).swaps.length;
await open(A, id); await A.waitForTimeout(150);
await swap(A, 'evening');
await A.click('#absolam .btn:has-text("Undo")');
check((await item(A, id)).swaps.length === n && /evening/.test(await text(A)), 'Undo also takes back the memory of the swap');

// ---- automatic snapshots never push out the writer's own
await A.evaluate(k => window.carver.store.update(k, { snapshots: Array.from({ length: 11 }, (_, j) => ({ at: j, note: `mine ${j}`, content: `<p>${j}</p>` })) }), id);
for (const w of ['evening', 'home', 'road']) { await A.click('#absolam .btn:has-text("Done")'); await on(A); await A.waitForTimeout(100); await swap(A, w); }
i = await item(A, id);
check(i.snapshots.filter(s => !s.auto).length === 11 && i.snapshots.length === 12, 'eleven of your snapshots plus the latest automatic one');

check(errors.length === 0, 'no page errors' + (errors.length ? ':\n  ' + errors.join('\n  ') : ''));
await browser.close(); server.close();
