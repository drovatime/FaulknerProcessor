// Writing modes for non-fiction project types. Fiction never loads any of this behaviour:
// a mode is attached only to documents inside a screenplay, stage play or songs project.
//
// Each line of a script is a <p> carrying one element class (e.g. sp-dial). Enter and Tab
// move between elements the way dedicated script software does; a toolbar offers the same
// choices for touch screens that have no Tab key.

export const MODES = {
  screenplay: {
    label: 'Screenplay',
    start: 'sp-scene',
    def: 'sp-action',
    elements: [
      ['sp-scene', 'Scene heading', 'Scene'],
      ['sp-action', 'Action', 'Action'],
      ['sp-char', 'Character', 'Character'],
      ['sp-paren', 'Parenthetical', '( )'],
      ['sp-dial', 'Dialogue', 'Dialogue'],
      ['sp-trans', 'Transition', 'Transition'],
    ],
    next: { 'sp-scene': 'sp-action', 'sp-action': 'sp-action', 'sp-char': 'sp-dial', 'sp-paren': 'sp-dial', 'sp-dial': 'sp-action', 'sp-trans': 'sp-scene' },
    tab: { 'sp-action': 'sp-char', 'sp-char': 'sp-trans', 'sp-trans': 'sp-scene', 'sp-scene': 'sp-action', 'sp-dial': 'sp-paren', 'sp-paren': 'sp-dial' },
    names: 'sp-char',
  },
  play: {
    label: 'Stage play',
    start: 'pl-char',
    def: 'pl-dial',
    elements: [
      ['pl-scene', 'Act or scene heading', 'Heading'],
      ['pl-char', 'Character', 'Character'],
      ['pl-dial', 'Speech', 'Speech'],
      ['pl-dir', 'Stage direction', 'Direction'],
    ],
    next: { 'pl-scene': 'pl-dir', 'pl-char': 'pl-dial', 'pl-dial': 'pl-char', 'pl-dir': 'pl-char' },
    tab: { 'pl-char': 'pl-dial', 'pl-dial': 'pl-dir', 'pl-dir': 'pl-scene', 'pl-scene': 'pl-char' },
    names: 'pl-char',
  },
  songs: {
    label: 'Songs & poetry',
    start: 'so-line',
    def: 'so-line',
    elements: [
      ['so-sec', 'Section label (Verse, Chorus…)', 'Section'],
      ['so-line', 'Line', 'Line'],
    ],
    next: { 'so-sec': 'so-line', 'so-line': 'so-line' },
    tab: { 'so-line': 'so-sec', 'so-sec': 'so-line' },
    sections: ['Intro', 'Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Outro'],
  },
};

const SCENE_RE = /^(int|ext|est|i\/e|int\.?\/ext)[.\s]/i;
const CLASS_RE = /^(sp|pl|so)-[a-z]+$/;
export const isModeClass = c => CLASS_RE.test(c);

// A rough English syllable count, good enough for meter and for fitting words to a melody.
export function syllables(text) {
  let n = 0;
  for (let w of text.toLowerCase().match(/[a-z']+/g) || []) {
    w = w.replace(/'/g, '');
    if (!w) continue;
    if (w.length <= 3) { n += 1; continue; }
    w = w.replace(/(?:[^laeiouy]es|[^laeiouydt]ed|[^laeiouy]e)$/, '').replace(/^y/, '');
    const m = w.match(/[aeiouy]{1,2}/g);
    n += m ? m.length : 1;
  }
  return n;
}

export function attachMode(page, name, { names = () => [], changed = () => {}, onKey = () => {} } = {}) {
  const M = MODES[name];
  const classes = new Set(M.elements.map(e => e[0]));
  let bubble = null, suggestion = null;

  const blockOf = node => {
    while (node && node !== page) {
      if (node.parentNode === page && node.nodeType === 1) return node;
      node = node.parentNode;
    }
    return null;
  };
  const currentBlock = () => {
    const sel = getSelection();
    return sel.rangeCount && page.contains(sel.anchorNode) ? blockOf(sel.anchorNode) : null;
  };
  const elementOf = b => (b ? [...b.classList].find(c => classes.has(c)) || null : null);
  const setElement = (b, cls) => {
    for (const c of [...b.classList]) if (isModeClass(c)) b.classList.remove(c);
    b.classList.add(cls);
  };
  const caretTo = (node, atEnd = false) => {
    const r = document.createRange();
    r.selectNodeContents(node);
    r.collapse(!atEnd);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  };
  const ensureBr = b => { if (!b.textContent && !b.querySelector('br')) b.appendChild(document.createElement('br')); };

  function normalizeBlocks() {
    const ps = [...page.children].filter(c => c.tagName === 'P');
    const empty = ps.length === 1 && !ps[0].textContent.trim();
    for (const p of ps) {
      if (!elementOf(p)) setElement(p, empty ? M.start : M.def);
      for (const c of [...p.classList]) if (!classes.has(c)) p.classList.remove(c);
    }
  }

  function decorate(only) {
    if (name !== 'songs') return;
    for (const p of only ? [only] : page.querySelectorAll('p.so-line')) {
      if (!p.classList.contains('so-line')) { delete p.dataset.syl; continue; }
      const n = syllables(p.textContent);
      if (n) p.dataset.syl = n; else delete p.dataset.syl;
    }
  }

  // ---- character-name suggestions (screenplay & play)
  function hideBubble() { bubble?.remove(); bubble = null; suggestion = null; }
  function suggest() {
    if (!M.names) return;
    const b = currentBlock();
    if (!b || elementOf(b) !== M.names) return hideBubble();
    const typed = b.textContent.trim().toUpperCase();
    if (!typed) return hideBubble();
    // Names already used on this page (even if not yet saved) plus names from the rest of the project.
    const live = [...page.querySelectorAll(`p.${M.names}`)].filter(p => p !== b).map(p => p.textContent.trim().toUpperCase().replace(/\s*\(.*\)\s*$/, '')).filter(Boolean);
    const match = [...new Set([...live.reverse(), ...names()])].find(n => n.startsWith(typed) && n !== typed);
    if (!match) return hideBubble();
    suggestion = { block: b, name: match };
    if (!bubble) {
      bubble = document.createElement('div');
      bubble.className = 'char-suggest';
      bubble.addEventListener('mousedown', e => { e.preventDefault(); accept(); });
      page.parentElement.appendChild(bubble);
    }
    bubble.innerHTML = `<b>${match.slice(0, typed.length).replace(/[<&]/g, '')}</b>${match.slice(typed.length).replace(/[<&]/g, '')} <em>Tab ↹</em>`;
    bubble.style.top = `${b.offsetTop + b.offsetHeight + 2}px`;
    bubble.style.left = `${b.offsetLeft + parseFloat(getComputedStyle(b).paddingLeft || 0)}px`;
  }
  function accept() {
    if (!suggestion) return false;
    const { block, name: n } = suggestion;
    block.textContent = n;
    caretTo(block, true);
    hideBubble();
    changed();
    return true;
  }

  // Enter: split the line and move to the natural next element.
  function enter(e) {
    const b = currentBlock();
    if (!b || b.tagName !== 'P') return false;
    e.preventDefault();
    onKey('enter');
    if (suggestion && suggestion.block === b) accept();
    let cls = elementOf(b) || M.def;
    const text = b.textContent;
    if (name === 'songs' && /^\[(.+)\]$/.test(text.trim())) {
      b.textContent = text.trim().slice(1, -1);
      setElement(b, 'so-sec');
      caretTo(b, true);
      cls = 'so-sec';
    }
    if (name === 'screenplay' && cls === 'sp-action' && SCENE_RE.test(text)) { setElement(b, 'sp-scene'); cls = 'sp-scene'; }
    // Enter on an empty script line falls back to the everyday element instead of stacking blanks.
    if (!text.trim() && name !== 'songs' && cls !== M.def) {
      setElement(b, M.def);
      hideBubble();
      changed();
      return true;
    }
    const sel = getSelection();
    const r = sel.getRangeAt(0);
    if (!r.collapsed) r.deleteContents();
    const tail = document.createRange();
    tail.setStart(r.startContainer, r.startOffset);
    tail.setEnd(b, b.childNodes.length);
    const frag = tail.extractContents();
    const p = document.createElement('p');
    p.appendChild(frag);
    p.querySelectorAll('br').forEach(br => { if (p.textContent) br.remove(); });
    setElement(p, p.textContent.trim() ? cls : (M.next[cls] || M.def));
    ensureBr(b);
    ensureBr(p);
    b.after(p);
    caretTo(p);
    decorate(b);
    decorate(p);
    hideBubble();
    changed();
    return true;
  }

  function keydown(e) {
    if (e.key === 'Escape' && bubble) { hideBubble(); return true; }
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return false;
    e.preventDefault();
    if (!e.shiftKey && accept()) return true;
    const b = currentBlock();
    if (!b) return true;
    const cur = elementOf(b) || M.def;
    let to;
    if (e.shiftKey) {
      const order = M.elements.map(x => x[0]);
      to = order[(order.indexOf(cur) - 1 + order.length) % order.length];
    } else to = M.tab[cur] || M.def;
    setElement(b, to);
    decorate(b);
    changed();
    return true;
  }

  function setCurrent(cls) {
    const b = currentBlock() || page.lastElementChild;
    if (!b) return;
    setElement(b, cls);
    decorate(b);
    caretTo(b, true);
    changed();
  }

  // Songs: drop in a section label (Verse, Chorus…) and continue on a fresh line beneath it.
  function insertSection(label) {
    let b = currentBlock() || page.lastElementChild;
    if (!b) return;
    if (b.textContent.trim()) {
      const p = document.createElement('p');
      b.after(p);
      b = p;
    }
    setElement(b, 'so-sec');
    b.textContent = label;
    const line = document.createElement('p');
    setElement(line, 'so-line');
    ensureBr(line);
    b.after(line);
    caretTo(line);
    changed();
  }

  return {
    elements: M.elements,
    sections: M.sections || [],
    enter, keydown, normalizeBlocks, decorate, setCurrent, insertSection,
    current: () => elementOf(currentBlock()),
    afterInput() { decorate(currentBlock()); suggest(); },
    destroy: hideBubble,
  };
}

// Character names used anywhere in a project's script, most frequent first.
export function collectNames(docs, cls) {
  const count = new Map();
  const div = document.createElement('div');
  for (const d of docs) {
    if (!d.content || !d.content.includes(cls)) continue;
    div.innerHTML = d.content;
    for (const p of div.querySelectorAll(`p.${cls}`)) {
      const n = p.textContent.trim().toUpperCase().replace(/\s*\(.*\)\s*$/, '');
      if (n) count.set(n, (count.get(n) || 0) + 1);
    }
  }
  return [...count].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

// ---- Fountain (the plain-text screenplay format used by Highland, WriterSolo, Final Draft…)
const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inlineFountain = s => escapeHtml(s)
  .replace(/\*\*\*(.+?)\*\*\*/g, '<b><i>$1</i></b>')
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/\*(.+?)\*/g, '<i>$1</i>')
  .replace(/_(.+?)_/g, '<u>$1</u>');

export function fountainToHtml(text) {
  let lines = text.replace(/\r\n?/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\[\[[\s\S]*?\]\]/g, '').split('\n');
  // Skip a title page (Key: value lines at the very top).
  if (/^[A-Za-z ]+:/.test(lines[0] || '')) {
    const end = lines.findIndex(l => !l.trim());
    lines = end === -1 ? [] : lines.slice(end + 1);
  }
  const out = [];
  const p = (cls, s) => out.push(`<p class="${cls}">${inlineFountain(s) || '<br>'}</p>`);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    const prevBlank = i === 0 || !lines[i - 1].trim();
    const nextLine = (lines[i + 1] || '').trim();
    if (!line) continue;
    if (/^={3,}$/.test(line) || /^#/.test(line) || /^=/.test(line)) continue; // page breaks, sections, synopses
    if (prevBlank && (line.startsWith('.') && !line.startsWith('..') ? true : SCENE_RE.test(line))) { p('sp-scene', line.replace(/^\./, '').toUpperCase()); continue; }
    if (prevBlank && (line.startsWith('>') && !line.endsWith('<') || (/^[A-Z\s.]+TO:$/.test(line) && !nextLine))) { p('sp-trans', line.replace(/^>\s*/, '')); continue; }
    if (line.startsWith('>') && line.endsWith('<')) { p('sp-action', line.slice(1, -1).trim()); continue; }
    const isChar = prevBlank && nextLine && (line.startsWith('@') || (/^[^a-z]*[A-Z][^a-z]*$/.test(line.replace(/\(.*\)/, '')) && !line.startsWith('!')));
    if (isChar) {
      p('sp-char', line.replace(/^@/, '').replace(/\s*\^$/, ''));
      while (i + 1 < lines.length && lines[i + 1].trim()) {
        const d = lines[++i].trim();
        if (/^\(.*\)$/.test(d)) p('sp-paren', d);
        else p('sp-dial', d);
      }
      continue;
    }
    p('sp-action', line.replace(/^!/, ''));
  }
  return out.join('') || '<p class="sp-scene"><br></p>';
}
