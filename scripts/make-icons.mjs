import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

function crc32(buf) {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) {
    const row = y * (w * 4 + 1)
    raw[row] = 0
    rgba.copy(raw, row + 1, y * w * 4, (y + 1) * w * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

function create(size) {
  const data = Buffer.alloc(size * size * 4)
  const set = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    const i = (y * size + x) * 4
    const s = a / 255
    data[i] = r * s + data[i] * (1 - s)
    data[i + 1] = g * s + data[i + 1] * (1 - s)
    data[i + 2] = b * s + data[i + 2] * (1 - s)
    data[i + 3] = 255
  }
  const fill = (fn) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) fn(x, y)
  }
  fill((x, y) => set(x, y, 110, 143, 84))
  fill((x, y) => {
    const nx = x / size
    const ny = y / size
    const river = Math.abs(ny - (0.62 + Math.sin(nx * 5) * 0.06))
    if (river < 0.035) set(x, y, 120, 196, 196)
  })
  const circ = (cx, cy, rad, color) => {
    fill((x, y) => {
      if ((x - cx) ** 2 + (y - cy) ** 2 < rad * rad) set(x, y, color[0], color[1], color[2])
    })
  }
  circ(size * 0.34, size * 0.42, size * 0.1, [63, 107, 50])
  circ(size * 0.34, size * 0.4, size * 0.07, [126, 176, 86])
  fill((x, y) => {
    if (Math.abs(x - size * 0.34) < size * 0.018 && y > size * 0.48 && y < size * 0.6) set(x, y, 107, 68, 40)
  })
  fill((x, y) => {
    const nx = (x - size * 0.68) / (size * 0.16)
    const ny = (y - size * 0.58) / (size * 0.16)
    if (ny > 0 && ny < 0.7 && Math.abs(nx) < 0.55) set(x, y, 246, 234, 212)
    if (ny < 0 && ny > -0.7 && Math.abs(nx) < 0.7 - ny * -0.2 && Math.abs(nx) < (0.75 + ny)) set(x, y, 196, 84, 60)
  })
  return png(size, size, data)
}

writeFileSync(new URL('../public/icon-192.png', import.meta.url), create(192))
writeFileSync(new URL('../public/icon-512.png', import.meta.url), create(512))
