import { Console } from '@/components/console'
import { sessionCookie } from '@/lib/auth'
import { cookies } from 'next/headers'

export default async function Page() {
  return <Console hasSession={(await cookies()).has(sessionCookie)} />
}
