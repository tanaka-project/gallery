import assert from 'node:assert/strict'
import test from 'node:test'
import { noteDeclaration, noteFontFamily, permittedProperty } from '../src/modules/noteMarkup.ts'

test('longhands pass under the shorthand an author wrote', () => {
  assert.equal(permittedProperty('white-space-collapse'), 'white-space')
  assert.equal(permittedProperty('text-wrap-mode'), 'text-wrap')
  assert.equal(permittedProperty('text-decoration-line'), 'text-decoration')
  assert.equal(permittedProperty('background-position-x'), 'background')
  assert.equal(permittedProperty('border-top-left-radius'), 'border-top-left-radius')
  assert.equal(permittedProperty('mask-image'), '-webkit-mask')
  assert.equal(permittedProperty('position-anchor'), undefined)
  assert.equal(permittedProperty('cursor'), undefined)
  assert.equal(permittedProperty('content'), undefined)
})

test('values keep Danbooru functions and never load resources', () => {
  assert.equal(noteDeclaration('transform', 'rotate(20deg) translate(-50%, 1em)'), 'rotate(20deg) translate(-50%, 1em)')
  assert.equal(noteDeclaration('filter', 'drop-shadow(0 0 2px black)'), 'drop-shadow(0 0 2px black)')
  assert.equal(noteDeclaration('width', 'calc(100% - 2em)'), 'calc(100% - 2em)')
  assert.equal(noteDeclaration('color', 'rgb(0 0 0 / 50%)'), 'rgb(0 0 0 / 50%)')
  assert.equal(noteDeclaration('font-family', '"メイリオ", sans-serif'), '"メイリオ", sans-serif')
  assert.equal(noteDeclaration('background-image', 'url(https://example.com/a.png)'), undefined)
  assert.equal(noteDeclaration('background-image', 'image-set("a.png" 1x)'), undefined)
  assert.equal(noteDeclaration('font-family', '"\\61 bc"'), undefined)
  assert.equal(noteDeclaration('width', 'expression(alert(1))'), undefined)
})

test('positioning stays within the note', () => {
  assert.equal(noteDeclaration('position', 'absolute'), 'absolute')
  assert.equal(noteDeclaration('position', 'relative'), 'relative')
  assert.equal(noteDeclaration('position', 'fixed'), undefined)
  assert.equal(noteDeclaration('position', 'sticky'), undefined)
  assert.equal(noteDeclaration('display', 'inline-flex'), 'inline-flex')
  assert.equal(noteDeclaration('display', 'contents'), undefined)
})

test('Danbooru variables map to the theme and unknown ones drop', () => {
  assert.equal(noteDeclaration('color', 'var(--link-color)'), 'hsl(var(--link))')
  assert.equal(noteDeclaration('color', 'var(--anything)'), undefined)
  assert.equal(noteDeclaration('width', 'calc(var(--link-color) * 2)'), undefined)
})

test('Danbooru font names resolve to their Google families', () => {
  assert.deepEqual(noteFontFamily('print'), { value: '"Kalam"', families: ['Kalam'] })
  assert.deepEqual(noteFontFamily('"slab sans", serif'), { value: '"Anton", serif', families: ['Anton'] })
  assert.deepEqual(noteFontFamily('Comic Sans MS'), { value: '"Comic Relief"', families: ['Comic Relief'] })
  assert.deepEqual(noteFontFamily('scary'), { value: '"Mansalva"', families: ['Mansalva'] })
  assert.deepEqual(noteFontFamily('Georgia, serif'), { value: 'Georgia, serif', families: [] })
})
