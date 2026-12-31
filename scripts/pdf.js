const fs = require('node:fs')
const { join } = require('node:path')

// The legacy bundle includes polyfills for Chrome 121. Keep the viewer out of content scripts.
const source = 'node_modules/pdfjs-dist'
const dest = 'dist/pages/pdfjs'
fs.mkdirSync(dest, { recursive: true })
function copy(path, name = path) {
  fs.cpSync(join(source, path), join(dest, name), { recursive: true })
}
for (const name of ['LICENSE', 'cmaps', 'standard_fonts', 'iccs']) { copy(name) }
for (const name of ['pdf.min.mjs', 'pdf.worker.min.mjs']) { copy('legacy/build/' + name, name) }
for (const name of ['pdf_viewer.mjs', 'pdf_viewer.css', 'images']) { copy('legacy/web/' + name, name) }
for (const name of fs.readdirSync(join(source, 'wasm'))) {
  if (name.includes('nowasm') || /^LICENSE_(PDFJS_)?(OPENJPEG|JBIG2)$/.test(name)) { copy('wasm/' + name) }
}
