import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { md5Bytes } from '../src/modules/imagePrep.ts'

test('md5Bytes matches RFC 1321 test vectors and node:crypto', () => {
  const vectors = [
    ['', 'd41d8cd98f00b204e9800998ecf8427e'],
    ['a', '0cc175b9c0f1b6a831c399e269772661'],
    ['abc', '900150983cd24fb0d6963f7d28e17f72'],
    ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
    ['abcdefghijklmnopqrstuvwxyz', 'c3fcd3d76192e4007dfb496cca67e13b']
  ]
  for (const [input, expected] of vectors) {
    assert.equal(md5Bytes(new TextEncoder().encode(input)), expected)
  }

  // Verify against a multi-block binary buffer (> 64 bytes).
  const binary = new Uint8Array(257)
  for (let i = 0; i < binary.length; i++) binary[i] = (i * 31) & 0xff
  const expectedBinary = createHash('md5').update(binary).digest('hex')
  assert.equal(md5Bytes(binary), expectedBinary)
})
