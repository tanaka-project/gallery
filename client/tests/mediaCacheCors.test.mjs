import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('service worker bypasses opaque cached images for CORS requests and upgrades the cache entry', async () => {
  const opaque = { type: 'opaque', ok: false }
  const readable = new Response('png-bytes', { status: 200 })
  const corsResponse = {
    type: 'cors',
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'image/png' }),
    clone() { return corsResponse }
  }

  let fetches = 0
  const stored = []
  const touched = []
  const entries = new Map([
    ['https://cdn.donmai.us/sample/opaque.jpg', opaque],
    ['https://cdn.donmai.us/sample/readable.jpg', readable]
  ])

  const worker = {
    BUILD_ID: 'test',
    SHELL_FILES: [],
    URL,
    MessageChannel,
    setTimeout,
    clearTimeout,
    self: {
      location: { origin: 'https://tanaka.ovi.moe' },
      addEventListener() {},
      clients: {
        get: async () => ({
          postMessage: (_, [port]) => port.postMessage(true)
        })
      }
    },
    caches: {
      open: async () => ({
        match: async url => entries.get(url)
      })
    },
    fetch: async () => {
      fetches++
      return corsResponse
    }
  }

  runInNewContext(readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8'), worker)
  worker.readMedia = async () => ({ mode: 'recent' })
  worker.store = async (_, url, tier, response) => stored.push({ url, tier, type: response.type })
  worker.touch = async url => touched.push(url)

  const pending = []
  const event = { clientId: 'tab-1', waitUntil: promise => pending.push(promise) }

  // Plain <img> (no-cors) still hits the cached opaque response.
  const noCorsHit = await worker.image(event, { url: 'https://cdn.donmai.us/sample/opaque.jpg', mode: 'no-cors' })
  assert.equal(noCorsHit, opaque)
  assert.equal(fetches, 0)

  // CORS image load (ambientGlow / copyImage) must bypass the opaque cache entry and upgrade it.
  const corsMiss = await worker.image(event, { url: 'https://cdn.donmai.us/sample/opaque.jpg', mode: 'cors' })
  assert.equal(corsMiss, corsResponse)
  assert.equal(fetches, 1)

  // Once upgraded (non-opaque cached Response), CORS loads hit the cache without refetching.
  const corsHit = await worker.image(event, { url: 'https://cdn.donmai.us/sample/readable.jpg', mode: 'cors' })
  assert.equal(corsHit, readable)
  assert.equal(fetches, 1)

  await Promise.all(pending)
  assert.deepEqual(stored, [{ url: 'https://cdn.donmai.us/sample/opaque.jpg', tier: 'sample', type: 'cors' }])
  assert.deepEqual(touched, [
    'https://cdn.donmai.us/sample/opaque.jpg',
    'https://cdn.donmai.us/sample/readable.jpg'
  ])
})
