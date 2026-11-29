export function required(name, legacyName) {
  const value = (process.env[name] ?? (legacyName ? process.env[legacyName] : undefined))?.trim().replace(/^["']|["']$/g, '')
  if (!value || /\.example(?:\/|$)|^replace_|^CHANGE_ME/.test(value)) {
    throw new Error(name + ' doit être renseignée dans .env (voir .env.example).')
  }
  return value
}
export function databaseConfig() {
  const url = new URL(required('DATABASE_URL'))
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('DATABASE_URL doit commencer par postgresql://')
  const ssl = process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: false } : process.env.DATABASE_SSL === 'verify' ? { rejectUnauthorized: true } : undefined
  return { connectionString: url.toString(), ssl, options: '-c search_path=fidelia' }
}
