// Absolam mode: a pass over the language of a scene. While it is on, typing pauses, words
// with stranger kin get a faint underline, and tapping one offers replacements.
//
// Rules this file keeps:
//  - It starts off, and stays on this device. Nothing about the mode itself is synced.
//  - The page's markup is never touched to draw anything (underlines are CSS highlights), so
//    opening the mode can never look like an edit to the sync engine.
//  - A swap changes one word, is saved through the editor like typing, and only happens if
//    that word is still there: another device may have changed the scene in the meantime.
//  - Each swap is remembered with the scene ({ now, was, pre, post }), so the first word can be
//    put back days later or on another device. Looking never writes; only a swap does.
import { syllables } from './modes.js';

const WORDS = 'carver-words-4'; // cache name; raise it when app/words changes
const HOME = 'https://drovatime.github.io/Absolam/#word-';
const GROUPS = {
  All: null,
  Everyday: [],
  'From the shelves': ['shelf'],
  Archaic: ['archaic', 'obsolete'],
  Poetic: ['poetic'],
  'King James': [],
  Dialect: ['dialect'],
  Rare: ['rare', 'literary'],
};
// A row's fifth value marks a King James word; 2 means it already has the tapped word's tense or number.
const inGroup = (r, g) => g !== 'Everyday' && (!GROUPS[g] || (g === 'King James' ? r[4] > 0 : GROUPS[g].includes(r[1])));
const REGISTER = { shelf: 'from the shelves', archaic: 'archaic', obsolete: 'obsolete', poetic: 'poetic', dialect: 'dialect', rare: 'rare', literary: 'literary' };
const KINDS = { noun: 'Nouns', verb: 'Verbs', adjective: 'Adjectives', adverb: 'Adverbs' };
// Script lines that are labels rather than prose
const LABELS = 'p.sp-scene, p.sp-char, p.sp-trans, p.pl-char, p.pl-scene, p.so-sec';

// ---------------------------------------------------------------- the word list
const files = new Map();
async function grab(name) {
  const url = `words/${name}.json`;
  let cache = null;
  try { cache = await caches.open(WORDS); } catch { /* private window: use the network */ }
  const hit = await cache?.match(url);
  if (hit) return hit.json();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`words: ${res.status}`);
  const copy = res.clone();
  const data = await res.json();
  try { await cache?.put(url, copy); } catch { /* storage full: still works online */ }
  return data;
}
function file(name) {
  if (!files.has(name)) files.set(name, grab(name).catch(e => { files.delete(name); throw e; }));
  return files.get(name);
}
let known = null; // { firsts, keys:Set }
async function openList() {
  if (!known) { const i = await file('index'); known = { firsts: i.firsts, keys: new Set(i.keys.split(' ')), commonFirsts: i.common.firsts, common: new Set(i.common.keys.split(' ')) }; }
  return known;
}
const fileName = i => String(i).padStart(2, '0');
const slot = (firsts, key) => { let a = 0, b = firsts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (firsts[m] <= key) a = m; else b = m - 1; } return fileName(a); };
async function entry(key) { return (await file(slot((await openList()).firsts, key)))[key]; }
// Ordinary synonyms: [{ key, pos, words }]. A word that is also a form of another ("left",
// "building") gets both its own synonyms and its root's.
async function everyday(word) {
  const { common, commonFirsts } = await openList();
  const w = normal(word), roots = [...new Set(forms(w))].filter(f => common.has(f));
  const root = roots.find(f => f !== w);
  const picks = [...new Set([IRR[w] || SINGLE[w] || /(ed|ing|s)$/.test(w) ? root : null, roots.includes(w) ? w : root].filter(Boolean))];
  const out = [];
  for (const key of picks) {
    const e = (await file('c' + slot(commonFirsts, key)))[key];
    for (const [p, pos] of Object.entries(LETTERS)) {
      if (!e[p] || (key !== w && !fits(w, key, pos)) || out.some(o => o.pos === pos)) continue;
      out.push({ key, pos, words: e[p].split(' ') });
    }
  }
  return out;
}
const LETTERS = { v: 'verb', n: 'noun', a: 'adjective', r: 'adverb' };
// Could w be an inflection of key as this part of speech? "walked" is only ever a verb.
const fits = (w, key, pos) => pos === 'verb' ? !SINGLE[w] && !/(er|est)$/.test(w) : pos === 'noun' ? !!SINGLE[w] || (w.endsWith('s') && !IRR[w]) : pos === 'adjective' && /(er|est)$/.test(w);
// Fetch the rest quietly, so the mode also works later without a signal.
async function stockUp() {
  try { for (const k of await caches.keys()) if (k.startsWith('carver-words-') && k !== WORDS) await caches.delete(k); } catch { /* no cache here */ }
  try { const { firsts } = await openList(); for (let i = 0; i < firsts.length; i++) await file(fileName(i)); for (let i = 0; i < known.commonFirsts.length; i++) await file('c' + fileName(i)); } catch { /* next time */ }
}

// ---------------------------------------------------------------- word forms
// base:past,participle (one form when they match)
const VERBS = {}, IRR = {}, PLURALS = {}, SINGLE = {};
('see:saw,seen|say:said|go:went,gone|take:took,taken|come:came,come|give:gave,given|get:got,gotten|make:made|know:knew,known|think:thought|tell:told|find:found|leave:left|feel:felt|bring:brought|begin:began,begun|keep:kept|hold:held|write:wrote,written|stand:stood|hear:heard|run:ran,run|sit:sat|speak:spoke,spoken|lead:led|grow:grew,grown|lose:lost|fall:fell,fallen|send:sent|build:built|draw:drew,drawn|break:broke,broken|rise:rose,risen|drive:drove,driven|buy:bought|wear:wore,worn|choose:chose,chosen|seek:sought|throw:threw,thrown|catch:caught|deal:dealt|win:won|forget:forgot,forgotten|sleep:slept|sing:sang,sung|drink:drank,drunk|ride:rode,ridden|fly:flew,flown|swim:swam,swum|strike:struck|slay:slew,slain|weep:wept|creep:crept|cling:clung|fling:flung|swing:swung|sling:slung|wring:wrung|sting:stung|stride:strode,stridden|strive:strove,striven|tread:trod,trodden|weave:wove,woven|steal:stole,stolen|freeze:froze,frozen|shrink:shrank,shrunk|sink:sank,sunk|stink:stank,stunk|spring:sprang,sprung|swear:swore,sworn|tear:tore,torn|hide:hid,hidden|bite:bit,bitten|blow:blew,blown|shake:shook,shaken|bind:bound|grind:ground|bend:bent|flee:fled|kneel:knelt|dwell:dwelt|teach:taught|fight:fought|hang:hung|dig:dug|slink:slunk|spin:spun|burn:burned,burnt'
  + '|lay:laid|pay:paid|meet:met|shoot:shot|light:lit|feed:fed|breed:bred|bleed:bled|speed:sped|spend:spent|lend:lent|mean:meant|sell:sold|stick:stuck|leap:leapt|beat:beat,beaten|become:became,become|overcome:overcame,overcome|understand:understood|withstand:withstood|undergo:underwent,undergone|undertake:undertook,undertaken|overtake:overtook,overtaken|mistake:mistook,mistaken|forgive:forgave,forgiven|forbid:forbade,forbidden|foresee:foresaw,foreseen|foretell:foretold|show:showed,shown|string:strung|shine:shone|lie:lay,lain|bear:bore,borne|wake:woke,woken|awake:awoke,awoken|wind:wound|sweep:swept|slide:slid|spit:spat|arise:arose,arisen|behold:beheld|withhold:withheld|withdraw:withdrew,withdrawn|uphold:upheld|rebuild:rebuilt|repay:repaid|overthrow:overthrew,overthrown|override:overrode,overridden|oversee:oversaw,overseen|overhear:overheard|mislead:misled|partake:partook,partaken|forsake:forsook,forsaken|beget:begot,begotten|bereave:bereft|rend:rent|cleave:cleft'
  + '|set:set|put:put|cut:cut|let:let|hit:hit|shut:shut|cast:cast|spread:spread|burst:burst|hurt:hurt|cost:cost|quit:quit|split:split|shed:shed|thrust:thrust|bid:bid|rid:rid|read:read|forecast:forecast|upset:upset|broadcast:broadcast')
  .split('|').forEach(r => { const [v, f] = r.split(':'); const [past, part = past] = f.split(','); VERBS[v] = [past, part]; for (const x of [past, part]) if (x !== v) IRR[x] ||= v; });
'man:men|woman:women|child:children|foot:feet|tooth:teeth|goose:geese|mouse:mice|person:people|wife:wives|life:lives|knife:knives|leaf:leaves|half:halves|self:selves|shelf:shelves|thief:thieves|loaf:loaves|wolf:wolves|calf:calves|ox:oxen'
  .split('|').forEach(r => { const [n, p] = r.split(':'); PLURALS[n] = p; SINGLE[p] = n; });
const FINAL_STRESS = new Set('admit commit omit permit submit transmit emit remit prefer refer defer confer infer transfer occur recur incur regret forget begin control compel expel repel propel rebel excel patrol acquit equip abhor deter allot abet'.split(' '));
const plural = n => PLURALS[n] || (/[a-z]{2}man$/.test(n) && !/^(human|german|roman|shaman)$/.test(n) ? n.slice(0, -3) + 'men' : esForm(n));
const esForm = w => /(s|x|z|ch|sh)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : /^(go|do|undergo|forego|echo|hero|potato|tomato|veto|torpedo|embargo|cargo|mosquito)$/.test(w) ? w + 'es' : w + 's';
const double = w => FINAL_STRESS.has(w) || /^(qu|[^aeiou])*[aeiou][^aeiouwxy]$/.test(w) ? w + w.at(-1) : w;
const pastForm = (v, part) => VERBS[v]?.[part ? 1 : 0] || (v.endsWith('e') ? v + 'd' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ied' : double(v) + 'ed');
const ingForm = v => (/ie$/.test(v) ? v.slice(0, -2) + 'y' : /[^eoy]e$/.test(v) ? v.slice(0, -1) : double(v)) + 'ing';
const compare = (a, end) => /^[^aeiouy]*[aeiouy]+[^aeiouy]*e?$/.test(a) && a.length < 7 ? (a.endsWith('e') ? a.slice(0, -1) : /[^aeiou]y$/.test(a) ? a.slice(0, -1) + 'i' : double(a)) + end
  : /^[^aeiouy]*[aeiou]+[^aeiouy]+y$/.test(a) ? a.slice(0, -1) + 'i' + end : (end === 'er' ? 'more ' : 'most ') + a;
// "had walked", "was taken": the word after these is a participle, not a past tense
const AUX = /(?:^|[^\p{L}])(?:have|has|had|having|be|been|being|is|are|was|were|am|get|gets|got|[\p{L}]+['’](?:ve|d|re|s))(?:\s+(?:not|never|ever|just|already|almost|often|only|also|been|being|\p{L}+ly))*\s+$/iu;

function* forms(w) {
  yield w;
  if (IRR[w]) yield IRR[w];
  if (SINGLE[w]) yield SINGLE[w];
  if (w.endsWith("'s")) return;
  w = w.replace(/in'$/, 'ing');
  for (const x of ['ed', 'ing', 'es', 's', 'd', 'est', 'er']) {
    if (!w.endsWith(x) || w.length <= x.length + 2) continue;
    const s = w.slice(0, -x.length);
    yield s;
    yield s + 'e';
    if (/([^aeiou])\1$/.test(s)) yield s.slice(0, -1);
    if (s.endsWith('i')) yield s.slice(0, -1) + 'y';
  }
}
const STOP = new Set("the a an and or but if of to in on at by for from with as is are was were be been being am it its he she they we you i him her them us me his hers their our your my that this these those there here not no so do does did had has have having will would could should can may might must shall than then when where who whom which what why how all any some one two up out into over under again very just also only don't didn't wasn't isn't can't couldn't wouldn't won't it's i'm he'd she'd they'd he's she's that's there's".split(' '));
const normal = s => s.toLowerCase().replace(/[’‘]/g, "'");
function keyFor(word) {
  const w = normal(word);
  if (w.length < 3 || STOP.has(w) || !known) return null;
  let first = null;
  for (const f of forms(w)) {
    if (!known.keys.has(f)) continue;
    // "walked" has a few kin of its own; "walk" has many. An inflected word goes to its root.
    if (f !== w) return f;
    first = f;
    if (!IRR[w] && !/(ed|ing)$/.test(w)) return f;
  }
  return first;
}

// Give the new word the ending and capitals the old one wore.
export function dress(neu, was, key, pos, participle = false) {
  const w = normal(was);
  let out = neu;
  if (w !== key) {
    if (pos === 'verb') {
      const mine = VERBS[key];
      if (w.endsWith('ing')) out = ingForm(neu);
      else if (IRR[w] === key || w.endsWith('ed')) out = pastForm(neu, mine && mine[0] !== mine[1] ? w === mine[1] : participle);
      else if (w.endsWith('s')) out = esForm(neu);
    } else if (pos === 'noun') {
      if (SINGLE[w] === key || w.endsWith('s')) out = plural(neu);
    } else if (pos === 'adjective') {
      if (w.endsWith('est')) out = compare(neu, 'est');
      else if (w.endsWith('er')) out = compare(neu, 'er');
    }
  }
  const letters = was.replace(/[^\p{L}]/gu, '');
  if (letters.length > 1 && letters === letters.toUpperCase()) return out.toUpperCase();
  if (/^\p{Lu}/u.test(was)) return out[0].toUpperCase() + out.slice(1);
  return out;
}

// ---------------------------------------------------------------- the mode
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const button = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
const WORD = /\p{L}+(?:[’'‘]\p{L}+)*/gu;
const canPaint = typeof Highlight === 'function' && !!globalThis.CSS?.highlights;

export function createAbsolam({ app, before, toast, onLeave, onEnter }) {
  let on = false, page = null, editor = null, mode = null;
  let watcher = null, markT = null, asked = 0;
  let target = null; // { node, start, word, key }
  let swaps = 0;
  const undo = []; // { before, after, swaps }: the page either side of each swap, and the memory before it
  let scene = null; // { swaps(), keep(list), snapshot() }: this scene's memory, kept by the app
  const kept = new Set(); // scenes already snapshotted in this pass

  const bar = el('section'); bar.id = 'absolam'; bar.hidden = true; bar.setAttribute('aria-label', 'Absolam mode');
  const head = el('div', 'abs-head'), hint = el('span', 'abs-hint'), body = el('div', 'abs-body');
  const undoBtn = button('Undo', 'btn ghost small', () => takeBack());
  head.append(hint, undoBtn, button('Done', 'btn small', () => set(false)));
  bar.append(head, body);
  before.before(bar);

  function paint(name, ranges) {
    if (!canPaint) return;
    if (ranges?.length) CSS.highlights.set(name, new Highlight(...ranges)); else CSS.highlights.delete(name);
  }
  const rangeOf = (node, start, len) => { const r = document.createRange(); r.setStart(node, start); r.setEnd(node, start + len); return r; };
  const alive = t => t && t.node.isConnected && page?.contains(t.node) && t.node.data.slice(t.start, t.start + t.word.length) === t.word;

  // ---- remembering what each swapped word used to be
  const REACH = 24, MEMORY = 300;
  // The words either side, to tell a swapped "gloaming" from one that was always there.
  function around(node, start, len) {
    let block = node;
    while (block.parentNode !== page) block = block.parentNode;
    const r = document.createRange();
    r.setStart(block, 0); r.setEnd(node, start);
    const pre = r.toString();
    r.setStart(node, start + len); r.setEnd(block, block.nodeType === 3 ? block.data.length : block.childNodes.length);
    return { pre: pre.slice(-REACH), post: r.toString().slice(0, REACH) };
  }
  function likeness(a, b) {
    let i = 0, j = 0;
    while (i < Math.min(a.pre.length, b.pre.length) && a.pre.at(-1 - i) === b.pre.at(-1 - i)) i++;
    while (j < Math.min(a.post.length, b.post.length) && a.post[j] === b.post[j]) j++;
    return a.pre === b.pre && a.post === b.post ? Infinity : Math.max(i, j);
  }
  const countOf = word => [...page.textContent.matchAll(WORD)].filter(m => normal(m[0]) === word).length;
  // The remembered swap behind this word, if there is one. The sentence around it may have been
  // edited since, so a word that appears no more often than it was swapped in also counts.
  function recall(t, list = scene?.swaps() || []) {
    const word = normal(t.word), same = list.filter(s => normal(s.now) === word);
    if (!same.length) return null;
    const here = around(t.node, t.start, t.word.length);
    const [best, score] = same.map(s => [s, likeness(s, here)]).sort((a, b) => b[1] - a[1])[0];
    return score >= 6 || countOf(word) <= same.length ? best : null;
  }

  function idle() {
    target = null;
    body.replaceChildren();
    bar.classList.remove('open');
    hint.textContent = !known ? 'Fetching the word list…' : 'Tap any word';
    paint('absolam-pick');
    undoBtn.disabled = !canUndo();
  }

  function mark() {
    clearTimeout(markT);
    if (!on || !page || !known || !canPaint) return;
    const ranges = [], swapped = [], list = scene?.swaps() || [], news = new Set(list.map(s => normal(s.now)));
    const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      if (n.parentElement.closest(LABELS)) continue;
      for (const m of n.data.matchAll(WORD)) {
        if (news.has(normal(m[0])) && recall({ node: n, start: m.index, word: m[0] }, list)) { swapped.push(rangeOf(n, m.index, m[0].length)); continue; }
        // A capital in mid-sentence is most likely a name.
        if (/^\p{Lu}\p{Ll}/u.test(m[0]) && /[\p{L}\p{N},;][ \u00a0]$/u.test(n.data.slice(0, m.index))) continue;
        if (keyFor(m[0])) ranges.push(rangeOf(n, m.index, m[0].length));
      }
    }
    paint('absolam', ranges);
    paint('absolam-swapped', swapped);
  }

  // The scene changed under us (a swap, or fresh text from another device).
  function changed() {
    clearTimeout(markT);
    markT = setTimeout(() => {
      if (target && !alive(target)) { idle(); hint.textContent = 'The scene was updated. Tap a word'; }
      undoBtn.disabled = !canUndo();
      mark();
    }, 60);
  }

  function wordAt(x, y) {
    const r = document.caretPositionFromPoint?.(x, y) ?? document.caretRangeFromPoint?.(x, y);
    const node = r?.offsetNode ?? r?.startContainer, at = r?.offset ?? r?.startOffset;
    if (node?.nodeType !== 3 || !page.contains(node) || node.parentElement.closest(LABELS)) return null;
    for (const m of node.data.matchAll(WORD)) {
      if (at < m.index || at > m.index + m[0].length) continue;
      // The browser snaps a tap in the margin to the nearest letter; only count real hits.
      const hit = [...rangeOf(node, m.index, m[0].length).getClientRects()].some(b => x > b.left - 6 && x < b.right + 6 && y > b.top - 8 && y < b.bottom + 8);
      if (hit) return { node, start: m.index, word: m[0] };
    }
    return null;
  }

  async function onTap(e) {
    if (!on || !getSelection().isCollapsed) return;
    const t = wordAt(e.clientX, e.clientY);
    if (!t) return idle();
    const me = ++asked;
    target = t;
    paint('absolam-pick', [rangeOf(t.node, t.start, t.word.length)]);
    hint.textContent = `“${t.word}”`;
    try {
      await openList();
      const old = recall(t)?.was;
      const key = keyFor(old || t.word);
      const rows = key ? [...await entry(key)] : null;
      // struck: words that are already in its tense go first, then those of its root
      const plain = normal(old || t.word);
      if (key && key !== plain && known.keys.has(plain)) rows.unshift(...(await entry(plain)).filter(r => r[4] === 2 && !rows.some(x => x[0] === r[0])));
      const usual = await everyday(old || t.word);
      if (me !== asked || !on) return;
      if (!alive(t)) return idle();
      offer(t, key, rows || [], usual, old);
    } catch {
      if (me !== asked || !on) return;
      body.replaceChildren(el('p', 'abs-none', 'The word list isn’t on this device yet, and there’s no connection.'));
      bar.classList.add('open');
    }
  }

  function offer(t, key, rows, usual, old) {
    const from = old || t.word, FIRST = 8;
    const participle = AUX.test(t.node.data.slice(0, t.start));
    let group = rows.length ? 'All' : 'Everyday', kind = null, all = rows.length <= FIRST + 2;
    const plain = el('div', 'abs-plain');
    const list = el('ul', 'abs-list'), chips = el('div', 'abs-chips');
    const groups = Object.keys(GROUPS).filter(g => g === 'All' ? rows.length : g === 'Everyday' ? usual.length : rows.some(r => inGroup(r, g)));
    const kinds = Object.keys(KINDS).filter(k => rows.some(r => r[3] === k) || usual.some(u => u.pos === k));
    const shown = r => inGroup(r, group) && (!kind || r[3] === kind);
    const chip = (text, lit, fn) => { const b = button(text, lit ? 'on' : '', () => { fn(); draw(); }); b.setAttribute('aria-pressed', lit); return b; };
    // Ordinary synonyms need no definitions, so they sit close together as buttons.
    const drawPlain = (common, more, above) => {
      plain.replaceChildren();
      if (more) plain.append(button(`${more} more stranger words`, 'btn ghost small abs-all', () => { all = true; draw(); }));
      if (!common.length) return;
      plain.append(el('h3', '', 'Everyday words'));
      const single = common.length === 1;
      for (const u of common) {
        const row = el('div', 'abs-words'), seen = new Set([normal(t.word)]);
        for (const w of u.words) {
          if (above.includes(w)) continue;
          const neu = dress(w, from, u.key, u.pos, participle);
          if (seen.has(normal(neu))) continue;
          seen.add(normal(neu));
          const b = button(neu, '', () => swap(neu));
          if (mode === 'songs') b.append(el('small', '', ` ${syllables(neu)}`));
          row.append(b);
        }
        plain.append(el('h4', '', single ? u.pos : `as ${/^a/.test(u.pos) ? 'an' : 'a'} ${u.pos}`), row);
      }
    };
    const draw = () => {
      const x = chips.scrollLeft;
      chips.replaceChildren(
        ...(groups.length > 1 ? groups.map(g => chip(g, g === group, () => { group = g; })) : []),
        ...(kinds.length > 1 ? kinds.map(k => chip(KINDS[k], k === kind, () => { kind = kind === k ? null : k; })) : []));
      const hits = rows.filter(shown), common = group === 'All' || group === 'Everyday' ? usual.filter(u => !kind || u.pos === kind) : [];
      const cut = group === 'All' && !all && common.length ? hits.slice(0, FIRST) : hits;
      drawPlain(common, hits.length - cut.length, cut.map(h => h[0]));
      if (!hits.length) list.replaceChildren(...(common.length ? [] : [el('li', 'abs-none', 'None of that kind.')]));
      else list.replaceChildren(...cut.map(([w, reg, gloss, pos, bible]) => {
        const neu = dress(w, from, bible === 2 ? normal(from) : key, pos, participle);
        const li = el('li'), b = button('', 'abs-pick', () => swap(neu));
        b.append(el('b', '', neu), el('em', '', `${REGISTER[reg] || reg} ${pos}${bible ? ', King James' : ''}${mode === 'songs' ? ` · ${syllables(neu)} syl.` : ''}`), el('span', '', gloss));
        const more = el('a', 'abs-more', 'More');
        more.href = HOME + encodeURIComponent(w); more.target = '_blank'; more.rel = 'noopener';
        more.setAttribute('aria-label', `${w} in Absolam`);
        li.append(b, more);
        return li;
      }));
      chips.scrollLeft = x;
    };
    draw();
    body.replaceChildren();
    if (old) body.append(button(`Put back “${old}”`, 'btn ghost small abs-back', () => swap(old)));
    if (rows.length || usual.length) body.append(chips, list, plain);
    else if (!old) body.append(el('p', 'abs-none', 'Nothing for this one.'));
    if (mode === 'songs') hint.textContent = `“${t.word}” · ${syllables(t.word)} syl.`;
    bar.classList.add('open');
    body.scrollTop = 0;
    // The panel takes room from the page; keep the tapped word in view.
    requestAnimationFrame(() => {
      const box = page?.closest('.scroller')?.getBoundingClientRect();
      if (!box || !alive(t)) return;
      const r = rangeOf(t.node, t.start, t.word.length).getBoundingClientRect();
      if (r.bottom > box.bottom - 12 || r.top < box.top + 8) page.closest('.scroller').scrollBy({ top: r.top - box.top - box.height * 0.4 });
    });
  }

  function swap(neu) {
    const t = target;
    if (!alive(t)) { idle(); toast('That word changed on another device. Tap it again.'); return; }
    editor.flush();
    if (!kept.has(scene.id)) { kept.add(scene.id); scene.snapshot(); } // the scene as it was before this pass
    const list = scene.swaps(), record = recall(t, list);
    const before = page.innerHTML;
    const lead = t.node.data.slice(0, t.start).match(/(?:^|\s)(an?)\s$/i)?.[1];
    t.node.replaceData(t.start, t.word.length, neu);
    if (mode) editor.mode?.decorate();
    undo.push({ before, after: page.innerHTML, swaps: list });
    if (undo.length > 50) undo.shift();
    swaps++;
    const first = record?.was || t.word, rest = list.filter(s => s !== record);
    if (normal(neu) !== normal(first)) rest.push({ now: neu, was: first, ...around(t.node, t.start, neu.length) });
    scene.keep(rest.slice(-MEMORY));
    editor.flush(); // saved on this device now, and synced on the usual schedule
    idle();
    hint.textContent = `${t.word} → ${neu}`;
    const vowel = /^[aeiou]/i.test(neu);
    if (lead && vowel !== (lead.length === 2)) toast(`Check the “${lead}” before “${neu}”.`);
    mark();
  }

  const canUndo = () => !!page && undo.length > 0 && page.innerHTML === undo.at(-1).after;
  function takeBack() {
    if (!canUndo()) return false;
    const sc = page.closest('.scroller'), top = sc?.scrollTop;
    // While writing, keep the caret where it was rather than dropping it at the top.
    const sel = getSelection(), typing = !on && page.contains(sel.anchorNode);
    let at = 0;
    if (typing) { const r = document.createRange(); r.setStart(page, 0); r.setEnd(sel.anchorNode, sel.anchorOffset); at = r.toString().length; }
    const last = undo.pop();
    page.innerHTML = last.before;
    scene.keep(last.swaps);
    if (typing) {
      const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
      let n = walk.nextNode();
      while (n && at > n.data.length) { at -= n.data.length; const next = walk.nextNode(); if (!next) { at = n.data.length; break; } n = next; }
      if (n) sel.collapse(n, Math.min(at, n.data.length));
    }
    if (sc) sc.scrollTop = top;
    editor.flush();
    if (on) { idle(); mark(); }
    return true;
  }

  function lock() {
    page.blur();
    getSelection().removeAllRanges();
    page.contentEditable = 'false';
    page.addEventListener('click', onTap);
    watcher = new MutationObserver(changed);
    watcher.observe(page, { childList: true, characterData: true, subtree: true });
  }
  function release() {
    clearTimeout(markT);
    asked++;
    watcher?.disconnect(); watcher = null;
    paint('absolam'); paint('absolam-swapped'); paint('absolam-pick');
    if (!page) return;
    page.removeEventListener('click', onTap);
    // The browser's own undo history remembers positions from before the swaps. Fresh nodes
    // retire it, so an old undo can't land in the wrong place.
    if (swaps) { const h = page.innerHTML; page.innerHTML = h; swaps = 0; }
    page.contentEditable = 'true';
  }

  async function set(want) {
    if (want === on) return;
    on = want;
    app.classList.toggle('absolam', on);
    if (!on) {
      release();
      bar.hidden = true;
      idle();
      onLeave?.();
      return;
    }
    editor?.flush();
    kept.clear();
    if (page) lock();
    bar.hidden = !page;
    idle();
    onEnter?.();
    try {
      await openList();
      if (!on) return;
      if (!target) idle();
      mark();
      stockUp();
    } catch {
      if (on) hint.textContent = 'The word list needs a connection the first time';
    }
  }

  return {
    get on() { return on; },
    toggle: () => set(!on),
    leave: () => set(false),
    canUndo, takeBack,
    // Escape closes the suggestions first, then the mode.
    escape() { if (!on) return false; if (target) idle(); else set(false); return true; },
    // Called whenever a scene opens; the mode carries across scenes until switched off.
    attach(p, ed, m, memory) {
      page = p; editor = ed; mode = m; scene = memory; undo.length = 0; swaps = 0;
      if (on) { lock(); bar.hidden = false; idle(); mark(); }
    },
    detach() {
      if (page && on) release();
      page = editor = mode = scene = null; undo.length = 0; swaps = 0;
      bar.hidden = true;
    },
  };
}
