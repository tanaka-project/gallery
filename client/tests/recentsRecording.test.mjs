import test from 'node:test'
import assert from 'node:assert/strict'
import { recordingState } from '../src/modules/recentsRecording.ts'

for (const [post, search, status, after] of [
  [true, true, 'on', ''],
  [true, false, 'no-search', 'Searches'],
  [false, true, 'no-post', 'Viewed posts'],
  [false, false, 'off', 'Saving']
]) {
  test(`Recents ${status} with and without Private session`, () => {
    const settings = Object.freeze({ post, search })
    const paused = recordingState(settings, true)
    assert.equal(paused.status, 'paused')
    assert.equal(paused.post, false)
    assert.equal(paused.search, false)
    assert.equal(paused.after.split(' stay')[0], after)

    const active = recordingState(settings, false)
    assert.equal(active.status, status)
    assert.equal(active.post, post)
    assert.equal(active.search, search)
    assert.equal(Boolean(active.message), status !== 'on')
    assert.equal(active.after, '')
  })
}
