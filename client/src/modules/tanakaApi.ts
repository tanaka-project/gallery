import { markApi, offlineStatus } from '@/modules/offlineStatus'

/** Network-level failures throw a TypeError; HTTP answers are never treated as offline. */
export function isNetworkFailure(reason: unknown) {
  return reason instanceof TypeError
}

export async function tanakaRequest<T>(
  path: string,
  method = 'GET',
  body?: object,
  csrfToken?: string
): Promise<T> {
  if (!offlineStatus.online) {
    throw new TypeError('Offline')
  }
  const headers = new Headers({ Accept: 'application/json' })
  if (body) headers.set('Content-Type', 'application/json')
  if (csrfToken) headers.set('X-CSRF-TOKEN', csrfToken)

  let response: Response
  try {
    response = await fetch('/tanaka-api' + path, {
      method,
      headers,
      body: body && JSON.stringify(body)
    })
  } catch (reason) {
    markApi(false)
    throw reason
  }
  markApi(true)
  const data = await response.json().catch(() => undefined)
  if (!response.ok || !data) {
    throw Object.assign(new Error(data?.message || 'Could not reach the Tanaka server.'), {
      status: response.status,
      pictureNumber: data?.pictureNumber,
      reauthenticate: data?.reauthenticate === true,
      permanent: data?.permanent === true
    })
  }
  return data as T
}

export async function tanakaUpload<T>(
  path: string,
  body: FormData,
  csrfToken?: string,
  signal?: AbortSignal
): Promise<T> {
  if (!offlineStatus.online) {
    throw new TypeError('Offline')
  }
  const headers = new Headers({ Accept: 'application/json' })
  if (csrfToken) headers.set('X-CSRF-TOKEN', csrfToken)

  let response: Response
  try {
    response = await fetch('/tanaka-api' + path, {
      method: 'POST',
      headers,
      body,
      signal
    })
  } catch (reason) {
    if (!(reason instanceof DOMException && reason.name === 'AbortError')) markApi(false)
    throw reason
  }
  markApi(true)
  const data = await response.json().catch(() => undefined)
  if (!response.ok || !data) {
    throw Object.assign(new Error(data?.message || 'Could not reach the Tanaka server.'), {
      status: response.status,
      reauthenticate: data?.reauthenticate === true,
      permanent: data?.permanent === true
    })
  }
  return data as T
}

export async function tanakaFetchBlob(
  path: string,
  body: object,
  csrfToken?: string,
  signal?: AbortSignal
): Promise<Blob> {
  if (!offlineStatus.online) {
    throw new TypeError('Offline')
  }
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (csrfToken) headers.set('X-CSRF-TOKEN', csrfToken)

  let response: Response
  try {
    response = await fetch('/tanaka-api' + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal
    })
  } catch (reason) {
    if (!(reason instanceof DOMException && reason.name === 'AbortError')) markApi(false)
    throw reason
  }
  markApi(true)
  if (!response.ok) {
    const data = await response.json().catch(() => undefined)
    throw Object.assign(new Error(data?.message || 'Could not fetch that image URL.'), {
      status: response.status
    })
  }
  return response.blob()
}
