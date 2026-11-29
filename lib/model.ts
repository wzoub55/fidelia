export type HappyHour = { days: number[]; start: string; end: string; multiplier: 2 | 3 }
export type Shop = {
  id: string; name: string; slug: string; color: string; timezone: string; logo: string | null; booking_url: string | null; suspended: boolean
  welcome_stamps: number; referral_stamps: number; birthday_stamps: number; happy_hours: HappyHour[]; review_url: string | null
  latitude: number | null; longitude: number | null; partner_offer: string | null; category: string | null; is_demo: boolean; automation_hour: number
  address: string | null; phone: string | null; hours: string | null; website: string | null; instagram: string | null; contact_email: string | null
  min_interval_minutes: number; stamps_validity_months: number | null; reward_validity_days: number | null
  track_purchase_amounts: boolean
}
export type Program = { id: string; shop_id: string; threshold: number; purchase: string; reward: string }
export type Access = { role: 'manager' | 'seller'; paper: boolean; marketing: boolean; shop: Shop }
export type Card = {
  id: string; first_name: string; last_name: string; email: string; phone: string; code: string; count: number; version: number
  paper_used: boolean; created_at: string; birth_month: number | null; birth_day: number | null; referral_code: string; program: Program
}
export type Kind = 'purchase' | 'reward' | 'paper' | 'reversal' | 'bonus' | 'expiry'
export type Movement = { id: string; kind: Kind; before_count: number; after_count: number; occurred_at: string; reason: string | null; spend_cents: number | null; amount: number | null; card: Pick<Card, 'first_name' | 'last_name'>; actor_label?: string }
export type Metrics = { partnerFirstPurchases?: number; purchases: number; enrollments: number; rewards: number; returning: number; eligible: number; available: number; absent: number; week: { day: string; total: number }[] }
export type Insights = {
  days: number; revenueToday: number | null; revenue: number | null; basket: number | null; withAmount: number | null; visits: number; newMembers: number; members: number; inWallet: number
  referred: number; referralsConverted: number; birthdaysMonth: number; top: { first: string; last: string; visits: number; spend: number }[]
}
export type Dashboard = { access: Access[]; shop: Shop; program: Program; members: Card[]; movement: Movement[]; metrics: Metrics; insights: Insights; email: string; isAdmin: boolean; plan: Plan; membersTotal: number; features: Features; unread: number }
export type Features = { email: boolean; sms: boolean; ai: boolean; apple: boolean; google: boolean; googleWalletPublic: boolean; stripe: boolean; storage: boolean; launchFree: boolean; support: string }
export type Plan = { name: 'gratuit' | 'essentiel' | 'pro'; pro: boolean; freeMembers: number }
export const movementLabels: Record<Kind, string> = { purchase: 'Passage validé', reward: 'Cadeau remis', paper: 'Reprise papier', reversal: 'Correction', bonus: 'Bonus offert', expiry: 'Expiration' }
export const euros = (cents: number | null | undefined) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format((cents ?? 0) / 100)
