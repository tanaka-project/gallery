import assert from 'node:assert/strict'
import test from 'node:test'
import { boardAddress, boardBase } from '../src/modules/boardAddress.ts'

test('board entry accepts hosts and strips page details before detection', () => {
  for (const address of [
    ' Example.org ', '//example.org/', 'example.org/posts?tags=one two',
    'https://example.org/posts/123#comments', 'example.org/pools/1',
    'example.org/post/show/123/title', 'example.org/pool/show/5',
    'example.org/posts.json?api_key=ignored', 'example.org/wiki_pages/example'
  ]) assert.equal(boardAddress(address), 'https://example.org', address)
})

test('custom bases retain scheme, port and path', () => {
  assert.equal(boardAddress('http://example.org:8080/board/post/index.xml'), 'http://example.org:8080/board')
  assert.equal(boardAddress('example.org:8443/gallery/posts/12'), 'https://example.org:8443/gallery')
  assert.equal(boardAddress('example.org/gallery/?page=2'), 'https://example.org/gallery')
  assert.equal(boardBase('https://example.org/posts'), 'https://example.org/posts')
  assert.equal(boardBase('example.org'), undefined)
})

test('rejects credentials, invalid addresses and unsupported schemes', () => {
  for (const address of ['', 'not a board', 'ftp://example.org', 'javascript:alert(1)', '/posts/3',
    'https://user:secret@example.org', 'user@example.org', 'example.org/a~b'
  ]) assert.equal(boardAddress(address), undefined, address)
})
