# eqra2

A calm, modern PDF reader in plain HTML, CSS and JavaScript, with no build step.

## Run it

Browsers block ES modules on `file://`, so serve the folder:

```bash
python3 serve.py
```

Then open http://localhost:5173 and drop in a PDF.

## Publishing an update

Run this before every push:

```bash
python3 stamp.py
```

It stamps every script and stylesheet in `index.html` with a fingerprint of its contents, so visitors always get the newest files instead of a stale cached copy. `sample.pdf` is a 15-page test document that includes an outline.

## Features

- **Desk lamp** (`L`): a warm reading strip or a pool of light that follows your mouse, with keyboard and touch support. Long-press or right-click the bulb to change the beam size, warmth and room darkness.
- **Ink**: six pens to choose from (fountain pen, ballpoint, felt-tip, brush, pencil with paper grain, and an angled calligraphy nib), a marker that draws straight lines with `Shift`, shapes, handwritten or serif text notes (click a note to edit it, drag it to move it), an eraser, and undo/redo. With the pointer tool (`V`), click any finished drawing or shape to move it, resize it from the corners, rotate it with the top handle (`Shift` snaps to 15°, `R` turns it 90°), recolor it, duplicate it (`Ctrl D`) or delete it (`Del`). Hold the pen still at the end of a stroke to snap it into a clean line, circle or box. On tablets with a stylus, fingers scroll and only the pen draws.
- **Highlights and notes**: select text to highlight it in one of five colors or attach a note. Everything is listed in the Notes tab and exports to Markdown.
- **Sidebar** (`B`): outline, page thumbnails, notes, and full-text search (`Ctrl F`).
- **Progress**: remembers your page and zoom, shows a progress bar, and keeps a shelf of recent documents.
- **Focus** (`F`): generated ambient sounds (rain, café, fireplace, waves), a Pomodoro timer, and zen mode (`Z`).
- **Book feel** (book icon in the top bar or the library): every option below can be switched on or off.
  - **Two-page book** (`K`): open spreads with a shaded spine. Turn pages by dragging a page corner, clicking the edge, using the arrow keys, scrolling or swiping. Optional page-thickness edges and a page-turn sound.
  - **Dog-ears** (`D`): click a page's top corner to fold it.
  - **Ribbon bookmark** (`M`): a silk ribbon that keeps your place.
  - **Index tabs**: colored tabs on the page edge that jump to sections.
  - **Bookshelf**: the library as book spines on a wooden shelf.
- **Arabic** (ع button): the logo becomes إِ / ٱقۡرَأۡ, with a full Arabic interface with right-to-left layout, in the iPhone's Arabic font (SF Arabic) on Apple devices and IBM Plex Sans Arabic elsewhere. Arabic PDFs are detected automatically: search ignores diacritics and letter variants, and in book mode they open and turn right to left.
- **Quran recitation** (Focus panel): full surahs by famous reciters such as Mishary Alafasy, Abdul Basit, Al-Sudais, Al-Husary and Al-Minshawi, from the free [mp3quran.net](https://mp3quran.net) API. It always plays alone: starting it pauses the ambience, and starting ambience pauses it. A small player can stay on screen while you read (switch it off in the Quran section).
- **Themes**: light, sepia and dark. In dark mode the pages are inverted too.

Everything is stored in IndexedDB in your browser. Nothing is uploaded.

## Files

| Path | What it does |
| --- | --- |
| `index.html` | App shell |
| `css/tokens.css` | Colors, fonts and themes |
| `css/app.css` | Layout and components |
| `css/lamp.css` | Lamp effect |
| `css/book.css` | Book feel styles |
| `js/main.js` | Boot, routing, toolbar, shortcuts |
| `js/pdf-view.js` | PDF.js rendering, zoom, navigation |
| `js/ink.js` | Pen, marker, shapes, text, eraser |
| `js/select.js` | Selecting and editing finished drawings |
| `js/shapes.js` | Hold-to-snap shape recognition |
| `js/features.js` | Book feel on/off settings |
| `js/book.js` | Two-page book mode, page turns, edges, sound |
| `js/marks.js` | Dog-ears, ribbon, index tabs |
| `js/shelf.js` | Bookshelf |
| `js/highlights.js` | Text highlights, notes, export |
| `js/lamp.js` | Desk lamp |
| `js/sidebar.js` / `js/search.js` | Outline, thumbnails, search |
| `js/progress.js` | Reading progress |
| `js/focus.js` | Sounds, timer, zen mode |
| `js/quran.js` | Quran recitation player |
| `js/i18n.js` | English and Arabic interface text |
| `js/state.js` / `js/store.js` | Shared state, undo history, IndexedDB |

## Made by

Made with ♥ by **Zoz**: [GitHub](https://github.com/ezzeldine22) · [LinkedIn](https://www.linkedin.com/in/ezzeldine-reda-695543250/)
