import { createHmac } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { shouldForwardReview } from './reviewer-verdict-forwarder-lib.mjs'

/** @param {string} secret @param {string} bodyUtf8 */
export function hubSignature256(secret, bodyUtf8) {
  const digest = createHmac('sha256', secret).update(bodyUtf8).digest('hex')
  return `sha256=${digest}`
}

/** @param {string} url */
export function assertHttpsWebhookUrl(url) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('WEBHOOK_URL must be an https URL')
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('WEBHOOK_URL must be an https URL')
  }
}

/** @param {string | undefined} raw @param {string} label */
export function parsePositiveInt(raw, label) {
  const value = Number(String(raw ?? '').trim())
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive integer`)
  }
  return value
}

export async function main() {
  const webhookUrl = (process.env.WEBHOOK_URL ?? '').trim()
  const secret = (process.env.CODER_REVIEW_WEBHOOK_SECRET ?? '').trim()
  const repo = process.env.REPO ?? ''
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

  try {
    assertHttpsWebhookUrl(webhookUrl)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`::error::${message}`)
    process.exit(1)
  }

  const reviewerLogin = (process.env.REVIEWER_LOGIN ?? 'pountzas').trim().toLowerCase()
  const reviewAuthor = (process.env.REVIEW_AUTHOR ?? '').trim().toLowerCase()
  if (!reviewAuthor || reviewAuthor !== reviewerLogin) {
    console.log('Skip: review author is not the configured Reviewer login')
    process.exit(0)
  }

  if (!shouldForwardReview(reviewBody, state)) {
    console.log('Skip: review does not match verdict forward rules')
    process.exit(0)
  }

  let pr
  let reviewId
  try {
    pr = parsePositiveInt(process.env.PR_NUMBER, 'PR_NUMBER')
    reviewId = parsePositiveInt(process.env.REVIEW_ID, 'review_id')
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`::error::${message}`)
    process.exit(1)
  }

  const payload = {
    repo,
    pr,
    review_id: reviewId,
    state,
    head_sha: headSha,
  }
  const body = JSON.stringify(payload)
  const signature = hubSignature256(secret, body)

  let response
  try {
    response = await fetch(webhookUrl, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
        'X-Hub-Signature-256': signature,
      },
      body,
      signal: AbortSignal.timeout(30_000),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`::error::Coder review webhook request failed: ${message}`)
    process.exit(1)
  }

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
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}