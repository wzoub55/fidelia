import type { Instrumentation } from 'next'

// Stable metadata for log collection. URLs, headers, bodies and raw errors may contain personal data.
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  console.error(JSON.stringify({
    severity: 'error',
    event: 'fidelia.request_failure',
    method: request.method,
    route: context.routePath,
    digest: typeof error === 'object' && error && 'digest' in error && typeof error.digest === 'string' ? error.digest : undefined,
  }))
}
