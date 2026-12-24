// Executes reviewer-verdict-forwarder-post.mjs with a fetch stub (--import).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const postScript = join(here, 'reviewer-verdict-forwarder-post.mjs')
const fetchStub = join(here, 'reviewer-verdict-forwarder-post-fetch-stub.mjs')
const STUB_SECRET = 'stub-coder-webhook-secret'
const HTTPS_HOOK = 'https://example.invalid/coder-review-hook'

function runPost(env, { mockFetch = false } = {}) {
  const args = mockFetch
    ? ['--import', pathToFileURL(fetchStub).href, postScript]
    : [postScript]
  return spawnSync(process.execPath, args, {
    encoding: 'utf8',
    env: { ...process.env, ...env },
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
    WEBHOOK_URL: HTTPS_HOOK,
    CODER_REVIEW_WEBHOOK_SECRET: '',
    REPO: 'pountzas/stub',
    PR_NUMBER: '1',
    REVIEW_ID: '9',
    REVIEW_STATE: 'APPROVED',
    HEAD_SHA: 'abc',
  })
  assert.equal(missingSecret.status, 0)
})

test('post.mjs does not POST a verdict review from a non-Reviewer author', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rvf-cap-'))
  const capture = join(dir, 'capture.json')
  const res = runPost(
    {
      MOCK_CAPTURE_FILE: capture,
      MOCK_FETCH_MODE: 'ok',
      WEBHOOK_URL: HTTPS_HOOK,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/stub',
      PR_NUMBER: '7',
      REVIEW_ID: '42',
      REVIEW_STATE: 'APPROVED',
      REVIEW_AUTHOR: 'coderabbitai',
      REVIEWER_LOGIN: 'pountzas',
      HEAD_SHA: 'deadbeef',
    },
    { mockFetch: true },
  )
  assert.equal(res.status, 0)
  assert.equal(existsSync(capture), false)
  assert.match(res.stdout, /Skip:/)
})

test('post.mjs skip path does not POST', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rvf-cap-'))
  const capture = join(dir, 'capture.json')
  const res = runPost(
    {
      MOCK_CAPTURE_FILE: capture,
      MOCK_FETCH_MODE: 'ok',
      WEBHOOK_URL: HTTPS_HOOK,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/stub',
      PR_NUMBER: '7',
      REVIEW_ID: '42',
      REVIEW_STATE: 'COMMENTED',
      REVIEW_AUTHOR: 'pountzas',
      REVIEW_BODY_JSON: '"Looks fine"',
      HEAD_SHA: 'deadbeef',
    },
    { mockFetch: true },
  )
  assert.equal(res.status, 0)
  assert.equal(existsSync(capture), false)
  assert.match(res.stdout, /Skip:/)
})

test('post.mjs does not POST for REVIEW_BODY_JSON null on COMMENTED', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rvf-cap-'))
  const capture = join(dir, 'capture.json')
  const res = runPost(
    {
      MOCK_CAPTURE_FILE: capture,
      WEBHOOK_URL: HTTPS_HOOK,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/stub',
      PR_NUMBER: '7',
      REVIEW_ID: '42',
      REVIEW_STATE: 'COMMENTED',
      REVIEW_AUTHOR: 'pountzas',
      REVIEW_BODY_JSON: 'null',
      HEAD_SHA: 'deadbeef',
    },
    { mockFetch: true },
  )
  assert.equal(res.status, 0)
  assert.equal(existsSync(capture), false)
})

test('post.mjs forwards bold Reviewer header with signature headers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rvf-cap-'))
  const capture = join(dir, 'capture.json')
  const res = runPost(
    {
      MOCK_CAPTURE_FILE: capture,
      MOCK_FETCH_MODE: 'ok',
      WEBHOOK_URL: HTTPS_HOOK,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/reach-Panel',
      PR_NUMBER: '500',
      REVIEW_ID: '6497402475',
      REVIEW_STATE: 'COMMENTED',
      REVIEW_AUTHOR: 'pountzas',
      REVIEW_BODY_JSON: JSON.stringify('**Reviewer**\nVerdict: WAIT'),
      HEAD_SHA: '87d3f1a382cb28285439fdc07bb204900a012d8e',
    },
    { mockFetch: true },
  )
  assert.equal(res.status, 0, res.stderr)
  const recorded = JSON.parse(readFileSync(capture, 'utf8'))
  const parsed = JSON.parse(recorded.body)
  assert.deepEqual(parsed, {
    repo: 'pountzas/reach-Panel',
    pr: 500,
    review_id: 6497402475,
    state: 'COMMENTED',
    head_sha: '87d3f1a382cb28285439fdc07bb204900a012d8e',
  })
  assert.equal(recorded.headers.Authorization, `Bearer ${STUB_SECRET}`)
  assert.equal((res.stdout + res.stderr).includes(STUB_SECRET), false)
  const expectedSig =
    'sha256=' + createHmac('sha256', STUB_SECRET).update(recorded.body).digest('hex')
  assert.equal(recorded.headers['X-Hub-Signature-256'], expectedSig)
})

test('post.mjs exits 1 when the webhook returns a redirect', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rvf-cap-'))
  const capture = join(dir, 'capture.json')
  const res = runPost(
    {
      MOCK_CAPTURE_FILE: capture,
      MOCK_FETCH_MODE: 'redirect',
      WEBHOOK_URL: HTTPS_HOOK,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/stub',
      PR_NUMBER: '3',
      REVIEW_ID: '11',
      REVIEW_STATE: 'APPROVED',
      REVIEW_AUTHOR: 'pountzas',
      HEAD_SHA: 'sha',
    },
    { mockFetch: true },
  )
  assert.notEqual(res.status, 0, 'a 301/302 must fail instead of following the redirect')
  assert.match(res.stderr, /::error::.*HTTP 302/)
  const recorded = JSON.parse(readFileSync(capture, 'utf8'))
  assert.equal(recorded.redirect, 'manual')
})

test('post.mjs exits 1 on non-2xx webhook response', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rvf-cap-'))
  const capture = join(dir, 'capture.json')
  const res = runPost(
    {
      MOCK_CAPTURE_FILE: capture,
      MOCK_FETCH_MODE: '500',
      WEBHOOK_URL: HTTPS_HOOK,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/stub',
      PR_NUMBER: '3',
      REVIEW_ID: '11',
      REVIEW_STATE: 'APPROVED',
      REVIEW_AUTHOR: 'pountzas',
      HEAD_SHA: 'sha',
    },
    { mockFetch: true },
  )
  assert.notEqual(res.status, 0)
  assert.match(res.stderr, /::error::.*HTTP 500/)
})

test('post.mjs rejects non-https webhook URL', () => {
  const res = runPost({
    WEBHOOK_URL: 'http://127.0.0.1/hook',
    CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
    REPO: 'pountzas/stub',
    PR_NUMBER: '1',
    REVIEW_ID: '9',
    REVIEW_STATE: 'APPROVED',
    REVIEW_AUTHOR: 'pountzas',
    HEAD_SHA: 'abc',
  })
  assert.notEqual(res.status, 0)
  assert.match(res.stderr, /::error::.*https/i)
})

test('post.mjs annotates network fetch failures', () => {
  const res = runPost(
    {
      MOCK_FETCH_MODE: 'netfail',
      WEBHOOK_URL: HTTPS_HOOK,
      CODER_REVIEW_WEBHOOK_SECRET: STUB_SECRET,
      REPO: 'pountzas/stub',
      PR_NUMBER: '3',
      REVIEW_ID: '11',
      REVIEW_STATE: 'APPROVED',
      REVIEW_AUTHOR: 'pountzas',
      HEAD_SHA: 'sha',
    },
    { mockFetch: true },
  )
  assert.notEqual(res.status, 0)
  assert.match(res.stderr, /::error::Coder review webhook request failed:/)
})