export class ApiError extends Error {
  constructor(text: string, readonly status: number) { super(text) }
}

export async function request(action: string, data: Record<string, unknown> = {}) {
  const response = await fetch('/api/staff', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...data }), signal: AbortSignal.timeout(15000) })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(result.error || 'Cette action est indisponible. Réessayez.', response.status)
  return result
}
export function message(error: unknown) {
  if (!(error instanceof Error) || ['TypeError', 'TimeoutError', 'AbortError'].includes(error.name)) return 'Connexion interrompue. Réessayez la même action.'
  return error.message
}
