import { defineConfig } from 'vite'

const SW_BODY = `
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())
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
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy))
          return res
        })
        .catch(() => caches.match('./index.html'))
    )
    return
  }
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone()
      caches.open(CACHE).then((cache) => cache.put(req, copy))
      return res
    }))
  )
})
`

function pwa() {
  return {
    name: 'fiorivalle-pwa',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = ['./', './index.html', './manifest.webmanifest', './favicon.svg', './icon-192.png', './icon-512.png']
      for (const file of Object.keys(bundle)) {
        if (file === 'sw.js' || file.endsWith('.map')) continue
        assets.push(`./${file}`)
      }
      const source = `const CACHE = 'fiorivalle-${Date.now().toString(36)}';\nconst ASSETS = ${JSON.stringify(assets)};\n${SW_BODY}`
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    }
  }
}

export default defineConfig({
  base: process.env.VITE_BASE || './',
  plugins: [pwa()],
  server: { host: true, port: 5173 },
  build: { target: 'es2020', sourcemap: false }
})
