import 'server-only'
import { randomBytes } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import { origin, row, rows } from './db'
import { sendEmail } from './mailer'
import { hash } from './public'

export const sessionCookie = 'fidelia-session'
const maxAge = 30 * 86400
function key() {
  const secret = process.env.SESSION_SECRET || process.env.MEMBER_SIGNING_SECRET
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET manquant')
  return new TextEncoder().encode(secret)
}
export type StaffUser = { id: string; email: string }

/** Utilisateur de l’équipe connecté, vérifié en base à chaque requête. */
export async function currentUser(): Promise<StaffUser | null> {
  const token = (await cookies()).get(sessionCookie)?.value
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] })
    if (payload.scope !== 'staff' || typeof payload.sub !== 'string') return null
    return await row<StaffUser>('select id,email from fidelia.users where id=$1 and email_confirmed_at is not null', [payload.sub]) ?? null
  } catch { return null }
}
/** Envoie un lien de connexion valable 20 minutes. Sans messagerie, le lien s’affiche dans la console en développement. */
export async function requestLogin(email: string) {
  const recent = await row<{ total: number }>("select count(*) as total from fidelia.login_tokens where email=$1 and created_at>now()-interval '1 hour'", [email])
  if ((recent?.total ?? 0) >= 5) throw new Error('Connexion : trop de demandes. Réessayez dans une heure.')
  const token = randomBytes(32).toString('base64url')
  await rows("insert into fidelia.login_tokens(hash,email,expires_at) values($1,$2,now()+interval '20 minutes')", [hash(token), email])
  const link = origin() + '/auth/ouvrir?token=' + token
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) {
    if (process.env.NODE_ENV === 'production') throw new Error('Messagerie non configurée.')
    console.info('[Fidélia] Lien de connexion pour ' + email + ' : ' + link)
    return
  }
  await sendEmail(email, 'Votre lien de connexion Fidélia', 'Ouvrez ce lien dans les 20 minutes pour accéder à votre espace :\n\n' + link, 'login-' + hash(token))
}
/** Consomme le lien et renvoie le compte, créé à la première connexion. */
export async function consumeLogin(token: string) {
  const used = await row<{ email: string }>('update fidelia.login_tokens set consumed_at=now() where hash=$1 and consumed_at is null and expires_at>now() returning email', [hash(token)])
  if (!used) return null
  return row<StaffUser>(`insert into fidelia.users(email,email_confirmed_at) values($1,now())
    on conflict(email) do update set email_confirmed_at=coalesce(fidelia.users.email_confirmed_at,now()) returning id,email`, [used.email])
}
export async function sessionToken(user: StaffUser) {
  return new SignJWT({ scope: 'staff', email: user.email }).setProtectedHeader({ alg: 'HS256' }).setSubject(user.id).setIssuedAt().setExpirationTime(maxAge + 's').sign(key())
}
export const sessionOptions = (secure: boolean) => ({ httpOnly: true, sameSite: 'lax' as const, secure, path: '/', maxAge })
