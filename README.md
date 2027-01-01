# Carver

A retro word processor for fiction, set in a writing cabin on the Pacific Northwest coast.
It runs in any browser and installs like an app on your phone or desktop. It works offline and
syncs your writing between devices through a private GitHub repository that you own.

## What's inside

- **A binder, like Scrivener's.** It holds projects, folders, subfolders, scenes and notes. You can drag and drop to
  reorder, and on a phone you use the `⋯` menu (Move up/down, Move to…). Each new project starts with
  *Manuscript*, *Outline*, *Characters*, *Places*, *Notes* and *Research* folders. New characters and
  places come with a fill-in-the-blanks template.
- **The writing page.** It uses a typewriter typeface (Courier Prime, Special Elite, or Literata). It has typewriter
  scrolling, smart quotes, `--` → em dash, `...` → ellipsis, and `⁂` scene breaks.
- **The window.** It's an animated pixel-art view of the coast with sea stacks, a lighthouse, gulls, surf, drizzle and fog.
  The time of day follows your clock. On the desk, a pixel typewriter types along with you: keys press, the
  carriage moves, and the bell rings on Return. Optional synthesized typewriter sounds go with it.
- **Project types.** Fiction is the default. Screenplays, stage plays and songs & poetry each get a writing mode and their own exports:
  - **Screenplay:** scene headings, action, character, parenthetical, dialogue and transition elements. Enter and Tab move
    between them the way dedicated script software does, and character names autocomplete. Exports an industry-format PDF,
    **Fountain** and **Final Draft (.fdx)**. `.fountain` files can be imported.
  - **Stage play (British layout):** character names in a left column beside their speeches, italic stage directions, acts on
    new pages, and an optional cast list from the Characters section. Exports PDF, Word and text.
  - **Songs & poetry:** line-by-line writing with Verse/Chorus/Bridge labels and optional syllable counts. Exports lyric
    sheets or a poetry chapbook as PDF, Word, text or Markdown.
- **Corkboard and Outline views** for any folder. You can edit synopses on the index cards, and set status, labels and word
  targets.
- **The inspector** shows the synopsis, status, label, word target, margin notes and **snapshots** (save a copy before a big
  revision and restore it later).
- **Daily word goal**, project word counts, focus mode (`Ctrl/⌘+Shift+F`), and search across the binder.
- **Compile & export with a live page preview.** Formats:
  - **Manuscript submission** (standard Shunn format for agents and editors) → Word or PDF
  - **KDP paperback** (5×8 to 6×9 trims; the gutter grows automatically with page count to meet KDP's minimums) → PDF or Word
  - **Paperback for IngramSpark and other printers** and **Large print** → PDF or Word
  - **eBook** for Kindle, Apple Books, Kobo and Google Play → EPUB
  - **Reading copy** for beta readers → PDF, Word, Markdown or text

  You can choose the typeface, size, line spacing, chapter heading style, scene-break marker, title and copyright pages,
  a dedication, and which chapters to include.
- **Quick export.** Save a single scene, song or note as text, Word or PDF from its **⋯ → Export…** menu or the inspector.
- **Uploads.** Drop files onto any folder, or use **Upload**. Word (`.docx`), Markdown, text and HTML files become editable
  notes, and a file with several headings can be split into one note per heading. PDFs and images are kept as attachments
  you can view in the app. They sync too, and you can copy a PDF's text into a note.
- **Absolam mode.** Press **Absolam** at the end of the toolbar for a pass over your language. Typing pauses, words with
  stranger kin are faintly underlined, and tapping one offers archaic, poetic, dialect and rare replacements to swap in,
  with Undo beside them. Swapped words get a solid underline and can be put back any time, even days later or on another device, and Carver snapshots the scene before the first swap of each pass. Everyday synonyms sit below, and any word can be tapped for those. Songs show syllable counts too. It's off each time you open Carver, it belongs to the device
  you turned it on with, and only the words you swap are saved and synced. Your prose is never sent anywhere to look words
  up. The word list (about 5 MB) downloads the first time you use the mode and then works offline.
- **Backup.** You can download a full backup of your binder.
- **Cabin radio.** Six original 8-bit stations play live in the browser and never repeat note for note:
  - *Fog Line*: slow, misty synth
  - *Low Tide*: ambient pads and chimes over surf
  - *Rain on the Sound*: lo-fi keys, a lazy beat and rain
  - *Harbor Lights*: walking bass, brushes and vibes
  - *Cedar Waltz*: a jazz waltz
  - *Last Call*: a noir station with muted trumpet

  A pixel radio on the desk lights up while one is playing.
- **Weather and wildlife.** The weather can be clear, overcast, drizzle, rain or fog, or left to a "coastal forecast". An optional
  orca pod passes by in the water every minute or so.
- **eBook covers.** Add a cover image when compiling an eBook. It shows in the preview, is built into the EPUB, and syncs to your other devices.
- **Three themes:** Driftwood (light), Foghorn (sepia) and Tidepool (dark).

## Sharing it

`app/guide.html` is a plain-language setup guide for anyone you share Carver with. It is published at `<your Carver address>/guide.html`.

## Installing it as an app

Once Carver is online (step 1 below), open its address on each device:

- **iPhone / iPad:** in Safari, tap **Share → Add to Home Screen**.
- **Android:** in Chrome, tap **⋮ → Install app**.
- **Mac / Windows:** in Chrome or Edge, click the install icon at the right end of the address bar. On a Mac you can also use Safari's
  **File → Add to Dock**.

It then opens full-screen with its own icon, and it works offline.

## 1. Put it online (once)

The app is a static site in `app/`. There's no build step.

**GitHub Pages:** merge to `main`. In the repo's *Settings → Pages*, set **Source: GitHub Actions**.
The included workflow publishes `app/` to `https://<you>.github.io/<repo>/`.
(GitHub Pages on a *private* repo needs a paid plan. This code repo holds no writing, so it can safely be public.
Your writing lives in a separate private "vault" repo. Netlify or Cloudflare Pages also work:
point them at the `app/` folder.)

## 2. Turn on sync (once)

1. Create a new **private** GitHub repo, e.g. `carver-vault`. Leave it empty.
2. Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new):
   for *Repository access*, choose *Only select repositories* → `carver-vault`. For *Repository permissions*, set
   **Contents: Read and write**. Choose a long expiration.
3. In Carver, open ⚙ **Settings → Sync across devices**. Enter your username, `carver-vault` and the token,
   then press **Connect**.
4. On your other devices, open the site and **Add to Home Screen / Install**. Then either enter the same three
   values, or use **Copy setup code** on the first device and **Paste setup code** on the new one.

### How sync behaves

- Every keystroke is saved on the device first (IndexedDB), so it works with no signal.
- Sync runs a few seconds after you stop typing, every minute while open, when you switch back to the app,
  and when you press `Ctrl/⌘+S`. The chip in the top bar shows the status.
- Each binder item is one JSON file in the vault (`items/<id>.json`). Each sync is a single commit, so your
  vault's Git history works as a full version history.
- If the same scene is edited on two devices before they sync, nothing is lost. The newer edit wins and the
  other version is kept next to it as "… (conflict copy)".

## Development

```bash
cd app && python3 -m http.server 8080   # then open http://localhost:8080
node tests/e2e.mjs                      # two-device sync test against a mocked GitHub API (needs Playwright)
```

Bundled libraries (Word import, zip/EPUB, PDF viewing) are in `app/vendor/`, with their licenses listed in `app/vendor/LICENSES.md`.

## Absolam mode's word list

`app/words/` is built from the [Absolam](https://github.com/drovatime/Absolam) dictionary by `tools/build-words.mjs`. It draws on
Open English WordNet 2026 (CC BY 4.0) and WordNet 3.1 (© Princeton University), *Roget's Thesaurus* (1911), the King James Bible, *Webster's Revised Unabridged Dictionary* (1913), the Moby Thesaurus (public domain), and word
frequencies from [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer (CC BY-SA 4.0).
Tests: `node tests/e2e.mjs`, `node tests/absolam.mjs`, `node tests/putback.mjs`, `node tests/quick-export.mjs` and `node tests/toolbar.mjs`.
