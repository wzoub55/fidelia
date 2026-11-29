import 'server-only'
import { createHmac, randomBytes, randomInt } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import { origin, row, rows } from './db'
import { sendEmail } from './mailer'
import { emails } from './emails'
import { hash } from './public'
import { hashPassword, verifyPassword } from './staff-password'

export const sessionCookie = 'rudia-session'
export const legacySessionCookie = 'fidelia-session'
const maxAge = 30 * 86400
function key() {
  const secret = process.env.SESSION_SECRET || process.env.MEMBER_SIGNING_SECRET
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET manquant')
  return new TextEncoder().encode(secret)
}
export type StaffUser = { id: string; email: string; session_version: number }

/** Utilisateur de l’équipe connecté, vérifié en base à chaque requête. */
export async function currentUser(): Promise<StaffUser | null> {
  const store = await cookies()
  const token = (store.get(sessionCookie) ?? store.get(legacySessionCookie))?.value
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] })
    if (payload.scope !== 'staff' || typeof payload.sub !== 'string') return null
    return await row<StaffUser>('select id,email,session_version from fidelia.users where id=$1 and session_version=$2 and email_confirmed_at is not null', [payload.sub, payload.version ?? 0]) ?? null
  } catch { return null }
}
/**
 * Envoie un code à 6 chiffres (saisi dans l’application) et un lien de secours, valables 20 minutes.
 * Sans messagerie, en développement, le contenu s’affiche dans la console.
 */
export async function requestLogin(email: string) {
  if (!(await row<{ allowed: boolean }>("select fidelia.fidelia_rate($1,5,3600) as allowed", ['login:' + email]))?.allowed) throw new Error('Connexion : trop de demandes. Réessayez dans une heure.')
  const token = randomBytes(32).toString('base64url')
  const code = String(randomInt(0, 1000000)).padStart(6, '0')
  await rows("insert into fidelia.login_tokens(hash,email,expires_at,code_hash) values($1,$2,now()+interval '20 minutes',$3)", [hash(token), email, hashCode(email, code)])
  const link = origin() + '/auth/ouvrir?token=' + token
  await sendEmail(email, emails.staffLogin(link, code), 'login-' + hash(token))
}
const confirmUser = (email: string) => row<StaffUser>(`insert into fidelia.users(email,email_confirmed_at) values($1,now())
    on conflict(email) do update set email_confirmed_at=coalesce(fidelia.users.email_confirmed_at,now()) returning id,email,session_version`, [email])
/** Consomme le lien et renvoie le compte, créé à la première connexion. */
export async function consumeLogin(token: string) {
  const used = await row<{ email: string }>('update fidelia.login_tokens set consumed_at=now() where hash=$1 and consumed_at is null and expires_at>now() returning email', [hash(token)])
  return used ? confirmUser(used.email) : null
}
const hashCode = (email: string, code: string) => createHmac('sha256', key()).update(email + ':' + code).digest('hex')
/** Vérifie le code à 6 chiffres : 5 essais au plus par demande. */
export async function consumeCode(email: string, code: string) {
  const token = await row<{ accepted: boolean; attempts: number }>(`with latest as (
    select hash from fidelia.login_tokens where email=$1 and code_hash is not null order by created_at desc,hash desc limit 1
  )
  update fidelia.login_tokens t
  set attempts=t.attempts+1,consumed_at=case when t.code_hash=$2 then now() end
  from latest where t.hash=latest.hash and t.consumed_at is null and t.expires_at>now() and t.attempts<5
  returning t.consumed_at is not null as accepted,t.attempts`, [email, hashCode(email, code)])
  if (!token) throw new Error('Connexion : code expiré. Demandez un nouveau code.')
  if (!token.accepted) throw new Error('Connexion : code incorrect.' + (token.attempts >= 5 ? ' Demandez un nouveau code.' : ''))
  return confirmUser(email)
}
export async function sessionToken(user: StaffUser) {
  return new SignJWT({ scope: 'staff', email: user.email, version: user.session_version }).setProtectedHeader({ alg: 'HS256' }).setSubject(user.id).setIssuedAt().setExpirationTime(maxAge + 's').sign(key())
}
export async function loginWithPassword(email: string, password: string): Promise<StaffUser | null> {
  const limited = await row<{ allowed: boolean }>('select fidelia.fidelia_rate($1,8,900) as allowed', ['password:' + email])
  if (!limited?.allowed) throw new Error('Connexion : trop de tentatives. Réessayez dans 15 minutes ou utilisez un code.')
  const capacity = await row<{ allowed: boolean }>('select fidelia.fidelia_rate($1,120,60) as allowed', ['password:global:capacity'])
  if (!capacity?.allowed) throw new Error('Connexion : réessayez dans une minute ou utilisez un code.')
  const user = await row<StaffUser & { password_hash: string | null }>('select id,email,password_hash,session_version from fidelia.users where email=$1 and email_confirmed_at is not null', [email])
  if (!(await verifyPassword(password, user?.password_hash ?? null)) || !user) return null
  return { id: user.id, email: user.email, session_version: user.session_version }
}
export async function setVerifiedPassword(user: StaffUser, password: string) {
  return row<StaffUser>('update fidelia.users set password_hash=$2,session_version=session_version+1 where id=$1 and session_version=$3 returning id,email,session_version', [user.id, await hashPassword(password), user.session_version])
}
export const sessionOptions = (secure: boolean) => ({ httpOnly: true, sameSite: 'lax' as const, secure, path: '/', maxAge })
