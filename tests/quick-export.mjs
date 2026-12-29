// Export a single scene, song or note as text, Word or PDF, from the binder menu or the inspector.
// Run:  node tests/quick-export.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { OUT, server, browser, errors, device, check } from './bench.mjs';

const P = await device('desktop', { viewport: { width: 1280, height: 860 } });
await P.evaluate(() => localStorage.setItem('faulkner.settings', JSON.stringify({ sounds: false })));
await P.reload(); await P.waitForSelector('.welcome');
await P.evaluate(() => { window.print = () => { window.printed = { title: document.title, pages: document.querySelectorAll('#print-root .cmp-page').length }; }; });

const make = (kind, title, content, { role = 'manuscript', type = 'doc' } = {}) => P.evaluate(a => {
  const s = window.carver.store;
  const p = s.create({ type: 'project', title: 'The Bell Buoy', ...(a.kind ? { kind: a.kind } : {}) });
  const f = s.create({ type: 'folder', parentId: p.id, role: a.role, title: 'Folder' });
  s.create({ type: 'doc', parentId: f.id, title: 'Neighbour', content: '<p>NEIGHBOUR TEXT</p>' });
  const d = s.create({ type: a.type, parentId: f.id, title: a.title, content: a.content });
  window.carver.select(d.id);
  return d.id;
}, { kind, title, content, role, type });
async function save(fmt) {
  const [d] = await Promise.all([P.waitForEvent('download'), P.click(`#inspector [data-quick=${fmt}]`)]);
  const f = path.join(OUT, `quick-${Date.now()}-${d.suggestedFilename()}`);
  fs.copyFileSync(await d.path(), f);
  return { f, name: d.suggestedFilename() };
}
const text = async () => fs.readFileSync((await save('txt')).f, 'utf8');
// Paragraphs of a .docx as "Style|text"
const word = f => execFileSync('python3', ['-I', '-c', 'import docx,sys\nfor p in docx.Document(sys.argv[1]).paragraphs: print(p.style.name+"|"+p.text)', f]).toString().trim().split('\n');
async function pdf(label) {
  await P.evaluate(() => { window.printed = null; });
  await P.click('#inspector [data-quick=pdf]');
  await P.waitForFunction(() => window.printed);
  const f = path.join(OUT, `quick-${label}.pdf`);
  await P.pdf({ path: f, preferCSSPageSize: true, printBackground: true });
  const info = execFileSync('pdfinfo', [f]).toString();
  return { ...(await P.evaluate(() => window.printed)), f, text: execFileSync('pdftotext', ['-layout', f, '-']).toString(), real: +/Pages:\s+(\d+)/.exec(info)[1], size: /Page size:\s+(.*)/.exec(info)[1] };
}

// ---- fiction
const long = '<p>The tide turned under the pilings and the town held its breath.</p>'.repeat(60);
await make(null, 'The Dock at Dawn', `<p>Fog came in, <i>slowly</i>.</p><p>“Not yet,” she said.</p><hr><p>Later, rain.</p>${long}`);
let t = await text();
check(t.startsWith('The Dock at Dawn\n\nFog came in, slowly.\n\n“Not yet,” she said.\n\n⁂\n\nLater, rain.\n\n') && !t.includes('NEIGHBOUR'), 'fiction text: title, paragraphs and scene break, nothing else');
let w = await save('docx');
let ps = word(w.f);
check(w.name === 'the-dock-at-dawn.docx' && ps[0] === 'Chapter Title|The Dock at Dawn' && ps[1] === 'Body First|Fog came in, slowly.' && !ps.join().includes('NEIGHBOUR'), `fiction Word: starts with the title (${ps.slice(0, 2).join(' / ')})`);
let r = await pdf('fiction');
check(r.title === 'the-dock-at-dawn' && r.pages > 1 && r.real === r.pages && r.size.startsWith('612 x 792'), `fiction PDF: ${r.real} letter pages, named after the scene`);
check(r.text.replace(/\s/g, '').includes('Fogcamein,slowly.“Notyet,”shesaid.') && !r.text.includes('NEIGHBOUR') && !r.text.includes('Copyright'), 'fiction PDF: the scene and no front matter');

// ---- the whole project as text keeps breaks inside a scene as well as between scenes
await P.click('#crumbs a >> nth=0');
await P.evaluate(() => { const s = window.carver.store; const p = s.create({ type: 'project', title: 'Salt Road' }); const m = s.create({ type: 'folder', parentId: p.id, role: 'manuscript', title: 'M' }); const f = s.create({ type: 'folder', parentId: m.id, title: 'Chapter One' }); s.create({ type: 'doc', parentId: f.id, title: 'A', content: '<p>One.</p><p>Two.</p><hr><p>Three.</p>' }); s.create({ type: 'doc', parentId: f.id, title: 'B', content: '<p>Four.</p>' }); window.carver.select(p.id); });
await P.click('[data-compile]');
await P.click('input[name=preset][value=reading]');
await P.waitForFunction(() => document.querySelector('[data-export=txt]') && /\d+ pages?/.test(document.querySelector('.cmp-info').textContent));
const [whole] = await Promise.all([P.waitForEvent('download'), P.click('[data-export=txt]')]);
const wholeText = fs.readFileSync(await whole.path(), 'utf8');
check(wholeText.endsWith('One.\nTwo.\n\n⁂\n\nThree.\n\n⁂\n\nFour.\n'), `whole-project text keeps scene breaks (${JSON.stringify(wholeText)})`);
await P.click('#compile [data-c=close]');

// ---- untouched placeholder name isn't printed; unsaved typing is included
await make(null, 'New Scene', '');
await P.click('#page'); await P.keyboard.type('Just typed this.');
const [d] = await Promise.all([P.waitForEvent('download'), P.click('#inspector [data-quick=txt]')]);
check(d.suggestedFilename() === 'the-bell-buoy-new-scene.txt' && fs.readFileSync(await d.path(), 'utf8') === 'Just typed this.\n', 'unnamed scene: no placeholder title, and the last words typed are in it');
ps = word((await save('docx')).f);
check(ps.length === 1 && ps[0].endsWith('|Just typed this.'), 'unnamed scene Word: only the text');

// ---- empty scene
await make(null, 'Blank', '');
await P.click('#inspector [data-quick=docx]');
await P.waitForFunction(() => /nothing written/.test(document.querySelector('#toast').textContent));
check(true, 'empty scene says so instead of making a blank file');

// ---- screenplay
await make('screenplay', 'Harbor Road', '<p class="sp-scene">ext. harbor road - night</p><p class="sp-action">Rain.</p><p class="sp-char">Mara</p><p class="sp-paren">(quietly)</p><p class="sp-dial">They should be <i>back</i>.</p><p class="sp-trans">cut to:</p>');
t = await text();
check(t === 'EXT. HARBOR ROAD - NIGHT\n\nRain.\n\nMARA\n(quietly)\nThey should be back.\n\nCUT TO:\n', 'screenplay text');
ps = word((await save('docx')).f);
check(ps.map(p => p.split('|')[0].replace('Screenplay ', '')).join() === 'Scene Heading,Action,Character,Parenthetical,Dialogue,Transition', 'screenplay Word: every element styled');
r = await pdf('screenplay');
check(r.real === 1 && /EXT\. HARBOR ROAD - NIGHT/.test(r.text) && /\n {15,}MARA/.test(r.text), 'screenplay PDF: one page, indented');

// ---- play and song
await make('play', 'Lamp', '<p class="pl-char">Tom</p><p class="pl-dial">Let them think it.</p><p class="pl-dir">He crosses.</p>');
t = await text();
check(t === 'Lamp\n\nTOM\tLet them think it.\n\t(He crosses.)\n', 'play text');
ps = word((await save('docx')).f);
check(ps.join() === 'Scene Heading|Lamp,Speech|Tom\tLet them think it.,Stage Direction|He crosses.', 'play Word');
r = await pdf('play');
check(r.real === 1 && /TOM\s+Let them think it\./.test(r.text), 'play PDF: name beside the speech');
await make('songs', 'Low Tide Hymn', '<p class="so-sec">Verse</p><p class="so-line">The water goes out</p><p class="so-line"><br></p><p class="so-line">and nothing stays</p>');
t = await text();
check(t === 'Low Tide Hymn\n\n[Verse]\nThe water goes out\n\nand nothing stays\n', 'song text keeps its lines and stanzas');
ps = word((await save('docx')).f);
check(ps[0] === 'Song Title|Low Tide Hymn' && ps.length === 5, 'song Word');
r = await pdf('song');
check(r.real === 1 && r.text.includes('Low Tide Hymn') && r.text.includes('and nothing stays'), 'song PDF');

// ---- a note, from the binder menu
const note = await make('screenplay', 'Mara Lund', '<p><b>Wants:</b> the sea</p>', { role: 'characters', type: 'note' });
await P.evaluate(id => window.carver.select(id), note);
await P.locator(`.row[data-id="${note}"] .more`).click({ force: true });
await P.click('.menu button:has-text("Export…")');
await P.screenshot({ path: `${OUT}/quick-menu.png` });
const [n] = await Promise.all([P.waitForEvent('download'), P.click('.menu button:has-text("Plain text")')]);
check(n.suggestedFilename() === 'mara-lund.txt' && fs.readFileSync(await n.path(), 'utf8') === 'Mara Lund\n\nWants: the sea\n', 'note exports as prose from the binder menu');
check(await P.evaluate(() => { window.dispatchEvent(new Event('afterprint')); return !document.querySelector('#print-root') && document.title === 'Carver'; }), 'printing tidies up after itself');

check(errors.length === 0, 'no page errors' + (errors.length ? ':\n  ' + errors.join('\n  ') : ''));
await browser.close();
server.close();
