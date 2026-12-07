import { readFileSync, writeFileSync } from 'node:fs'

const sizes = process.argv.slice(2, -1).map(Number)
const sources = process.argv.slice(2, -1)
const out = process.argv[process.argv.length - 1]

const blobs = sizes.map((s, i) => ({ size: s, data: readFileSync(`build/icon-${s}.png`) }))

const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(blobs.length, 4)

let offset = 6 + 16 * blobs.length
const dir = Buffer.alloc(16 * blobs.length)
blobs.forEach((b, i) => {
  const o = i * 16
  dir.writeUInt8(b.size >= 256 ? 0 : b.size, o)
  dir.writeUInt8(b.size >= 256 ? 0 : b.size, o + 1)
  dir.writeUInt8(0, o + 2)
  dir.writeUInt8(0, o + 3)
  dir.writeUInt16LE(1, o + 4)
  dir.writeUInt16LE(32, o + 6)
  dir.writeUInt32LE(b.data.length, o + 8)
  dir.writeUInt32LE(offset, o + 12)
  offset += b.data.length
})

writeFileSync(out, Buffer.concat([header, dir, ...blobs.map((b) => b.data)]))
console.log(`wrote ${out} with sizes ${sizes.join(', ')}`)
