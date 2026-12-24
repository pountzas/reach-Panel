import { writeFileSync } from 'node:fs'

const capturePath = process.env.MOCK_CAPTURE_FILE ?? ''
const mode = process.env.MOCK_FETCH_MODE ?? 'ok'

globalThis.fetch = async (url, init) => {
  if (capturePath) {
    const headers = init?.headers ?? {}
    const normalized =
      headers instanceof Headers
        ? Object.fromEntries(headers.entries())
        : { ...headers }
    writeFileSync(
      capturePath,
      JSON.stringify({
        url: String(url),
        headers: normalized,
        body: typeof init?.body === 'string' ? init.body : '',
      }),
      'utf8',
    )
  }
  if (mode === 'netfail') {
    throw new TypeError('fetch failed')
  }
  if (mode === '500') {
    return new Response('nope', { status: 500 })
  }
  return new Response('{"ok":true}', { status: 200 })
}