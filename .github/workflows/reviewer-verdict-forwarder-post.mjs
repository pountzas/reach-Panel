import { shouldForwardReview } from './reviewer-verdict-forwarder-lib.mjs'

const webhookUrl = (process.env.WEBHOOK_URL ?? '').trim()
const secret = (process.env.CODER_REVIEW_WEBHOOK_SECRET ?? '').trim()
const repo = process.env.REPO ?? ''
const pr = Number(process.env.PR_NUMBER)
const reviewId = process.env.REVIEW_ID
const state = process.env.REVIEW_STATE ?? ''
const headSha = process.env.HEAD_SHA ?? ''

let reviewBody = process.env.REVIEW_BODY ?? ''
if (process.env.REVIEW_BODY_JSON) {
  reviewBody = JSON.parse(process.env.REVIEW_BODY_JSON)
}

if (!webhookUrl || !secret) {
  console.log(
    '::notice::CODER_REVIEW_WEBHOOK_URL or CODER_REVIEW_WEBHOOK_SECRET is not configured; skipping forward',
  )
  process.exit(0)
}

if (!shouldForwardReview(reviewBody, state)) {
  console.log('Skip: review does not match verdict forward rules')
  process.exit(0)
}

const payload = {
  repo,
  pr,
  review_id: Number(reviewId),
  state,
  head_sha: headSha,
}

const response = await fetch(webhookUrl, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${secret}`,
  },
  body: JSON.stringify(payload),
})

const responseText = await response.text()
if (!response.ok) {
  console.error(`::error::Coder review webhook returned HTTP ${response.status}`)
  if (responseText) console.error(responseText)
  process.exit(1)
}

if (responseText) {
  process.stdout.write(responseText)
  if (!responseText.endsWith('\n')) process.stdout.write('\n')
}