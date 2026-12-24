// Contract tests for reviewer-verdict-forwarder: forwarding rules match review-verdict.sh.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  firstNonemptyLine,
  normalizeVerdictLine,
  shouldForwardReview,
} from './reviewer-verdict-forwarder-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const yaml = readFileSync(join(here, 'reviewer-verdict-forwarder.yml'), 'utf8')

test('empty-body COMMENTED review is not forwarded', () => {
  assert.equal(shouldForwardReview('', 'COMMENTED'), false)
  assert.equal(shouldForwardReview('   \n  \n', 'COMMENTED'), false)
})

test('APPROVED and CHANGES_REQUESTED forward even with empty body', () => {
  assert.equal(shouldForwardReview('', 'APPROVED'), true)
  assert.equal(shouldForwardReview('', 'CHANGES_REQUESTED'), true)
})

test('first non-empty line starting with Reviewer forwards (case-sensitive)', () => {
  assert.equal(shouldForwardReview('Reviewer\n\nbody', 'COMMENTED'), true)
  assert.equal(shouldForwardReview('  Reviewer status note', 'COMMENTED'), true)
  assert.equal(shouldForwardReview('reviewer lowercase', 'COMMENTED'), false)
})

test('verdict: prefix after markdown stripping (case-insensitive line)', () => {
  const line = '**Verdict:** REVIEW'
  assert.equal(normalizeVerdictLine(line), 'verdict: review')
  assert.equal(shouldForwardReview(line, 'COMMENTED'), true)
  assert.equal(shouldForwardReview('`verdict:` WAIT', 'COMMENTED'), true)
})

test('unrelated COMMENTED review text is not forwarded', () => {
  assert.equal(shouldForwardReview('Looks good to me', 'COMMENTED'), false)
})

test('workflow uses repo variable and secret without logging the secret', () => {
  assert.match(yaml, /vars\.CODER_REVIEW_WEBHOOK_URL/)
  assert.match(yaml, /secrets\.CODER_REVIEW_WEBHOOK_SECRET/)
  assert.doesNotMatch(yaml, /set -x/)
})

test('firstNonemptyLine skips blank lines', () => {
  assert.equal(firstNonemptyLine('\n\n  hello  \nworld'), 'hello')
})

test('firstNonemptyLine strips leading markdown emphasis before Reviewer check', () => {
  assert.equal(firstNonemptyLine('**Reviewer**\nbody'), 'Reviewer**')
  assert.equal(shouldForwardReview('**Reviewer**\nVerdict: WAIT', 'COMMENTED'), true)
})