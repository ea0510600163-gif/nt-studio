import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const srcDir = 'out/renderer'
const dest = 'web-demo/dist'

if (!existsSync(join(srcDir, 'index.html'))) {
  console.error('out/renderer not found — run: npm run build')
  process.exit(1)
}
rmSync(dest, { recursive: true, force: true })
cpSync(srcDir, dest, { recursive: true })
cpSync('src/web-demo/nt-shim.js', join(dest, 'nt-shim.js'))

for (const page of ['index.html', 'hud.html']) {
  const file = join(dest, page)
  if (!existsSync(file)) continue
  let html = readFileSync(file, 'utf8')
  if (html.includes('nt-shim.js')) continue
  const tag = '<script src="./nt-shim.js"></script>\n'
  const moduleAt = html.search(/<script[^>]*type="module"[^>]*>/)
  if (moduleAt >= 0) html = html.slice(0, moduleAt) + tag + html.slice(moduleAt)
  else html = html.replace('</body>', tag + '</body>')
  writeFileSync(file, html)
}
console.log(`Web demo built at ${dest} — serve it with any static server, e.g.: npx serve ${dest}`)
