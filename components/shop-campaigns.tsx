'use client'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Bell, Cake, Gift, Mail, Rocket, Sparkles } from 'lucide-react'
import type { Dashboard } from '@/lib/model'
import { message } from './api'
import { Empty } from './brand'
import { ProBadge, useManage } from './use-manage'
const segments: Record<string, string> = { all: 'Tous les porteurs de carte', near: 'À un passage du cadeau', reward: 'Cadeau disponible', absent: 'Habitués absents' }
const channels: Record<string, string> = { wallet: 'Notification Wallet (gratuite)', email: 'E-mail', sms: 'SMS' }
const statuses: Record<string, string> = { queued: 'en attente', sending: 'en cours', accepted: 'acceptés', delivered: 'livrés', failed: 'échoués', excluded: 'exclus', uncertain: 'à rapprocher' }
type Quote = { count: number; credits: number; zones: Record<string, { people: number; segments: number; credits: number }>; skipped: number; sample: string; signature: string }
type ScheduledCampaign = { id: string; input: { subject: string; channel: string }; run_at: string; state: string; error: string | null }
type CampaignList = { scheduled: ScheduledCampaign[]; campaigns: { id: string; subject: string; channel: string; segment: string; created_at: string }[]; breakdown: { campaign_id: string; state: string; total: number }[]; returns: { campaign_id: string; eligible: number; returned: number }[]; credits: number; sms: boolean; email: boolean; emailApprovalPending: boolean; wallet: boolean }
export function Campaigns({ dashboard, initialSegment }: { initialSegment: string; dashboard: Dashboard }) {
  const api = useManage(dashboard.shop.id)
  const { features } = dashboard
  const [chosenChannel, setChannel] = useState('')
  const [chosenSegment, setSegment] = useState(initialSegment)
  const [text, setText] = useState('')
  const [goal, setGoal] = useState('')
  const [quote, setQuote] = useState<Quote>()
  const [overview, setOverview] = useState<CampaignList>()
  const formRevision = useRef(0)
  const confirmation = useRef<{ key: string; input: Record<string, unknown> } | null>(null)
  const refresh = useCallback(async () => setOverview(await api.call('campaign-list')), [api.call])
  useEffect(() => { void refresh().catch(cause => api.setFeedback({ error: true, text: message(cause) })) }, [refresh, api.setFeedback])
  const enabled = overview ?? { wallet: features.apple || features.google, sms: false, email: false }
  const available = (Object.entries(channels) as [keyof Pick<CampaignList, 'wallet' | 'sms' | 'email'>, string][]).filter(([key]) => enabled[key])
  const channel = available.find(([key]) => key === chosenChannel)?.[0] ?? available[0]?.[0]
  const segment = channel !== 'wallet' && chosenSegment === 'all' ? 'near' : chosenSegment
  const dateLabel = new Intl.DateTimeFormat('fr-FR', { timeZone: dashboard.shop.timezone, dateStyle: 'medium', timeStyle: 'short' })
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!channel) return
    const { at, ...form } = Object.fromEntries(new FormData(event.currentTarget))
    const date = at ? new Date(String(at)) : undefined
    if (date && (!(date.getTime() > Date.now() + 5 * 60000) || date.getTime() > Date.now() + 60 * 86400000)) {
      api.setFeedback({ error: true, text: 'Choisissez une date entre 5 minutes et 60 jours.' })
      return
    }
    const revision = formRevision.current
    const input = { days: '45', ...form, channel, segment, message: text, ...(date ? { at: date.toISOString() } : {}) }
    void api.run(async () => {
      const response = await api.call('campaign-quote', input)
      if (revision !== formRevision.current) return
      confirmation.current = { key: crypto.randomUUID(), input: { ...input, signature: response.signature } }
      setQuote(response)
    })
  }
  function draft() {
    if (goal.trim().length < 3) { api.setFeedback({ error: true, text: 'Décrivez l’objectif du message pour l’assistant.' }); return }
    void api.run(async () => { setText((await api.call('ai-draft', { goal, channel, audience: segments[segment] })).text); setQuote(undefined) })
  }
  function send() {
    const saved = confirmation.current
    if (!saved) return
    void api.run(async () => { const reply = await api.call('campaign-send', { ...saved.input, key: saved.key }); setQuote(undefined); confirmation.current = null; api.report(reply.scheduled ? 'Campagne programmée pour le ' + dateLabel.format(new Date(reply.at)) + '.' : channel === 'wallet' ? (reply.count ?? 0) + ' carte(s) installée(s) dans un Wallet : la notification part dans les minutes qui suivent.' : 'Campagne placée dans la file d’envoi.'); await refresh() })
  }
  return <div className="manage-grid"><section className="panel manage-panel"><div className="panel-heading"><div><h2>Préparer un message</h2><p>{enabled.sms && overview ? overview.credits + ' crédits SMS disponibles' : 'Choisissez votre canal et votre audience'}</p></div><div className="feature-icon"><Mail size={19} /></div></div>
    {overview?.emailApprovalPending && <p className="muted small">Les campagnes e-mail seront disponibles après validation de votre établissement.</p>}
  {api.status}{channel ? <form aria-label="Préparer un message" className="stack" onSubmit={preview} onChange={() => { formRevision.current++; setQuote(undefined); confirmation.current = null }}>
    <label>Canal<select value={channel} onChange={event => { setChannel(event.target.value); if (event.target.value !== 'wallet' && segment === 'all') setSegment('near') }}>{available.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
    {channel === 'wallet' && <small className="muted"><Bell size={13} /> S’affiche sur l’écran verrouillé des clients ayant ajouté la carte. Une diffusion par jour, 300 caractères maximum.</small>}
    <label>Audience<select value={segment} onChange={event => setSegment(event.target.value)}>{Object.entries(segments).filter(([key]) => key !== 'all' || channel === 'wallet').map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
    {segment === 'absent' && <label>Sans visite depuis au moins (jours)<input name="days" type="number" min={1} max={365} defaultValue={45} required /></label>}
    <label>{channel === 'email' ? 'Objet de l’e-mail' : 'Titre interne'}<input name="subject" minLength={2} maxLength={100} required /></label>
    <label>Message<textarea value={text} onChange={event => setText(event.target.value)} rows={4} minLength={3} maxLength={channel === 'wallet' ? 300 : 1600} required /></label>
    {channel !== 'sms' && <label>Programmer l’envoi (facultatif)<input name="at" type="datetime-local" /><small className="muted">Fuseau de cet appareil · {deviceZone}</small></label>}
    {features.ai && dashboard.plan.pro && <details><summary><Sparkles size={14} /> Rédiger avec l’assistant IA <ProBadge dashboard={dashboard} /></summary><div className="stack detail-form"><label>Objectif du message<input value={goal} onChange={event => setGoal(event.target.value)} maxLength={400} placeholder="Ex. remplir le mardi après-midi, nouveau menu, fêtes de fin d’année" /></label><button type="button" className="btn outline" disabled={api.busy} onClick={draft}><Sparkles size={16} /> Proposer un message</button></div></details>}
    <div className="sticky-actions"><button className="btn primary" disabled={api.busy}>Calculer et prévisualiser <ArrowRight size={16} /></button></div></form> : <p className="muted">Aucun canal de diffusion disponible.</p>}
  {quote && <div className="campaign-preview stack"><p>{segments[segment]}{segment === 'absent' && ' · ' + confirmation.current?.input.days + ' jours'}</p><h3>{quote.count} destinataire{quote.count !== 1 ? 's' : ''} éligible{quote.count !== 1 ? 's' : ''}</h3>{channel === 'wallet' && <small className="muted">Seules les cartes ajoutées à Apple Wallet ou Google Wallet sont comptées.</small>}{channel === 'email' && <small className="muted">Seules les adresses confirmées par le client sont comptées.</small>}<p className="campaign-sample">{quote.sample}</p>{channel === 'sms' && <><strong>Total estimé • {quote.credits} crédits</strong>{Object.entries(quote.zones).map(([prefix, zone]) => <small key={prefix}>{prefix} · {zone.people} destinataires · {zone.segments} segments · {zone.credits} crédits</small>)}{quote.skipped > 0 && <small>{quote.skipped} numéro(s) absents ou hors zones couvertes</small>}</>}<button className="btn primary" onClick={send} disabled={api.busy || !quote.count}> {confirmation.current?.input.at ? 'Confirmer la programmation' : 'Confirmer l’envoi'}</button></div>}
  </section><section className="panel manage-panel"><div className="panel-heading"><h2>Historique des campagnes</h2><button className="text-btn" onClick={() => void api.run(refresh)}>Actualiser</button></div>
    {Boolean(overview?.scheduled.length) && <div className="stack"><h3>Campagnes programmées</h3>{overview?.scheduled.map(item => <div className="manage-item" key={item.id}>
      <div><strong>{item.input.subject}</strong><small>{dateLabel.format(new Date(item.run_at))} · {({ pending: 'Planifiée', running: 'En cours', done: 'Mise en file', failed: 'Échec', canceled: 'Annulée' })[item.state] ?? item.state}</small>{item.error && <small>{item.error}</small>}</div>
      {item.state === 'pending' && <button className="btn outline small-btn" disabled={api.busy} onClick={() => void api.run(async () => { await api.call('campaign-cancel', { id: item.id }); await refresh() })}>Annuler</button>}
    </div>)}</div>}
    {overview?.campaigns.length ? overview.campaigns.map(campaign => { const cohort = overview.returns.find(row => row.campaign_id === campaign.id); return <div className="manage-item" key={campaign.id}><div><strong>{campaign.subject}</strong><small>{channels[campaign.channel] ?? campaign.channel} · {campaign.segment.startsWith('auto-') ? 'automatique · ' : ''}{new Date(campaign.created_at).toLocaleDateString('fr-FR')}</small><small>{overview.breakdown.filter(row => row.campaign_id === campaign.id).map(row => row.total + ' ' + statuses[row.state]).join(' · ')}</small>{cohort && <small>Retour à 30 jours · {cohort.returned}/{cohort.eligible}</small>}</div></div> }) : <Empty icon={Mail} title="Aucune campagne envoyée" text="Vous retrouverez ici le suivi de vos envois." />}</section></div>
}

type Automation = { kind: string; enabled: boolean; channel: string; days: number; message: string }
const automationText: Record<string, { title: string; help: string; message: string; icon: typeof Cake }> = {
  birthday: { title: 'Anniversaire', help: 'Le jour J : tampons offerts (réglés dans Croissance) et message.', message: 'Joyeux anniversaire ! Vos tampons cadeaux vous attendent.', icon: Cake },
  near: { title: 'Cadeau tout proche', help: 'Dès qu’il ne manque qu’un passage, une fois par cycle.', message: 'Plus qu’un passage avant votre cadeau !', icon: Gift },
  winback: { title: 'Vous nous manquez', help: 'Après X jours sans visite, une fois par absence.', message: 'Cela fait longtemps ! Passez nous voir cette semaine.', icon: Bell },
}
export function Automations({ dashboard }: { dashboard: Dashboard }) {
  const api = useManage(dashboard.shop.id)
  const [list, setList] = useState<Automation[]>([])
  const [runs, setRuns] = useState<{ kind: string; total: number }[]>([])
  const [hour, setHour] = useState(10)
  const load = useCallback(async (action = 'automations', data?: Record<string, unknown>) => { const reply = await api.call(action, data); setList(reply.automations); setRuns(reply.runs); setHour(reply.hour) }, [api.call])
  useEffect(() => { void load().catch(cause => api.setFeedback({ error: true, text: message(cause) })) }, [load, api.setFeedback])
  function save(kind: string, event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    void api.run(async () => { await load('automation-save', { kind, enabled: data.enabled === 'on', channel: data.channel, days: Number(data.days ?? 30), message: data.message }); api.report('Relance enregistrée.') })
  }
  const wallet = dashboard.features.apple || dashboard.features.google
  const email = dashboard.features.email
  if (!wallet && !email && !list.some(item => item.enabled)) return null
  return <section className="panel manage-panel stack" style={{ marginTop: 20 }}><div className="panel-heading"><div><h2>Relances automatiques</h2><p>Activez-les une fois : Rudia s’en occupe chaque jour, sans doublon et en respectant les désinscriptions.</p></div><div className="feature-icon"><Rocket size={19} /></div></div><ProBadge dashboard={dashboard} />
    <label className="field">Heure d’envoi des relances (fuseau du commerce)<select value={hour} disabled={api.busy} onChange={event => { const value = Number(event.target.value); void api.run(async () => { await load('automation-hour', { hour: value }); api.report('Les relances partiront chaque jour à partir de ' + value + ' h.') }) }}>{Array.from({ length: 16 }, (_, index) => index + 6).map(value => <option key={value} value={value}>{value} h</option>)}</select></label>
    {api.status}<div className="manage-grid">{Object.entries(automationText).map(([kind, info]) => { const current = list.find(item => item.kind === kind); const Icon = info.icon; return <form key={kind + JSON.stringify(current)} className="stack campaign-preview" onSubmit={event => save(kind, event)}>
      <strong><Icon size={16} /> {info.title}</strong><small className="muted">{info.help} · {runs.find(item => item.kind === kind)?.total ?? 0} envoi(s) sur 30 jours</small>
      <label className="check"><input type="checkbox" name="enabled" defaultChecked={current?.enabled} /> Activer</label>
      <label>Canal<select name="channel" defaultValue={current?.channel ?? (wallet ? 'wallet' : 'email')}>{wallet && <option value="wallet">Notification Wallet (gratuite)</option>}{email && <option value="email">E-mail (membres ayant accepté)</option>}{current && ((current.channel === 'wallet' && !wallet) || (current.channel === 'email' && !email)) && <option value={current.channel}>Canal actuel indisponible</option>}</select></label>
      {kind === 'winback' && <label>Après (jours sans visite)<input name="days" type="number" min={7} max={365} defaultValue={current?.days ?? 30} /></label>}
      <label>Message<textarea name="message" rows={2} maxLength={300} minLength={3} required defaultValue={current?.message ?? info.message} /></label>
      <button className="btn outline" disabled={api.busy}>Enregistrer</button></form> })}</div></section>
}
