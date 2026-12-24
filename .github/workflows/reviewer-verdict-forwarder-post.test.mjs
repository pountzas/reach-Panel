// Executes reviewer-verdict-forwarder-post.mjs with a local HTTPS stub webhook.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer as createHttpsServer } from 'node:https'
import { createHmac } from 'node:crypto'
import { spawnSync, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const postScript = join(here, 'reviewer-verdict-forwarder-post.mjs')
const STUB_SECRET = 'stub-coder-webhook-secret'

function selfSignedTlsOptions() {
  const dir = mkdtempSync(join(tmpdir(), 'rvf-tls-'))
  const keyPath = join(dir, 'key.pem')
  const certPath = join(dir, 'cert.pem')
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
    ],
    { stdio: 'ignore' },
  )
  return {
    key: readFileSync(keyPath, 'utf8'),
    cert: readFileSync(certPath, 'utf8'),
  }
}

function runPost(env, { tlsReject = '0' } = {}) {
  return spawnSync(process.execPath, [postScript], {
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_TLS_REJECT_UNAUTHORIZED: tlsReject,
      ...env,
    },
  })
}

function startStubWebhook() {
  const tls = selfSignedTlsOptions()
  /** @type {{ headers: Record<string, string>, body: string, count: number }} */
  const calls = { headers: {}, body: '', count: 0 }
  let statusCode = 200
  let responseBody = '{"ok":true}'

  const server = createHttpsServer(tls, (req, res) => {
    calls.count += 1
    calls.headers = Object.fromEntries(
      Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), String(v)]),
    )
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      calls.body = Buffer.concat(chunks).toString('utf8')
      res.writeHead(statusCode, { 'Content-Type': 'application/json' })
      res.end(responseBody)
    })
  })

  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      if (!addr || typeof addr === 'string') {
        reject(new Error('stub listen failed'))
        return
      }
      resolve({
        url: `https://127.0.0.1:${addr.port}/hook`,
        calls,
        setResponse(code, body = '') {
          statusCode = code
          responseBody = body
        },
        close() {
          return new Promise((r) => server.close(() => r()))
        },
      })
    })
  })
}

test('post.mjs exits 0 when webhook URL or secret is missing', () => {
  const missingUrl = runPost({
    WEBHOOK_URL: '',
    CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
    REPO: 'pountzas/stub',
    PR_NUMBER: '1',
    REVIEW_ID: '9',
    REVIEW_STATE: 'APPROVED',
    HEAD_SHA: 'abc',
  })
  assert.equal(missingUrl.status, 0)
  assert.match(missingUrl.stdout + missingUrl.stderr, /::notice::/)

  const missingSecret = runPost({
    WEBHOOK_URL: 'https://example.invalid/hook',
    CODER_REVIEW_WEBHOOK_SECRET: '',
    REPO: 'pountzas/stub',
    PR_NUMBER: '1',
    REVIEW_ID: '9',
    REVIEW_STATE: 'APPROVED',
    HEAD_SHA: 'abc',
  })
  assert.equal(missingSecret.status, 0)
})

test('post.mjs skip path does not POST', async () => {
  const stub = await startStubWebhook()
  try {
    const res = runPost({
      WEBHOOK_URL: stub.url,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/stub',
      PR_NUMBER: '7',
      REVIEW_ID: '42',
      REVIEW_STATE: 'COMMENTED',
      REVIEW_BODY_JSON: '"Looks fine"',
      HEAD_SHA: 'deadbeef',
    })
    assert.equal(res.status, 0)
    assert.equal(stub.calls.count, 0)
    assert.match(res.stdout, /Skip:/)
  } finally {
    await stub.close()
  }
})

test('post.mjs does not POST for REVIEW_BODY_JSON null on COMMENTED', async () => {
  const stub = await startStubWebhook()
  try {
    const res = runPost({
      WEBHOOK_URL: stub.url,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/stub',
      PR_NUMBER: '7',
      REVIEW_ID: '42',
      REVIEW_STATE: 'COMMENTED',
      REVIEW_BODY_JSON: 'null',
      HEAD_SHA: 'deadbeef',
    })
    assert.equal(res.status, 0)
    assert.equal(stub.calls.count, 0)
  } finally {
    await stub.close()
  }
})

test('post.mjs forwards bold Reviewer header with signature headers', async () => {
  const stub = await startStubWebhook()
  try {
    const res = runPost({
      WEBHOOK_URL: stub.url,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/reach-Panel',
      PR_NUMBER: '500',
      REVIEW_ID: '6497402475',
      REVIEW_STATE: 'COMMENTED',
      REVIEW_BODY_JSON: JSON.stringify('**Reviewer**\nVerdict: WAIT'),
      HEAD_SHA: '87d3f1a382cb28285439fdc07bb204900a012d8e',
    })
    assert.equal(res.status, 0, res.stderr)
    assert.equal(stub.calls.count, 1)
    const parsed = JSON.parse(stub.calls.body)
    assert.deepEqual(parsed, {
      repo: 'pountzas/reach-Panel',
      pr: 500,
      review_id: 6497402475,
      state: 'COMMENTED',
      head_sha: '87d3f1a382cb28285439fdc07bb204900a012d8e',
    })
    assert.match(stub.calls.headers.authorization ?? '', /^Bearer /)
    assert.ok(stub.calls.headers.authorization?.includes(STUB_SECRET) === false)
    const expectedSig =
      'sha256=' +
      createHmac('sha256', STUB_SECRET).update(stub.calls.body).digest('hex')
    assert.equal(stub.calls.headers['x-hub-signature-256'], expectedSig)
  } finally {
    await stub.close()
  }
})

test('post.mjs exits 1 on non-2xx webhook response', async () => {
  const stub = await startStubWebhook()
  stub.setResponse(500, 'nope')
  try {
    const res = runPost({
      WEBHOOK_URL: stub.url,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/stub',
      PR_NUMBER: '3',
      REVIEW_ID: '11',
      REVIEW_STATE: 'APPROVED',
      HEAD_SHA: 'sha',
    })
    assert.notEqual(res.status, 0)
    assert.match(res.stderr, /::error::.*HTTP 500/)
    assert.equal(stub.calls.count, 1)
  } finally {
    await stub.close()
  }
})

test('post.mjs rejects non-https webhook URL', () => {
  const res = runPost({
    WEBHOOK_URL: 'http://127.0.0.1/hook',
    CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
    REPO: 'pountzas/stub',
    PR_NUMBER: '1',
    REVIEW_ID: '9',
    REVIEW_STATE: 'APPROVED',
    HEAD_SHA: 'abc',
  })
  assert.notEqual(res.status, 0)
  assert.match(res.stderr, /::error::.*https/i)
})