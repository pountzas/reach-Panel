/** @returns {string} */
export function firstNonemptyLine(body) {
  if (body == null || typeof body !== 'string') return ''
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed) return trimmed.replace(/^[*_ ]+/, '')
  }
  return ''
}

/** @param {string} line */
export function normalizeVerdictLine(line) {
  return line.toLowerCase().replace(/[*_`]/g, '')
}

/**
 * @param {string | null | undefined} body
 * @param {string | null | undefined} state GitHub review.state (APPROVED, CHANGES_REQUESTED, COMMENTED, …)
 */
export function shouldForwardReview(body, state) {
  const normalizedState = (state ?? '').toLowerCase()
  if (normalizedState === 'approved' || normalizedState === 'changes_requested') {
    return true
  }

  const first = firstNonemptyLine(body ?? '')
  if (!first) return false
  if (first.startsWith('Reviewer')) return true
  if (normalizeVerdictLine(first).startsWith('verdict:')) return true
  return false
}