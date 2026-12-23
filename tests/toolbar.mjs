// The toolbar fits at phone widths: nothing hidden behind the pinned Absolam button.
// Run:  node tests/toolbar.mjs
import { OUT, server, browser, errors, device, check } from './bench.mjs';
const P = await device('phone', { viewport: { width: 440, height: 700 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await P.evaluate(() => localStorage.setItem('faulkner.settings', JSON.stringify({ theme: 'tidepool', sounds: false })));
await P.reload(); await P.waitForSelector('.welcome');
const add = kind => P.evaluate(k => {
  const s = window.carver.store, p = s.create({ type: 'project', title: 'T', ...(k ? { kind: k } : {}) }), m = s.create({ type: 'folder', parentId: p.id, role: 'manuscript', title: 'M' });
  window.carver.select(s.create({ type: 'doc', parentId: m.id, title: 'Scene', content: '<p>The river is dark tonight</p>' }).id);
}, kind);
await add(null);
for (const width of [320, 360, 375, 390, 412, 440, 600, 760, 1200]) {
  await P.setViewportSize({ width, height: 700 });
  const r = await P.evaluate(() => {
    const t = document.querySelector('#toolbar'), a = t.querySelector('[data-cmd=absolam]').getBoundingClientRect();
    const all = [...t.querySelectorAll('button:not([data-cmd=absolam])')].map(b => b.getBoundingClientRect()).filter(b => b.width);
    return { over: t.scrollWidth - t.clientWidth, gap: Math.round(a.left - Math.max(...all.map(b => b.right))), min: Math.round(Math.min(...all.map(b => b.width))), end: a.right <= innerWidth };
  });
  check(r.over <= 0 && r.gap >= 0 && r.end, `${width}px: every button visible (gap ${r.gap}, narrowest ${r.min})`);
  if ([320, 440].includes(width)) await P.screenshot({ path: `${OUT}/t-${width}.png`, clip: { x: 0, y: 0, width, height: 200 } });
}
await P.setViewportSize({ width: 390, height: 700 });
await P.waitForTimeout(400); // side panels slide away after the resize
for (const kind of ['songs', 'screenplay', 'play']) {
  await add(kind);
  const r = await P.evaluate(() => { const t = document.querySelector('#toolbar'); t.scrollLeft = 9999; const a = t.querySelector('[data-cmd=absolam]').getBoundingClientRect(), w = t.querySelector('[data-cmd=typewriter]').getBoundingClientRect(); return { gap: a.left - w.right, end: a.right }; });
  check(r.gap >= 0 && r.end <= 390.5, `${kind}: scrolling to the end shows every button`);
  await P.evaluate(() => { document.querySelector('#toolbar').scrollLeft = 0; });
  await P.screenshot({ path: `${OUT}/t-${kind}.png`, clip: { x: 0, y: 0, width: 390, height: 200 } });
}
check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
await browser.close(); server.close();
