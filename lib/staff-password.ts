import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt)
  return ['scrypt-v1', salt.toString('hex'), key.toString('hex')].join(':')
}

export async function verifyPassword(password: string, stored: string | null) {
  const match = stored?.match(/^scrypt-v1:([0-9a-f]{32}):([0-9a-f]{128})$/)
  const actual = await derive(password, match ? Buffer.from(match[1], 'hex') : Buffer.alloc(16))
  return timingSafeEqual(actual, match ? Buffer.from(match[2], 'hex') : Buffer.alloc(64)) && Boolean(match)
}
