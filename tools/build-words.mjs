// Rebuilds app/words/ (Absolam mode's thesaurus) from a checkout of the Absolam app.
//   python3 ../Absolam/tools/build.py && node tools/build-words.mjs ../Absolam
// NN.json holds the stranger words with meanings; cNN.json the everyday synonyms by part of speech.
// After a rebuild, raise WORDS in app/js/absolam.js so devices fetch the new list.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const from = path.join(process.argv[2] || '../Absolam', 'docs/data/w');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app/words');
const all = {};
for (const f of fs.readdirSync(from).sort()) Object.assign(all, JSON.parse(fs.readFileSync(path.join(from, f), 'utf8')));
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
// Webster's 1913 leaves some etymology and typewriter dashes in its definitions.
const tidy = g => g.replace(/^, a\. (?=Etym)/, '').replace(/ *Etym: *\[[^\]]*(\]|$) */g, ' ').replace(' nimus furandi (Law), intention of stealing.', '').replace(/ *-- */g, ' — ').trim();
for (const rows of Object.values(all)) for (const r of rows) r[2] = tidy(r[2]);
const everyday = JSON.parse(fs.readFileSync(path.join(process.argv[2] || '../Absolam', '.cache/everyday.json'), 'utf8'));
function split(data, prefix) {
  const keys = Object.keys(data).sort(), firsts = [];
  let cur = {}, size = 0;
  const write = () => fs.writeFileSync(path.join(out, `${prefix}${String(firsts.length - 1).padStart(2, '0')}.json`), JSON.stringify(cur));
  for (const k of keys) {
    const s = JSON.stringify(data[k]).length;
    if (size && size + s > 280000) { write(); cur = {}; size = 0; }
    if (!size) firsts.push(k);
    cur[k] = data[k]; size += s;
  }
  write();
  console.log(`${keys.length} words in ${firsts.length} files`);
  return { firsts, keys: keys.join(' ') };
}
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ ...split(all, ''), common: split(everyday, 'c') }));
