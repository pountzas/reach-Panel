// Contract test for review-gate.yml: a webhook POST that does not succeed must
// fail the job with a clear ::error:: message, and the secret must never be printed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const here = dirname(fileURLToPath(import.meta.url))
const yaml = readFileSync(join(here, 'review-gate.yml'), 'utf8')
const STUB_SECRET = 'stub-secret-value-not-real'

// Pull the single "run: |" block out of the workflow and strip its indentation.
function runScript() {
  const lines = yaml.split('\n')
  const start = lines.findIndex((l) => /^\s*run: \|\s*$/.test(l))
  assert.notEqual(start, -1, 'review-gate.yml must have a run: | block')
  const indent = lines[start].match(/^\s*/)[0].length + 2
  const body = []
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== '' && line.match(/^\s*/)[0].length < indent) break
    body.push(line.slice(indent))
  }
  return body.join('\n')
}

const GH_STUB = [
  '#!/usr/bin/env bash',
  'if [ "$1" = "pr" ] && [ "$2" = "view" ]; then',
  '  echo \'{"author":{"login":"pountzas"},"isDraft":false,"state":"OPEN","baseRefName":"dev","headRefName":"feat/x","headRefOid":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","reviews":[],"statusCheckRollup":[{"__typename":"CheckRun","name":"test","status":"COMPLETED","conclusion":"SUCCESS"}]}\'',
  '  exit 0',
  'fi',
  'exit 1',
  '',
].join('\n')

// Fake curl: honours -o and -w like the real one; --fail exits 22 on HTTP errors.
const CURL_STUB = [
  '#!/usr/bin/env bash',
  'out=""; fmt=""; prev=""; fail=0',
  'for a in "$@"; do',
  '  [ "$prev" = "-o" ] && out="$a"',
  '  [ "$prev" = "-w" ] && fmt="$a"',
  '  case "$a" in --fail|--fail-with-body|-f) fail=1 ;; esac',
  '  prev="$a"',
  'done',
  'emit() { if [ -n "$out" ]; then printf \'%s\' "$1" > "$out"; else printf \'%s\' "$1"; fi; [ -n "$fmt" ] && printf \'%s\' "$2"; }',
  'case "$SCENARIO" in',
  '  ok) emit \'{"success":true,"runUuid":"stub"}\' 200; exit 0 ;;',
  '  401) emit \'{"code":"error","message":"Invalid API key"}\' 401; [ "$fail" = 1 ] && exit 22; exit 0 ;;',
  '  500) emit \'internal error\' 500; [ "$fail" = 1 ] && exit 22; exit 0 ;;',
  '  netfail) emit \'\' 000; exit 7 ;;',
  'esac',
  '',
].join('\n')

function runGate(scenario, { secret = STUB_SECRET } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'review-gate-test-'))
  try {
    mkdirSync(join(dir, 'bin'))
    writeFileSync(join(dir, 'bin', 'gh'), GH_STUB)
    writeFileSync(join(dir, 'bin', 'curl'), CURL_STUB)
    chmodSync(join(dir, 'bin', 'gh'), 0o755)
    chmodSync(join(dir, 'bin', 'curl'), 0o755)
    writeFileSync(join(dir, 'step.sh'), runScript())
    const res = spawnSync('bash', ['--noprofile', '--norc', '-e', '-o', 'pipefail', join(dir, 'step.sh')], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: join(dir, 'bin') + ':' + process.env.PATH,
        SCENARIO: scenario,
        REPO: 'pountzas/stub',
        EVENT_NAME: 'pull_request',
        EVENT_ACTION: 'synchronize',
        PR_NUMBER: '7',
        REVIEWER_WEBHOOK_SECRET: secret,
        WEBHOOK_URL: 'https://example.invalid/webhook',
        RUN_URL: 'https://example.invalid/run',
      },
    })
    const output = String(res.stdout) + String(res.stderr)
    assert.match(output, /REVIEW first/, 'stub PR should reach a REVIEW first verdict')
    assert.ok(!output.includes(STUB_SECRET), 'the webhook secret must never be printed')
    return { code: res.status, output }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('review gate passes when the Reviewer webhook accepts the POST (2xx)', () => {
  const { code } = runGate('ok')
  assert.equal(code, 0)
})

test('review gate fails loudly when the webhook returns 401 (secret mismatch)', () => {
  const { code, output } = runGate('401')
  assert.notEqual(code, 0, 'a 401 must fail the job')
  assert.match(output, /::error::.*HTTP 401/)
  assert.match(output, /::error::.*REVIEWER_WEBHOOK_SECRET/)
})

test('review gate fails loudly when the webhook returns 500', () => {
  const { code, output } = runGate('500')
  assert.notEqual(code, 0, 'a 5xx must fail the job')
  assert.match(output, /::error::.*HTTP 500/)
})

test('review gate fails loudly when the webhook cannot be reached', () => {
  const { code, output } = runGate('netfail')
  assert.notEqual(code, 0, 'a network error must fail the job')
  assert.match(output, /::error::.*Reviewer webhook/)
})

test('review gate fails loudly when REVIEWER_WEBHOOK_SECRET is not set', () => {
  const { code, output } = runGate('ok', { secret: '' })
  assert.notEqual(code, 0, 'a missing secret must fail the job instead of skipping silently')
  assert.match(output, /::error::REVIEWER_WEBHOOK_SECRET is not set/)
})
