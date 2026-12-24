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
        redirect: init?.redirect ?? 'follow',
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
  if (mode === 'redirect') {
    // Default fetch follows 301/302 and can turn POST into GET. Manual mode
    // must surface the redirect so the non-2xx check fails the job.
    if ((init?.redirect ?? 'follow') === 'manual') {
      return new Response('', { status: 302, headers: { Location: 'https://example.invalid/elsewhere' } })
    }
    return new Response('{"ok":true}', { status: 200 })
  }
  return new Response('{"ok":true}', { status: 200 })
}