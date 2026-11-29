const gsm = new Set(Array.from('@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'))
const extension = new Set(Array.from('\f^{}\\[~]|€'))
export function smsSegments(message: string) {
  const characters = Array.from(message)
  const usesGsm = characters.every(character => gsm.has(character) || extension.has(character))
  const sizes = characters.map(character => usesGsm ? extension.has(character) ? 2 : 1 : character.length)
  if (sizes.reduce((sum, size) => sum + size, 0) <= (usesGsm ? 160 : 70)) return 1
  const limit = usesGsm ? 153 : 67
  let segments = 1
  let used = 0
  for (const size of sizes) {
    if (used + size > limit) { segments++; used = 0 }
    used += size
  }
  return segments
}
export function parseSmsRates(raw: string) {
  const entries = raw.split(',').map(value => value.trim()).filter(Boolean)
  return entries.flatMap(entry => {
    const [prefix, credits] = entry.split(':')
    return /^\+[1-9][0-9]{0,7}$/.test(prefix) && /^[1-9]\d{0,2}$/.test(credits ?? '') ? [{ prefix, credits: Number(credits) }] : []
  }).sort((a, b) => b.prefix.length - a.prefix.length)
}
