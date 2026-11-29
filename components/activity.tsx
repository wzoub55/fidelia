'use client'
import { useEffect, useState } from 'react'
import { ArrowRight, Bell, Gift, Repeat, Sparkles, Store, TrendingUp, Trophy, UserPlus, Wallet } from 'lucide-react'
import { request, message } from './api'
import { ActivityRows, initials } from './presentation'
import { euros, movementLabels, type Dashboard, type Kind } from '@/lib/model'

const periods = [[7, '7 j'], [30, '30 j'], [90, '90 j'], [365, '12 mois']] as const
type Tab = 'top' | 'journal' | 'reseau'
type NetworkRow = { id: string; name: string; metrics: Dashboard['metrics'] | null; insights: Dashboard['insights'] | null }

/** Écran Activité, pensé pour le téléphone : une période, quatre chiffres, des actions, puis le détail en onglets. */
export function ActivityView({ dashboard, manager, managedShops, onInsights, onClients, onCampaign, onOpenShop }: {
  dashboard?: Dashboard; manager: boolean; managedShops: number
  onInsights: (insights: Dashboard['insights']) => void; onClients: (filter: 'all' | 'reward' | 'near' | 'outsideWallet') => void; onCampaign?: () => void; onOpenShop: (id: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selectedTab, setTab] = useState<Tab>('top')
  const showAmounts = manager && dashboard?.shop.track_purchase_amounts
  const tab = selectedTab === 'top' && !showAmounts ? 'journal' : selectedTab
  const [kind, setKind] = useState<'all' | Kind>('all')
  const [report, setReport] = useState('')
  const [network, setNetwork] = useState<NetworkRow[]>()
  const metrics = dashboard?.metrics
  const insights = dashboard?.insights
  const shop = dashboard?.shop
  useEffect(() => { if (tab === 'reseau' && !network) void request('network').then(reply => setNetwork(reply.shops)).catch(() => setNetwork([])) }, [tab, network])
  async function period(days: number) {
    if (!shop || busy) return
    setBusy(true); setError('')
    try { onInsights((await request('insights', { shop: shop.id, days })).insights) } catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }
  async function analyse() {
    if (!shop || busy) return
    setBusy(true); setError('')
    try { setReport((await request('ai-report', { shop: shop.id })).text) } catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }
  const rate = metrics?.eligible ? Math.round(metrics.returning / metrics.eligible * 100) : null
  const kpis = [
    { icon: Repeat, label: 'Passages payés', value: insights?.visits ?? '—', tone: 'purple' },
    ...(showAmounts ? [{ icon: TrendingUp, label: 'CA fidèle déclaré', value: insights ? euros(insights.revenue) : '—', tone: 'mint' }] : []),
    { icon: UserPlus, label: 'Nouveaux membres', value: insights?.newMembers ?? '—', tone: 'peach' },
    ...(showAmounts ? [{ icon: Wallet, label: 'Panier moyen', value: insights?.basket ? euros(insights.basket) : '—', tone: 'blue' }] : []),
  ]
  const todo = [
    metrics?.available ? { icon: Gift, text: metrics.available + ' cadeau' + (metrics.available > 1 ? 'x' : '') + ' à remettre', hint: 'Prévenez ces clients lors de leur passage', cta: 'Voir', action: () => onClients('reward') } : null,
    metrics?.absent && onCampaign ? { icon: Bell, text: metrics.absent + ' client' + (metrics.absent > 1 ? 's' : '') + ' absent' + (metrics.absent > 1 ? 's' : ''), hint: 'Aucune visite depuis 45 jours', cta: 'Relancer', action: onCampaign } : null,
    insights && insights.members > 0 && insights.inWallet < insights.members ? { icon: Wallet, text: (insights.members - insights.inWallet) + ' carte(s) hors Wallet', hint: 'Invitez-les à ajouter la carte : notifications gratuites', cta: 'Voir ces clients', action: () => onClients('outsideWallet') } : null,
  ].filter(Boolean) as { icon: typeof Gift; text: string; hint: string; cta: string; action: () => void }[]
  const week = metrics?.week ?? []
  const max = Math.max(1, ...week.map(day => day.total))
  const rows = (dashboard?.movement ?? []).filter(row => kind === 'all' || row.kind === kind)
    .map(row => showAmounts ? row : { ...row, spend_cents: null })
  return <div className="activity">
    <div className="screen-head"><h1>Activité</h1><div className="chips" role="group" aria-label="Période">{periods.map(([days, name]) => <button key={days} type="button" className={'chip' + (insights?.days === days ? ' active' : '')} aria-pressed={insights?.days === days} disabled={busy} onClick={() => void period(days)}>{name}</button>)}</div></div>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className={showAmounts ? 'kpi-grid with-amounts' : 'kpi-grid'}>{kpis.map(({ icon: Icon, label, value, tone }) => <div className="kpi" key={label} data-tone={tone}><Icon size={17} /><strong>{value}</strong><span>{label}</span></div>)}</div>
    {showAmounts && insights && <p className="muted">Montant renseigné sur {insights.withAmount} passage(s) sur {insights.visits}.</p>}
    <section className="panel card-block"><div className="block-head"><h2>Retour des clients</h2><span className="pill">{rate === null ? 'En attente' : rate + ' %'}</span></div>
      <p className="muted small">Toutes cohortes confondues · {rate === null ? 'Le taux de deuxième visite s’affiche quand vos premiers clients ont 45 jours de recul.' : metrics!.returning + ' client(s) sur ' + metrics!.eligible + ' sont revenus dans les 45 jours suivant leur premier achat.'}</p>
      <div className="mini-chart" aria-label={week.map(day => day.day + ' ' + day.total).join(', ')}>{week.map((day, index) => <div key={index}><i style={{ height: day.total / max * 100 + '%' }} title={day.total + ' passage(s)'} /><span>{day.day} · {day.total}</span></div>)}</div>
      <p className="muted small center">Passages des 7 derniers jours</p></section>
    {manager && Boolean(metrics?.partnerFirstPurchases) && <p>Premiers achats issus des commerces partenaires · {metrics?.partnerFirstPurchases} depuis la mise en place du suivi</p>}
    {todo.length > 0 && <section className="panel card-block"><div className="block-head"><h2>À faire</h2></div><div className="todo">{todo.map(({ icon: Icon, text, hint, cta, action }) => <button type="button" key={text} className="todo-row" onClick={action}><span className="todo-icon"><Icon size={17} /></span><span><strong>{text}</strong><small>{hint}</small></span><span className="todo-cta">{cta} <ArrowRight size={14} /></span></button>)}</div></section>}
    {manager && dashboard?.features.ai && dashboard.plan.pro && <section className="panel card-block ai-block"><div className="block-head"><h2><Sparkles size={16} /> Bilan de l’assistant</h2><button type="button" className="btn outline small-btn" disabled={busy} onClick={() => void analyse()}>{report ? 'Actualiser' : 'Analyser'}</button></div>{report ? <p className="campaign-sample">{report}</p> : <p className="muted small">Trois actions concrètes pour la semaine, à partir de vos chiffres anonymisés.</p>}</section>}
    <div className="tabs" role="tablist">{([...(showAmounts ? [['top', 'Meilleurs clients']] : []), ['journal', 'Journal'], ...(managedShops > 1 ? [['reseau', 'Établissements']] : [])] as [Tab, string][]).map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{name}</button>)}</div>
    {tab === 'top' && <section className="panel card-block">{insights?.top.length ? <div className="activity-rows">{insights.top.map((client, index) => <div className="activity-row" key={client.first + client.last + index}><span className="avatar" data-color={index === 0 ? 'peach' : 'purple'}>{index === 0 ? <Trophy size={16} /> : initials(client.first, client.last)}</span><span><strong>{client.first} {client.last}</strong><small>{client.visits} passage(s)</small></span><span className="pill">{euros(client.spend)}</span></div>)}</div> : <p className="muted small">Saisissez le montant des achats en caisse pour classer vos meilleurs clients.</p>}</section>}
    {tab === 'journal' && <section className="panel card-block"><div className="chips scroll">{(['all', ...Object.keys(movementLabels)] as ('all' | Kind)[]).map(value => <button key={value} type="button" className={'chip' + (kind === value ? ' active' : '')} onClick={() => setKind(value)}>{value === 'all' ? 'Tout' : movementLabels[value]}</button>)}</div><ActivityRows rows={rows} zone={shop?.timezone} /></section>}
    {tab === 'reseau' && <section className="panel card-block">{network?.length ? <div className="activity-rows">{network.map(row => <button type="button" className="activity-row row-button" key={row.id} onClick={() => onOpenShop(row.id)}><span className="avatar"><Store size={16} /></span><span><strong>{row.name}{row.id === shop?.id ? ' · ouvert' : ''}</strong><small>{row.metrics?.purchases ?? 0} passage(s) aujourd’hui · {row.insights?.newMembers ?? 0} nouveau(x) membre(s)</small></span>{row.insights?.revenue != null && <span className="pill">{euros(row.insights.revenue)}</span>}</button>)}</div> : <p className="muted small">Chargement…</p>}</section>}
  </div>
}
