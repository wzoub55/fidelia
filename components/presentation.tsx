'use client'
import { useEffect, useRef, type ReactNode } from 'react'
import { Activity, ArrowRight, ArrowUpRight, CalendarDays, ChevronRight, Clock3, Gift, History, ScanLine, Search, Sparkles, Stamp, UserPlus, X, Zap } from 'lucide-react'
import { Empty } from './brand'
import { euros, movementLabels, type Dashboard, type Insights as InsightsData, type Movement } from '@/lib/model'

export function initials(first: string, last = '') { return ((first[0] ?? '') + (last[0] ?? '')).toLocaleUpperCase('fr') }
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    const opener = document.activeElement
    dialog?.showModal()
    return () => { dialog?.close(); if (opener instanceof HTMLElement && opener.isConnected) opener.focus() }
  }, [])
  return <dialog className="dialog" ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="dialog-inner"><div className="panel-heading"><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={20} /></button></div>{children}</div>
  </dialog>
}
export function ActivityRows({ rows, zone, details }: { rows: Movement[]; zone?: string; details?: boolean }) {
  if (!rows.length) return <Empty icon={History} title="Aucun mouvement pour le moment" text="Les passages et les cadeaux confirmés apparaîtront ici." />
  const formatter = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: zone })
  return <div className="activity-rows">{rows.map(row => <div className="activity-row" key={row.id}><span className="avatar" data-color={row.kind === 'reward' ? 'peach' : 'purple'}>{row.kind === 'reward' ? <Gift size={17} /> : details ? <Stamp size={16} /> : initials(row.card.first_name, row.card.last_name)}</span><span><strong>{details ? movementLabels[row.kind] : row.card.first_name + ' ' + row.card.last_name}</strong><small>{[details ? row.actor_label : movementLabels[row.kind], row.reason, row.spend_cents ? euros(row.spend_cents) : null, formatter.format(new Date(row.occurred_at))].filter(Boolean).join(' · ')}</small></span><span className="pill">{row.before_count} → {row.after_count}</span></div>)}</div>
}
export function Counter({ data, scan, find, clients, activity, start }: { data?: Dashboard; scan: () => void; find: (query: string) => void; clients: () => void; activity: () => void; start?: ReactNode }) {
  const metrics = data?.metrics
  const stats = [
    { title: 'Passages payés', value: metrics?.purchases, icon: Stamp, color: 'purple', label: 'Achats éligibles validés' },
    { title: 'Nouveaux membres', value: metrics?.enrollments, icon: UserPlus, color: 'mint', label: 'Inscriptions confirmées' },
    { title: 'Cadeaux remis', value: metrics?.rewards, icon: Gift, color: 'peach', label: 'Récompenses utilisées' },
  ]
  return <>
    <div className="page-heading"><div><h1>Au comptoir<span>.</span></h1><p>Créditez un passage ou remettez une récompense en quelques secondes.</p></div><div className="date-chip"><CalendarDays size={16} /><span suppressHydrationWarning>{new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: data?.shop.timezone }).format(new Date())}</span></div></div>
    <div className="quick-grid">
      <section className="scan-card"><div className="scan-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" /><div className="art-ticket"><ScanLine size={72} strokeWidth={1.25} /></div><Sparkles className="art-star" size={24} /><span className="art-dot" /></div><div className="scan-content"><div className="scan-kicker"><Zap size={14} /> ACTION RAPIDE</div><h2>Scanner une carte</h2><p>Présentez le QR code du client à la caméra.</p><button className="btn scan-btn" onClick={scan}><ScanLine size={19} /> Ouvrir le scanner <ArrowRight size={16} /></button></div></section>
      <section className="panel find-card"><div className="feature-icon purple"><Search size={21} /></div><h2>Rechercher un client</h2><p>Retrouvez sa carte par nom ou par code.</p><form onSubmit={event => { event.preventDefault(); find(String(new FormData(event.currentTarget).get('query'))) }}><div className="search-box"><Search size={17} /><input name="query" aria-label="Nom ou code de la carte" placeholder="Nom ou code de la carte" required /><button className="icon-btn" aria-label="Rechercher"><ArrowRight size={17} /></button></div></form><button className="text-btn" onClick={clients}>Voir tous les clients <ArrowUpRight size={14} /></button></section>
    </div>
    {start}
    <div className="section-heading"><div><h2>Aujourd’hui</h2><p>Les chiffres clés de votre établissement</p></div><span className="period"><Clock3 size={15} /> Ce jour</span></div>
    <div className="stats-grid">{stats.map(({ title, value, icon: Icon, color, label }) => <div className="panel stat" key={title}><div className="feature-icon stat-icon" data-color={color}><Icon size={19} /></div><div className="stat-info"><strong>{value ?? '—'}</strong><h3>{title}</h3><p>{label}</p></div></div>)}</div>
    <div className="below-grid">
      <section className="panel activity-card"><div className="panel-heading"><div><h2>Derniers passages</h2><p>L’activité récente au comptoir</p></div><button className="text-btn" onClick={activity}>Tout voir <ChevronRight size={16} /></button></div><ActivityRows rows={data?.movement.slice(0, 5) ?? []} zone={data?.shop.timezone} /></section>
      <section className="panel week-card"><div className="panel-heading"><div><h2>Sept derniers jours</h2><p>Passages payés</p></div><div className="feature-icon purple"><Activity size={18} /></div></div><div className="chart" aria-label={metrics?.week.map(item => item.day + ' ' + item.total).join(', ') ?? 'Données indisponibles'}>{(metrics?.week ?? Array.from({length: 7}, () => ({ day: '·', total: 0 }))).map(({ day, total }, index) => <div key={index}><div className="bar-track"><div style={{ height: Math.max(4, total / Math.max(1, ...(metrics?.week.map(item => item.total) ?? [])) * 100) + '%' }} title={total + ' passage(s)'} /></div><span>{day}</span></div>)}</div></section>
    </div>
  </>
}
const periods = [[7, '7 jours'], [30, '30 jours'], [90, '90 jours'], [365, '12 mois']] as const
export function Insights({ data, onPeriod, busy }: { data?: InsightsData; onPeriod?: (days: number) => void; busy?: boolean }) {
  if (!data) return null
  const label = (periods.find(([days]) => days === data.days)?.[1] ?? data.days + ' jours').toLowerCase()
  const cards = [
    { title: 'Chiffre d’affaires fidèle', value: euros(data.revenue), note: data.withAmount + ' passage(s) avec montant sur ' + data.visits },
    { title: 'Panier moyen', value: data.basket ? euros(data.basket) : '—', note: data.basket ? 'Sur les passages avec montant' : 'Saisissez le montant en caisse pour l’activer' },
    { title: 'Nouveaux membres', value: data.newMembers, note: data.members + ' membres actifs · ' + data.inWallet + ' dans un Wallet' },
    { title: 'Parrainages', value: data.referred, note: data.referralsConverted + ' filleul(s) venu(s) acheter · ' + data.birthdaysMonth + ' anniversaire(s) ce mois-ci' },
  ]
  return <><div className="section-heading"><div><h2>Performance</h2><p>Sur les {label} écoulés</p></div>{onPeriod && <div className="segmented" role="group" aria-label="Période">{periods.map(([days, name]) => <button key={days} type="button" disabled={busy} aria-pressed={data.days === days} className={data.days === days ? 'active' : ''} onClick={() => onPeriod(days)}>{name}</button>)}</div>}</div>
    <div className="stats-grid quad">{cards.map(item => <div className="panel stat" key={item.title}><div className="stat-info"><strong>{item.value}</strong><h3>{item.title}</h3><p>{item.note}</p></div></div>)}</div>
    {data.top.length > 0 && <section className="panel activity-card"><div className="panel-heading"><div><h2>Meilleurs clients</h2><p>À remercier en priorité · {label}</p></div></div><div className="activity-rows">{data.top.map(client => <div className="activity-row" key={client.first + client.last + client.visits}><span className="avatar">{initials(client.first, client.last)}</span><span><strong>{client.first} {client.last}</strong><small>{client.visits} passage(s)</small></span><span className="pill">{euros(client.spend)}</span></div>)}</div></section>}</>
}
