import 'server-only'
import pg from 'pg'

// Les compteurs bigint (count(*), wallet_tag) restent bien en dessous de 2^53.
pg.types.setTypeParser(20, value => Number(value))

type Runner = pg.Pool | pg.PoolClient
const cache = globalThis as typeof globalThis & { rudiaPool?: pg.Pool }
const clean = (value?: string) => value?.trim().replace(/^["']|["']$/g, '') ?? ''

export function configured() { return Boolean(clean(process.env.DATABASE_URL)) }
export function pool() {
  if (!configured()) throw new Error('DATABASE_URL manquant')
  return cache.rudiaPool ??= new pg.Pool({
    connectionString: clean(process.env.DATABASE_URL), max: Number(process.env.DATABASE_POOL ?? 8),
    ssl: process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: false } : process.env.DATABASE_SSL === 'verify' ? { rejectUnauthorized: true } : undefined,
    options: '-c search_path=fidelia', idleTimeoutMillis: 30000, connectionTimeoutMillis: 8000,
  })
}
export async function rows<T = Record<string, unknown>>(text: string, params: unknown[] = [], runner: Runner = pool()) {
  return (await runner.query(text, params)).rows as T[]
}
export async function row<T = Record<string, unknown>>(text: string, params: unknown[] = [], runner: Runner = pool()) {
  return (await rows<T>(text, params, runner))[0] as T | undefined
}
function param(value: unknown) {
  if (value === undefined) return null
  if (Array.isArray(value) ? value.some(item => item !== null && typeof item === 'object') : value !== null && typeof value === 'object' && !(value instanceof Date)) return JSON.stringify(value)
  return value
}
/** Appelle fidelia.<name>(arg => valeur, …) en notation nommée. */
export async function rpc<T = Record<string, unknown>>(name: string, args: Record<string, unknown> = {}, runner: Runner = pool()) {
  if (!/^[a-z_]+$/.test(name)) throw new Error('Fonction invalide')
  const keys = Object.keys(args)
  if (keys.some(key => !/^p_[a-z_]+$/.test(key))) throw new Error('Paramètre invalide')
  return rows<T>('select * from fidelia.' + name + '(' + keys.map((key, index) => key + ' => $' + (index + 1)).join(', ') + ')', keys.map(key => param(args[key])), runner)
}
export async function rpcValue<T>(name: string, args: Record<string, unknown> = {}, runner: Runner = pool()) {
  const first = (await rpc(name, args, runner))[0]
  return (first ? Object.values(first)[0] : null) as T | null
}
export async function inTransaction<T>(work: (client: pg.PoolClient) => Promise<T>) {
  const client = await pool().connect()
  try {
    await client.query('begin')
    const result = await work(client)
    await client.query('commit')
    return result
  } catch (error) {
    await client.query('rollback').catch(() => {})
    throw error
  } finally { client.release() }
}
/** Le contexte d’équipe est limité à cette transaction. */
export function asUser<T>(user: string, work: (client: pg.PoolClient) => Promise<T>) {
  return inTransaction(async client => {
    await client.query("select set_config('fidelia.user_id', $1, true)", [user])
    return work(client)
  })
}
export function origin() {
  const url = clean(process.env.APP_ORIGIN)
  if (!url) throw new Error('APP_ORIGIN manquant')
  return new URL(url).origin
}

const cardColumns = 'c.id,c.first_name,c.last_name,c.email,c.phone,c.code,c.count,c.version,c.paper_used,c.created_at,c.birth_month,c.birth_day,c.referral_code,to_jsonb(p) as program'
export const cardSql = (where: string) => 'select ' + cardColumns + ' from fidelia.cards c join fidelia.programs p on p.shop_id=c.shop_id and p.id=c.program_id where c.archived_at is null and ' + where
export const movementSql = (where: string, showSpend: boolean) => "select m.id,m.kind,m.before_count,m.after_count,m.occurred_at,m.reason,m.actor_label," + (showSpend ? "m.spend_cents" : "null as spend_cents") + ",m.amount,jsonb_build_object('first_name',c.first_name,'last_name',c.last_name) as card from fidelia.movements m join fidelia.cards c on c.shop_id=m.shop_id and c.id=m.card_id where c.archived_at is null and " + where
