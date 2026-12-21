import assert from 'node:assert/strict'
import test from 'node:test'
import { passkeyResponse } from '../src/modules/passkeyResponse.ts'

const bytes = (...values) => Uint8Array.from(values).buffer
const first = bytes(33, 42)
const key = {
  id: '-_8', rawId: bytes(251, 255), type: 'public-key',
  toJSON() { throw new TypeError('Illegal receiver') },
  getClientExtensionResults: () => ({ prf: { enabled: true, results: { first } } })
}

test('provider assertion bypasses toJSON and keeps PRF local', () => {
  for (const userHandle of [null, bytes(4)]) {
    const { json, output } = passkeyResponse({ ...key, response: {
      clientDataJSON: bytes(1), authenticatorData: bytes(2), signature: bytes(3), userHandle
    } })
    assert.equal(output, first)
    assert.deepEqual(JSON.parse(JSON.stringify(json)), {
      id: '-_8', rawId: '-_8', type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: 'AQ', authenticatorData: 'Ag', signature: 'Aw', userHandle: userHandle ? 'BA' : null }
    })
  }
})

test('registration sends only PRF availability and preserves transports', () => {
  const { json, output } = passkeyResponse({ ...key, response: {
    clientDataJSON: bytes(1), attestationObject: bytes(2), getTransports: () => ['internal']
  } })
  assert.equal(output, first)
  assert.deepEqual(json.clientExtensionResults, { prf: { enabled: true } })
  assert.deepEqual(json.response, { clientDataJSON: 'AQ', attestationObject: 'Ag', transports: ['internal'] })
})
