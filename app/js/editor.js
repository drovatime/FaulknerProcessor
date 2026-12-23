// The writing surface: a contenteditable "sheet of paper" with typewriter niceties.
import * as store from './store.js';
import { attachMode, isModeClass, fountainToHtml } from './modes.js';

const ALLOWED = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'HR', 'UL', 'OL', 'LI', 'DIV', 'SPAN']);

export function sanitize(html) {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walk = node => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 1) {
        if (!ALLOWED.has(child.tagName)) {
          if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE'].includes(child.tagName)) { child.remove(); continue; }
          walk(child);
          child.replaceWith(...child.childNodes);
          continue;
        }
        // Keep only script/song element classes (sp-*, pl-*, so-*); drop every other attribute.
        const keep = child.tagName === 'P' ? [...child.classList].filter(isModeClass) : [];
        for (const a of [...child.attributes]) child.removeAttribute(a.name);
        if (keep.length) child.className = keep.join(' ');
        walk(child);
      } else if (child.nodeType !== 3) {
        child.remove();
      }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

const BLOCK = /^(P|H1|H2|H3|BLOCKQUOTE|HR|UL|OL)$/;
const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function textToHtml(text) {
  const paras = text.replace(/\r\n?/g, '\n').split(/\n{2,}|\n/);
  return paras.map(p => (p.trim() ? `<p>${escapeHtml(p)}</p>` : '')).join('') || '<p><br></p>';
}

function charBeforeCaret() {
  const sel = getSelection();
  if (!sel.rangeCount) return '';
  const r = sel.getRangeAt(0);
  if (!r.collapsed) return '';
  const n = r.startContainer;
  if (n.nodeType === 3 && r.startOffset > 0) return n.data[r.startOffset - 1];
  return '';
}

export function mountEditor(page, item, { settings, onKey, onWords, mode = null, names, onElement }) {
  let saveTimer = null;
  let baseWords = store.wordsOf(item);
  // What's on the page counts as an edit only once the writer changes it. Loading a scene
  // tidies its markup (stray inline styles, bare lines, syllable counts); that tidy-up must never
  // be saved as a change, or an idle device would push it back and collide with real typing elsewhere.
  // So edits are measured on the cleaned-up text, against how it looked right after loading.
  const current = () => { const h = page.innerHTML; return h === '<p><br></p>' || h === '<br>' ? '' : h; };
  const cleaned = () => (page.textContent.trim() || page.querySelector('hr') ? sanitize(current()) : '');
  let loaded = item.content || '';
  const modeApi = mode ? attachMode(page, mode, { names, changed: () => onInput(), onKey: k => onKey?.(k) }) : null;

  page.innerHTML = sanitize(item.content) || '<p><br></p>';
  page.contentEditable = 'true';
  normalize();
  modeApi?.normalizeBlocks();
  modeApi?.decorate();
  let baseline = cleaned();
  page.spellcheck = true;
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* old browsers */ }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const html = cleaned();
    if (html === baseline) return;
    baseline = html;
    loaded = html;
    store.update(item.id, { content: html }, { quiet: true });
    const now = store.wordsOf(store.get(item.id));
    onWords?.(now - baseWords, now);
    baseWords = now;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 450);
  }

  function typewriterScroll() {
    if (!settings().typewriter) return;
    const sel = getSelection();
    if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0).cloneRange();
    let rect = r.getClientRects()[0];
    if (!rect) {
      const el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
      rect = el && el.getBoundingClientRect();
    }
    if (!rect) return;
    const scroller = page.closest('.scroller');
    const box = scroller.getBoundingClientRect();
    const target = box.top + box.height * 0.45;
    const delta = rect.top - target;
    if (Math.abs(delta) > 4) scroller.scrollBy({ top: delta, behavior: 'smooth' });
  }

  // iPhones sometimes leave a just-typed word unpainted: it is in the text but can't be seen.
  // Once typing pauses, ask for a fresh drawing of the page. Only the page element's own style
  // changes, by an amount too small to see, so the text, caret and saved scene are untouched.
  let repaintTimer = null;
  const touch = matchMedia('(pointer: coarse)').matches;
  function repaintSoon() {
    if (!touch) return;
    clearTimeout(repaintTimer);
    repaintTimer = setTimeout(() => { page.style.opacity = page.style.opacity ? '' : '.999'; }, 500);
  }

  function onBeforeInput(e) {
    const s = settings();
    if (modeApi && (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') && modeApi.enter(e)) return;
    let kind = null;
    switch (e.inputType) {
      case 'insertParagraph': case 'insertLineBreak': kind = 'enter'; break;
      case 'deleteContentBackward': case 'deleteWordBackward': case 'deleteContentForward': kind = 'back'; break;
      case 'insertText': case 'insertReplacementText': case 'insertCompositionText':
        kind = e.data === ' ' ? 'space' : 'char'; break;
    }
    if (kind) onKey?.(kind);

    if (s.smartQuotes && e.inputType === 'insertText' && e.data) {
      const prev = charBeforeCaret();
      let rep = null;
      const opening = !prev || /[\s(\[{—–-]/.test(prev);
      if (e.data === '"') rep = opening ? '“' : '”';
      else if (e.data === "'") rep = opening ? '‘' : '’';
      else if (e.data === '-' && prev === '-') {
        e.preventDefault();
        document.execCommand('delete');
        document.execCommand('insertText', false, '—');
        return;
      } else if (e.data === '.' && prev === '.') {
        const sel = getSelection();
        const r = sel.rangeCount && sel.getRangeAt(0);
        const n = r && r.startContainer;
        if (n && n.nodeType === 3 && r.startOffset >= 2 && n.data.slice(r.startOffset - 2, r.startOffset) === '..') {
          e.preventDefault();
          document.execCommand('delete');
          document.execCommand('delete');
          document.execCommand('insertText', false, '…');
          return;
        }
      }
      if (rep) {
        e.preventDefault();
        document.execCommand('insertText', false, rep);
      }
    }
  }

  // Keep every line of text inside a real paragraph. Mobile browsers (iOS Safari in
  // particular) sometimes create <div>s or leave bare text at the top level when you
  // press Enter, which would lose the automatic first-line indent.
  function normalize() {
    const sel = getSelection();
    const r = sel.rangeCount ? sel.getRangeAt(0) : null;
    const saved = r && page.contains(r.startContainer) ? { node: r.startContainer, offset: r.startOffset } : null;
    const swapped = new Map();
    let run = null, changed = false;
    for (const node of [...page.childNodes]) {
      if (node.nodeType === 1 && node.tagName === 'DIV') {
        run = null;
        if (node.querySelector('p,div,h1,h2,h3,blockquote,ul,ol,hr')) continue;
        const p = document.createElement('p');
        while (node.firstChild) p.appendChild(node.firstChild);
        if (!p.firstChild) p.appendChild(document.createElement('br'));
        node.replaceWith(p);
        swapped.set(node, p);
        changed = true;
        continue;
      }
      if (node.nodeType === 1 && BLOCK.test(node.tagName)) { run = null; continue; }
      if (node.nodeType === 3 && !node.data.trim() && !run) { if (!node.data) node.remove(); continue; }
      if (node.nodeType !== 1 && node.nodeType !== 3) continue;
      if (!run) { run = document.createElement('p'); page.insertBefore(run, node); }
      run.appendChild(node);
      changed = true;
    }
    // Lift any line that ended up nested inside a paragraph out into its own paragraph.
    for (const p of [...page.children]) {
      if (p.tagName !== 'P' || !p.querySelector(':scope > div, :scope > p')) continue;
      let cur = document.createElement('p');
      const out = [cur];
      for (const k of [...p.childNodes]) {
        if (k.nodeType === 1 && (k.tagName === 'DIV' || k.tagName === 'P')) {
          const np = document.createElement('p');
          while (k.firstChild) np.appendChild(k.firstChild);
          swapped.set(k, np);
          out.push(np);
          cur = document.createElement('p');
          out.push(cur);
        } else cur.appendChild(k);
      }
      for (const q of out) {
        const last = q.lastChild;
        if (last && last.nodeName === 'BR' && q.childNodes.length > 1) last.remove();
      }
      const keep = out.filter(q => q.childNodes.length);
      p.replaceWith(...(keep.length ? keep : [Object.assign(document.createElement('p'), { innerHTML: '<br>' })]));
      swapped.set(p, keep[0] || page.firstChild);
      changed = true;
    }
    if (!page.firstChild) { page.innerHTML = '<p><br></p>'; changed = true; }
    if (changed && saved) {
      let { node, offset } = saved;
      if (swapped.has(node)) node = swapped.get(node);
      if (!page.contains(node) || node === page) { node = page.lastElementChild; offset = node.childNodes.length; }
      try {
        const nr = document.createRange();
        nr.setStart(node, Math.min(offset, node.nodeType === 3 ? node.data.length : node.childNodes.length));
        nr.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nr);
      } catch { /* leave the caret where the browser put it */ }
    }
  }

  // When an empty page is focused, put the caret inside the first paragraph.
  function onFocus() {
    if (page.childNodes.length === 1 && page.firstChild.nodeName === 'P' && !page.textContent) {
      const sel = getSelection();
      if (sel.rangeCount && sel.getRangeAt(0).startContainer === page) {
        const nr = document.createRange();
        nr.setStart(page.firstChild, 0);
        nr.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nr);
      }
    }
  }

  function onInput(e) {
    if (!e || !e.isComposing) {
      normalize();
      if (modeApi) { modeApi.normalizeBlocks(); modeApi.afterInput(); onElement?.(modeApi.current()); }
    }
    scheduleSave();
    repaintSoon();
    requestAnimationFrame(typewriterScroll);
  }

  function onPaste(e) {
    const text = e.clipboardData && e.clipboardData.getData('text/plain');
    if (text == null) return;
    e.preventDefault();
    if (!/\n/.test(text)) document.execCommand('insertText', false, text);
    else if (mode === 'screenplay') document.execCommand('insertHTML', false, fountainToHtml(text));
    else if (mode === 'songs') document.execCommand('insertHTML', false, text.replace(/\r\n?/g, '\n').split('\n').map(l => `<p class="so-line">${escapeHtml(l) || '<br>'}</p>`).join(''));
    else document.execCommand('insertHTML', false, textToHtml(text));
  }

  function onKeydown(e) {
    if (modeApi && modeApi.keydown(e)) return;
    if (e.key === 'Tab') {
      e.preventDefault();
      document.execCommand('insertText', false, ' ');
    }
  }

  page.addEventListener('beforeinput', onBeforeInput);
  page.addEventListener('input', onInput);
  page.addEventListener('paste', onPaste);
  page.addEventListener('keydown', onKeydown);
  page.addEventListener('click', () => requestAnimationFrame(typewriterScroll));
  page.addEventListener('focus', onFocus);
  page.addEventListener('blur', save);
  const onSel = () => { if (modeApi && page.contains(getSelection().anchorNode)) onElement?.(modeApi.current()); };
  if (modeApi) document.addEventListener('selectionchange', onSel);

  return {
    flush: save,
    reload(next) {
      if ((next.content || '') === loaded) return;
      if (saveTimer) return; // user is typing; their version will be saved & synced
      page.innerHTML = sanitize(next.content) || '<p><br></p>';
      normalize();
      modeApi?.normalizeBlocks();
      modeApi?.decorate();
      loaded = next.content || '';
      baseline = cleaned();
      baseWords = store.wordsOf(next);
    },
    destroy() {
      clearTimeout(repaintTimer);
      save();
      page.removeEventListener('beforeinput', onBeforeInput);
      page.removeEventListener('input', onInput);
      page.removeEventListener('paste', onPaste);
      page.removeEventListener('keydown', onKeydown);
      page.removeEventListener('blur', save);
      document.removeEventListener('selectionchange', onSel);
      modeApi?.destroy();
    },
    mode: modeApi,
    command(cmd) {
      page.focus();
      switch (cmd) {
        case 'bold': case 'italic': case 'underline': case 'undo': case 'redo':
          document.execCommand(cmd); break;
        case 'h2': {
          const cur = (document.queryCommandValue('formatBlock') || '').toLowerCase();
          document.execCommand('formatBlock', false, cur === 'h2' ? 'p' : 'h2');
          break;
        }
        case 'quote': {
          const cur = (document.queryCommandValue('formatBlock') || '').toLowerCase();
          document.execCommand('formatBlock', false, cur === 'blockquote' ? 'p' : 'blockquote');
          break;
        }
        case 'break':
          document.execCommand('insertHTML', false, '<hr><p><br></p>');
          break;
      }
      onInput();
    },
  };
}
