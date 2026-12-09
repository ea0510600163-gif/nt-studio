import { readFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'

let failed = 0
for (const f of readdirSync(new URL('../billing', import.meta.url)).filter((x) => x.endsWith('.js')).sort()) {
  try {
    new vm.SourceTextModule(readFileSync(new URL(`../billing/${f}`, import.meta.url), 'utf8'))
    console.log('OK   ', f)
  } catch (e) {
    failed++
    console.error('FAIL ', f, '-', String(e.message).split('\n')[0])
  }
}
if (failed) {
  console.error(`${failed} billing file(s) do not parse as browser modules`)
  process.exit(1)
}
console.log('All billing files parse as browser modules')
