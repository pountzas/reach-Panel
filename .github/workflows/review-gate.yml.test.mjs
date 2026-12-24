// Contract test for review-gate.yml: a webhook POST that does not succeed must
// fail the job with a clear ::error:: message, and the secret must never be printed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, delimiter as pathDelimiter } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const here = dirname(fileURLToPath(import.meta.url))
const yaml = readFileSync(join(here, 'review-gate.yml'), 'utf8')
const STUB_SECRET = 'stub-secret-value-not-real'

function bashExecutable() {
  if (process.platform !== 'win32') return 'bash'
  const candidates = [
    process.env.BASH_EXE,
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
  ].filter(Boolean)
  for (const candidate of candidates) {
    try {
      if (spawnSync(candidate, ['--version'], { encoding: 'utf8' }).status === 0) return candidate
    } catch {
      // try next candidate
    }
  }
  return 'bash'
}

/** Git Bash on Windows needs MSYS paths and ':' separators in PATH. */
function toMsysPath(segment) {
  return segment.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`)
}

function bashPath(...leading) {
  const parts = leading.filter(Boolean).map((p) => toMsysPath(p))
  for (const segment of (process.env.PATH ?? '').split(pathDelimiter)) {
    if (segment) parts.push(toMsysPath(segment))
  }
  return parts.join(':')
}

function resolvePython3ForBash() {
  if (process.platform !== 'win32') return null
  const r = spawnSync('where.exe', ['python'], { encoding: 'utf8' })
  const line = r.stdout?.split(/\r?\n/).find((entry) => entry && !/WindowsApps/i.test(entry))
  return line?.trim() ?? null
}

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

const GH_PR_REVIEW =
  '{"author":{"login":"pountzas"},"isDraft":false,"state":"OPEN","baseRefName":"dev","headRefName":"feat/x","headRefOid":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","reviews":[],"statusCheckRollup":[{"__typename":"CheckRun","name":"test","status":"COMPLETED","conclusion":"SUCCESS"}]}'

const GH_PR_WAIT_IN_PROGRESS =
  '{"author":{"login":"pountzas"},"isDraft":false,"state":"OPEN","baseRefName":"dev","headRefName":"feat/x","headRefOid":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","reviews":[],"statusCheckRollup":[{"__typename":"CheckRun","name":"build","status":"IN_PROGRESS"}]}'

const GH_STUB = [
  '#!/usr/bin/env bash',
  'if [ "$1" = "pr" ] && [ "$2" = "view" ]; then',
  '  if [ -n "${GH_PR_JSON_FILE:-}" ] && [ -f "$GH_PR_JSON_FILE" ]; then cat "$GH_PR_JSON_FILE"; else',
  `    echo '${GH_PR_REVIEW}'`,
  '  fi',
  '  exit 0',
  'fi',
  'exit 1',
  '',
].join('\n')

// Fake curl: honours -o/-w; with --retry replays conn-then-ok like curl retries connrefused.
const CURL_STUB = [
  '#!/usr/bin/env bash',
  'out=""; fmt=""; prev=""; fail=0; retry=0; retry_delay=0; connrefused=0',
  'for a in "$@"; do',
  '  [ "$prev" = "-o" ] && out="$a"',
  '  [ "$prev" = "-w" ] && fmt="$a"',
  '  [ "$prev" = "--retry" ] && retry="$a"',
  '  [ "$prev" = "--retry-delay" ] && retry_delay="$a"',
  '  case "$a" in --fail|--fail-with-body|-f) fail=1 ;; --retry-connrefused) connrefused=1 ;; esac',
  '  prev="$a"',
  'done',
  'http_out=""; emit() { if [ -n "$out" ]; then printf \'%s\' "$1" > "$out"; else printf \'%s\' "$1"; fi; http_out="$2"; }',
  'finish() { [ -n "$fmt" ] && [ -n "$http_out" ] && printf \'%s\' "$http_out"; }',
  'attempt_conn_then_ok() {',
  '  local n=0',
  '  [ -n "${CURL_ATTEMPT_FILE:-}" ] && [ -f "$CURL_ATTEMPT_FILE" ] && n=$(cat "$CURL_ATTEMPT_FILE")',
  '  n=$((n + 1)); [ -n "${CURL_ATTEMPT_FILE:-}" ] && echo "$n" > "$CURL_ATTEMPT_FILE"',
  '  if [ "$n" -le 1 ]; then emit \'\' 000; return 7; fi',
  '  emit \'{"success":true,"runUuid":"stub"}\' 200; return 0',
  '}',
  'run_once() {',
  '  case "$SCENARIO" in',
  '    ok) emit \'{"success":true,"runUuid":"stub"}\' 200; return 0 ;;',
  '    401) emit \'{"code":"error","message":"Invalid API key"}\' 401; [ "$fail" = 1 ] && return 22; return 0 ;;',
  '    403) emit \'{"code":"forbidden","message":"scope denied"}\' 403; [ "$fail" = 1 ] && return 22; return 0 ;;',
  '    500) emit \'internal error\' 500; [ "$fail" = 1 ] && return 22; return 0 ;;',
  '    netfail) emit \'\' 000; return 7 ;;',
  '    conn-then-ok) attempt_conn_then_ok ;;',
  '    *) return 1 ;;',
  '  esac',
  '}',
  'if [ "$SCENARIO" = "conn-then-ok" ] && [ "$retry" -gt 0 ] && [ "$connrefused" = 1 ]; then',
  '  i=0; rc=7',
  '  while [ "$i" -le "$retry" ]; do',
  '    rc=0; run_once || rc=$?',
  '    [ "$rc" -eq 0 ] && finish && exit 0',
  '  i=$((i + 1))',
  '  [ "$i" -le "$retry" ] && sleep "$retry_delay"',
  '  done',
  '  finish; exit "$rc"',
  'fi',
  'run_once; rc=$?; finish; exit "$rc"',
  '',
].join('\n')

function runGate(
  scenario,
  { secret = STUB_SECRET, ghPrJson = GH_PR_REVIEW, expectOutput = /REVIEW first/ } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'review-gate-test-'))
  try {
    const stubBin = join(dir, 'bin')
    mkdirSync(stubBin)
    const ghPrFile = join(dir, 'gh-pr.json')
    writeFileSync(ghPrFile, ghPrJson)
    writeFileSync(join(stubBin, 'gh'), GH_STUB)
    writeFileSync(join(stubBin, 'curl'), CURL_STUB)
    const curlAttemptFile = 'curl-attempts.txt'
    if (process.platform === 'win32') {
      const ghCmd = [
        '@echo off',
        'if "%1"=="pr" if "%2"=="view" (',
        `  type "${ghPrFile.replace(/\//g, '\\')}"`,
        '  exit /b 0',
        ')',
        'exit /b 1',
        '',
      ].join('\r\n')
      writeFileSync(join(stubBin, 'gh.cmd'), ghCmd)
    }
    const python3 = resolvePython3ForBash()
    if (python3) {
      writeFileSync(
        join(stubBin, 'python3'),
        `#!/usr/bin/env bash\nexec '${toMsysPath(python3)}' "$@"\n`,
      )
      chmodSync(join(stubBin, 'python3'), 0o755)
    }
    chmodSync(join(stubBin, 'gh'), 0o755)
    chmodSync(join(stubBin, 'curl'), 0o755)
    let script = runScript()
    if (process.platform === 'win32') {
      const ghCmd = join(stubBin, 'gh.cmd').replace(/\\/g, '/')
      const curlStub = join(stubBin, 'curl').replace(/\\/g, '/')
      script = script.replaceAll('["gh",', `["${ghCmd}",`)
      // mingw64 curl.exe wins over the extensionless bash stub; force the stub for SCENARIO tests.
      script = `curl() { '${curlStub}' "$@"; }\nexport -f curl\n\n${script}`
    }
    writeFileSync(join(dir, 'step.sh'), script)
    const pathEnv =
      process.platform === 'win32'
        ? [
            stubBin,
            'C:\\Program Files\\Git\\usr\\bin',
            'C:\\Program Files\\Git\\mingw64\\bin',
            'C:\\Program Files\\Git\\bin',
            process.env.SystemRoot ? join(process.env.SystemRoot, 'System32') : '',
          ]
            .filter(Boolean)
            .join(pathDelimiter)
        : bashPath(stubBin)
    const res = spawnSync(bashExecutable(), ['--noprofile', '--norc', '-e', '-o', 'pipefail', join(dir, 'step.sh')], {
      encoding: 'utf8',
      cwd: dir,
      env: {
        ...process.env,
        PATH: pathEnv,
        // Keep Windows PATH segments for stub gh.cmd when Git Bash invokes Windows Python.
        ...(process.platform === 'win32' ? { MSYS2_PATH_TYPE: 'inherit' } : {}),
        SCENARIO: scenario,
        GH_PR_JSON_FILE: process.platform === 'win32' ? toMsysPath(ghPrFile) : ghPrFile,
        CURL_ATTEMPT_FILE: curlAttemptFile,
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
    assert.match(output, expectOutput)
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

test('review gate fails loudly when REVIEWER_WEBHOOK_SECRET is not set on REVIEW', () => {
  const { code, output } = runGate('ok', { secret: '' })
  assert.notEqual(code, 0, 'a missing secret must fail the job instead of skipping silently')
  assert.match(output, /::error::REVIEWER_WEBHOOK_SECRET is not set/)
})

test('WAIT with checks IN_PROGRESS exits 0 without secret or ::error::', () => {
  const { code, output } = runGate('ok', {
    secret: '',
    ghPrJson: GH_PR_WAIT_IN_PROGRESS,
    expectOutput: /^WAIT build/m,
  })
  assert.equal(code, 0)
  assert.doesNotMatch(output, /::error::/)
})

test('review gate fails loudly when the webhook returns 403 (forbidden scope)', () => {
  const { code, output } = runGate('403')
  assert.notEqual(code, 0)
  assert.match(output, /::error::.*HTTP 403/)
  assert.match(output, /::error::.*REVIEWER_WEBHOOK_SECRET/)
})

test('review gate POST uses curl retry for transient connection refused', () => {
  assert.match(
    yaml,
    /--retry 2 --retry-delay 5 --retry-connrefused/,
    'review-gate.yml must pass curl retry flags on the Reviewer POST',
  )
})

test('review gate succeeds when curl retries after a connection refused blip', () => {
  const { code, output } = runGate('conn-then-ok')
  assert.equal(code, 0, `curl --retry should recover from the first connection refused.\n${output}`)
  assert.match(output, /"success":true/)
})
