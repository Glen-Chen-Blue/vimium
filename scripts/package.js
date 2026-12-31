const fs = require('node:fs')
const { join } = require('node:path')
const { zipSync, unzipSync } = require('fflate')

const files = Object.create(null)
function collect(dir) {
  for (const item of fs.readdirSync(join('dist', dir), { withFileTypes: true })) {
    if (item.name.startsWith('.')) { continue }
    const path = dir + item.name
    if (item.isDirectory()) { collect(path + '/') }
    else if (item.isFile()) { files[path] = fs.readFileSync(join('dist', path)) }
  }
}
for (const dir of ['background', 'content', 'front', 'icons', 'lib', 'pages', '_locales', 'i18n']) {
  collect(dir + '/')
}
for (const file of ['manifest.json', 'LICENSE.txt']) { files[file] = fs.readFileSync(join('dist', file)) }

const zip = zipSync(files, { level: 9 })
const archive = unzipSync(zip)
for (const lang of ['en', 'zh_TW']) {
  const messages = JSON.parse(Buffer.from(archive[`_locales/${lang}/messages.json`]).toString())
  for (const [key, entry] of Object.entries(messages)) {
    // Chrome reads adjacent $1$2 substitutions as an undefined named placeholder.
    if (/\$\d\w*\$/.test(entry.message)) { throw new Error(`Ambiguous placeholder in ${lang}/${key}`) }
  }
}
const manifest = JSON.parse(Buffer.from(archive['manifest.json']).toString())
if (manifest.manifest_version !== 3 || manifest.minimum_chrome_version !== '121' || manifest.default_locale !== 'en') {
  throw new Error('Expected Chrome 121 MV3 with English fallback')
}
for (const path of Object.keys(archive)) {
  if (!/\.(js|json|html|css|png|bin|txt)$/.test(path) || /(^|\/)\./.test(path)
      || /^(i18n|_locales)\/(?!en\/|zh_TW\/)/.test(path)) {
    throw new Error(`Unexpected file in Chrome package: ${path}`)
  }
}
for (const path of [manifest.background.service_worker, manifest.action.default_popup, manifest.options_ui.page,
  ...manifest.content_scripts.flatMap(script => script.js), ...Object.values(manifest.icons),
  ...['en', 'zh_TW'].flatMap(lang => [`_locales/${lang}/messages.json`,
    ...['action.js', 'options.js', 'background.json', 'help_dialog.json'].map(file => `i18n/${lang}/${file}`)])]) {
  if (!archive[path]) { throw new Error(`Missing Chrome resource: ${path}`) }
}
const output = 'vimium-c-chrome-dist.zip'
fs.writeFileSync(output, zip)
console.log(`${output}: ${Object.keys(archive).length} files, ${zip.length} bytes`)
