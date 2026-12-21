import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('only consenting tabs add images, touch existing images or cache public searches', async () => {
  const writes = []
  const cache = {
    match: async url => url.endsWith('/hit') ? new Response() : undefined,
    delete: async () => {}, keys: async () => [],
    put: async request => writes.push(request.url)
  }
  const worker = {
    BUILD_ID: 'test', SHELL_FILES: [], URL, MessageChannel, setTimeout, clearTimeout,
    self: {
      location: { origin: 'https://example.org' }, addEventListener() {},
      clients: { get: async id => ({
        postMessage: (_, [port]) => port.postMessage(id === 'ordinary')
      }) }
    },
    caches: { open: async () => cache },
    fetch: async () => Response.json([])
  }
  runInNewContext(readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8'), worker)
  worker.readMedia = async () => ({ mode: 'recent' })
  worker.store = async (_, url) => writes.push(url)
  worker.touch = async url => writes.push(url)
  const pending = []
  await Promise.all(['private', 'ordinary', ''].map(async clientId => {
    const event = { clientId, waitUntil: promise => pending.push(promise) }
    const root = 'https://example.org/' + clientId
    await worker.image(event, { url: root + '/hit' })
    await worker.image(event, { url: root + '/miss' })
    await worker.publicPosts({ url: root + '/posts' }, worker.canStore(event))
  }))
  await Promise.all(pending)
  assert.deepEqual(writes.sort(), ['hit', 'miss', 'posts'].map(path => 'https://example.org/ordinary/' + path))
})
