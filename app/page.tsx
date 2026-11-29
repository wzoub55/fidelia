import { Console } from '@/components/console'
import { legacySessionCookie, sessionCookie } from '@/lib/auth'
import { cookies } from 'next/headers'

export default async function Page() {
  const store = await cookies()
  return <Console hasSession={store.has(sessionCookie) || store.has(legacySessionCookie)} />
}
