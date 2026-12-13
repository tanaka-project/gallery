import { tanakaRequest } from '@/modules/tanakaApi'
import { withConfirmation } from '@/modules/confirmIdentity'
import { useAuthStore, type AccountSession } from '@/stores/auth'

/** A signed-in device: one of the account's sessions on the server. */
export interface DeviceSession {
  id: string
  current: boolean
  ipAddress: string
  userAgent: string
  lastActive: string
}

const sessionsPath = '/account/sessions'

export async function listDevices() {
  return (await tanakaRequest<{ sessions: DeviceSession[] }>(sessionsPath)).sessions
}

/** Signs out one other device. Remembered devices sign in again when their session ends. */
export async function signOutDevice(id: string) {
  const auth = useAuthStore()
  // Signing a device out can issue this device's session again, with a new CSRF token.
  auth.$patch(await withConfirmation(() =>
    tanakaRequest<AccountSession>(`${sessionsPath}/${encodeURIComponent(id)}`, 'DELETE', undefined, auth.csrfToken)))
}

export async function signOutOtherDevices() {
  const auth = useAuthStore()
  auth.$patch(await withConfirmation(() =>
    tanakaRequest<AccountSession>(`${sessionsPath}/others`, 'DELETE', undefined, auth.csrfToken)))
}

const browsers: [RegExp, string][] = [
  [/Edg(A|iOS)?\//, 'Edge'], [/OPR\//, 'Opera'], [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'], [/Safari\//, 'Safari']
]
const systems: [RegExp, string][] = [
  [/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Mac OS X|Macintosh/, 'Mac'],
  [/Windows/, 'Windows'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']
]

/** Names a device by its browser and system, such as "Safari on iPhone". */
export function deviceLabel(userAgent: string) {
  const browser = browsers.find(([pattern]) => pattern.test(userAgent))?.[1]
  const system = systems.find(([pattern]) => pattern.test(userAgent))?.[1]
  if (browser && system) return `${browser} on ${system}`
  return browser ?? system ?? 'Unknown device'
}
