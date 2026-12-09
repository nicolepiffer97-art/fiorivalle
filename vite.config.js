import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

function siteBase() {
  const raw = process.env.VITE_BASE || './'
  if (raw === '.' || raw === './') return './'
  return raw.endsWith('/') ? raw : `${raw}/`
}

function assetUrl(base, file) {
  const clean = String(file).replace(/^\.\//, '')
  if (base.startsWith('/')) return `${base}${clean}`
  return clean ? `./${clean}` : './'
}

const SW_BODY = `
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('fiorivalle-') && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())
  )
})
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  const navigates = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html')
  if (navigates) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (!res.ok) return res
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put(INDEX, copy))
          return res
        })
        .catch(() => caches.match(INDEX))
    )
    return
  }
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (!res.ok) return res
      const copy = res.clone()
      caches.open(CACHE).then((cache) => cache.put(req, copy))
      return res
    }))
  )
})
`

function pwa() {
  const base = siteBase()
  return {
    name: 'fiorivalle-pwa',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = [
        '',
        'index.html',
        'manifest.webmanifest',
        'favicon.svg',
        'icon-192.png',
        'icon-512.png'
      ].map((file) => assetUrl(base, file))
      for (const file of Object.keys(bundle)) {
        if (file === 'sw.js' || file.endsWith('.map')) continue
        assets.push(assetUrl(base, file))
      }
      const indexUrl = assetUrl(base, 'index.html')
      const source = `const CACHE = 'fiorivalle-${Date.now().toString(36)}';\nconst INDEX = ${JSON.stringify(indexUrl)};\nconst ASSETS = ${JSON.stringify(assets)};\n${SW_BODY}`
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
    closeBundle() {
      if (!base.startsWith('/')) return
      const file = resolve('dist', 'manifest.webmanifest')
      const manifest = JSON.parse(readFileSync(file, 'utf8'))
      manifest.id = base
      manifest.start_url = base
      manifest.scope = base
      manifest.icons = (manifest.icons || []).map((icon) => ({
        ...icon,
        src: assetUrl(base, icon.src)
      }))
      writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`)
    }
  }
}

export default defineConfig({
  base: siteBase(),
  plugins: [pwa()],
  server: { host: true, port: 5173 },
  build: { target: 'es2020', sourcemap: false }
})
