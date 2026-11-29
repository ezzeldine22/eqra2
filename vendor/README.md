# Vendored libraries

These are unmodified copies of open-source packages from npm, served from this
site instead of a CDN so no third party can change the code that runs in eqra2.

| Folder | Package | License |
| --- | --- | --- |
| `pdfjs-4.10.38/` | [pdfjs-dist 4.10.38](https://www.npmjs.com/package/pdfjs-dist/v/4.10.38) (`build/pdf.min.mjs`, `build/pdf.worker.min.mjs`, `web/pdf_viewer.css`, `web/images/`, `cmaps/`, `standard_fonts/`) | Apache-2.0 |
| `perfect-freehand-1.2.2/` | [perfect-freehand 1.2.2](https://www.npmjs.com/package/perfect-freehand/v/1.2.2) (`dist/esm/index.mjs`) | MIT |

To upgrade, replace the folder with the same files from the new version and
update the paths in `js/pdf-view.js`, `js/ink.js` and `index.html`.
