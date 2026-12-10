import { BoardHttpError } from 'zen-bridge'

// Every read from a board passes through this gate, so no board sees more
// than the client is willing to send, whichever page or feature asked.
//
//   foreground  reads the user is waiting on (a page, a post, an album).
//               Up to two in flight per board, started as soon as a slot is free.
//   background  work the user did not ask for at this moment (copying favorites).
//               Runs only when the board has nothing else in flight, and no more
//               than one request per `backgroundGap` milliseconds.
//
// A board that answers 429 or 5xx is paused, with backoff that doubles up to
// five minutes. Foreground reads still waiting are failed at once with a
// message, rather than queued behind a pause. Background work waits.

export type Lane = 'foreground' | 'background'

export const boardPacing = {
  foregroundConcurrency: 2,
  backgroundGap: 1000,
  firstPause: 30_000,
  maxPause: 300_000
}

export class BoardPausedError extends Error {
  readonly seconds: number
  constructor(board: string, seconds: number) {
    super(`${board} asked Tanaka to slow down. Trying again in ${seconds} seconds.`)
    this.name = 'BoardPausedError'
    this.seconds = seconds
  }
}

interface Task {
  lane: Lane
  start(): void
  fail(reason: unknown): void
}

interface BoardState {
  active: number
  lastBackground: number
  waiting: Task[]
  pausedUntil: number
  strikes: number
  timer?: ReturnType<typeof setTimeout>
}

const boards = new Map<string, BoardState>()

function stateFor(key: string) {
  let state = boards.get(key)
  if (!state) {
    state = { active: 0, lastBackground: 0, waiting: [], pausedUntil: 0, strikes: 0 }
    boards.set(key, state)
  }
  return state
}

function overloaded(reason: unknown) {
  return reason instanceof BoardHttpError && (reason.status === 429 || reason.status >= 500)
}

/** Milliseconds a board is paused for, or 0. */
export function boardPausedFor(key: string) {
  return Math.max(0, (boards.get(key)?.pausedUntil ?? 0) - Date.now())
}

function pause(key: string, state: BoardState) {
  state.strikes++
  const wait = Math.min(boardPacing.maxPause, boardPacing.firstPause * 2 ** (state.strikes - 1))
  state.pausedUntil = Date.now() + wait
  const seconds = Math.round(wait / 1000)
  // Foreground reads fail now; background work stays queued for the resume.
  state.waiting = state.waiting.filter((task) => {
    if (task.lane === 'background') return true
    task.fail(new BoardPausedError(key, seconds))
    return false
  })
  schedule(key, state, wait)
}

function schedule(key: string, state: BoardState, delay: number) {
  clearTimeout(state.timer)
  state.timer = setTimeout(() => pump(key), Math.max(0, delay))
}

function pump(key: string) {
  const state = stateFor(key)
  clearTimeout(state.timer)
  state.timer = undefined
  const now = Date.now()
  if (state.pausedUntil > now) return schedule(key, state, state.pausedUntil - now)

  const foreground = state.waiting.findIndex((task) => task.lane === 'foreground')
  if (foreground >= 0) {
    if (state.active < boardPacing.foregroundConcurrency) {
      const [task] = state.waiting.splice(foreground, 1)
      task.start()
      return pump(key)
    }
    return
  }

  const background = state.waiting.findIndex((task) => task.lane === 'background')
  if (background >= 0 && state.active === 0) {
    const wait = state.lastBackground + boardPacing.backgroundGap - now
    if (wait > 0) return schedule(key, state, wait)
    const [task] = state.waiting.splice(background, 1)
    state.lastBackground = now
    task.start()
  }
}

/**
 * Runs `work` once the board has room for this lane. Resolves or rejects with
 * the work's result. An aborted signal removes a task that has not started.
 */
export function gated<T>(key: string, lane: Lane, work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const state = stateFor(key)
    const task: Task = {
      lane,
      start() {
        state.active++
        work().then((value) => {
          state.strikes = 0
          resolve(value)
        }, (reason) => {
          if (overloaded(reason)) pause(key, state)
          reject(reason)
        }).finally(() => {
          state.active--
          pump(key)
        })
      },
      fail: reject
    }
    const onAbort = () => {
      const index = state.waiting.indexOf(task)
      if (index >= 0) {
        state.waiting.splice(index, 1)
        reject(new DOMException('The read was cancelled.', 'AbortError'))
      }
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    if (signal?.aborted) return onAbort()
    state.waiting.push(task)
    pump(key)
  })
}
