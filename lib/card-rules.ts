export function rewardReady(count: number, threshold: number) {
  return count >= threshold
}
export function progressLabel(count: number, threshold: number) {
  if (rewardReady(count, threshold)) return 'Votre cadeau est disponible'
  const remaining = threshold - count
  return 'Encore ' + remaining + ' achat' + (remaining > 1 ? 's payés' : ' payé') + ' pour votre cadeau'
}
export type HappyRule = { days: number[]; start: string; end: string; multiplier: number }
/** Multiplicateur de tampons actif à cet instant dans le fuseau du commerce (même règle que la base). */
export function happyMultiplier(rules: HappyRule[], at: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map(part => [part.type, part.value]))
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday) + 1
  const time = parts.hour + ':' + parts.minute
  return rules.reduce((best, rule) => rule.days.includes(day) && time >= rule.start && time < rule.end ? Math.max(best, Math.min(3, rule.multiplier)) : best, 1)
}
