export async function tanakaRequest<T>(
  path: string,
  method = 'GET',
  body?: object,
  csrfToken?: string
): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' })
  if (body) headers.set('Content-Type', 'application/json')
  if (csrfToken) headers.set('X-CSRF-TOKEN', csrfToken)

  const response = await fetch('/tanaka-api' + path, {
    method,
    headers,
    body: body && JSON.stringify(body)
  })
  const data = await response.json().catch(() => undefined)
  if (!response.ok || !data) {
    throw new Error(data?.message || 'Could not reach the Tanaka server.')
  }
  return data as T
}
