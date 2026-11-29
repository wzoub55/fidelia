'use client'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Bell, Cake, Check, Clock3, CreditCard, ExternalLink, Gift, KeyRound, Mail, MapPin, QrCode, Rocket, Settings2, Shield, Sparkles, Star, Store, Ticket, UserPlus, UsersRound } from 'lucide-react'
import { request, message } from './api'
import { Empty } from './brand'
import { PassPreview } from './public-layout'
import { ShareLink } from './share'
import type { Dashboard, HappyHour, Shop } from '@/lib/model'
import { findTemplate, templates } from '@/lib/templates'

const headings: Record<string, [string, string]> = {
  programme: ['Programme', 'Personnalisez la carte de fidélité et la récompense.'],
  croissance: ['Croissance', 'Bonus, parrainage, heures creuses, avis et caisse connectée.'],
  campagnes: ['Campagnes', 'Notifications Wallet gratuites, e-mails, SMS et relances automatiques.'],
  quartier: ['Quartier', 'Associez-vous aux commerces voisins et partagez vos clients.'],
  equipe: ['Équipe', 'Invitez vos vendeurs et gérez leurs accès.'],
  abonnement: ['Abonnement', 'Consultez votre formule et vos crédits SMS.'],
  admin: ['Administration', 'Gérez les établissements et vérifiez les intégrations.'],
}
export function TemplateSelect({ onPick }: { onPick?: (id: string) => void }) {
  const groups = [...new Set(templates.map(item => item.category))]
  return <label>Modèle de programme<select name="template" defaultValue="salon" onChange={event => onPick?.(event.target.value)}>{groups.map(group => <optgroup key={group} label={group}>{templates.filter(item => item.category === group).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</optgroup>)}</select></label>
}
export function Manage({ view, dashboard, onRefresh, onLogin }: { view: string; dashboard?: Dashboard; onRefresh: () => void; onLogin: () => void }) {
  const [title, description] = headings[view]
  const shop = dashboard?.shop.id
  return <><div className="page-heading"><div><h1>{title}<span>.</span></h1><p>{description}</p></div>{view === 'programme' && shop && <a className="btn primary" href={'/affiche/' + dashboard.shop.slug} onClick={() => { try { localStorage.setItem('fidelia-checklist-' + dashboard.shop.id + '-poster', 'on') } catch { /* stockage indisponible */ } }}><QrCode size={18} /> Affiche à imprimer</a>}</div>
    {view === 'admin' ? <Admin /> : !shop || !dashboard ? <section className="panel manage-panel"><Empty icon={Settings2} title="Ouvrir votre établissement" text="Connectez-vous pour accéder aux réglages de votre commerce." /><button className="btn primary" onClick={onLogin}>Se connecter <ArrowRight size={15} /></button></section> :
      view === 'programme' ? <Program dashboard={dashboard} onRefresh={onRefresh} /> : view === 'croissance' ? <Growth dashboard={dashboard} onRefresh={onRefresh} /> : view === 'quartier' ? <Partners shop={dashboard.shop} /> :
      view === 'equipe' ? <Team shop={shop} me={dashboard.email} /> : view === 'campagnes' ? <><Campaigns dashboard={dashboard} /><Automations dashboard={dashboard} /></> : <Billing shop={shop} />}
  </>
}
function useManage(shop?: string) {
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const call = useCallback((action: string, data?: Record<string, unknown>) => request(action, { shop, ...data }), [shop])
  async function run(work: () => Promise<void>) {
    if (lock.current) return
    lock.current = true; setFeedback(undefined); setBusy(true)
    try { await work() } catch (cause) { setFeedback({ error: true, text: message(cause) }) }
    finally { lock.current = false; setBusy(false) }
  }
  const report = (text: string) => setFeedback({ error: false, text })
  return { call, run, busy, report, setFeedback, status: feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'form-error' : 'toast'}>{feedback.error ? null : <Check size={16} />}{feedback.text}</p> }
}
const ProBadge = ({ dashboard }: { dashboard: Dashboard }) => dashboard.plan.pro ? null : <span className="pill">Formule Pro</span>

function Program({ dashboard, onRefresh }: { dashboard: Dashboard; onRefresh: () => void }) {
  const { shop, program } = dashboard
  const api = useManage(shop.id)
  const [color, setColor] = useState(shop.color)
  const [reward, setReward] = useState(program.reward)
  const [purchase, setPurchase] = useState(program.purchase)
  const [threshold, setThreshold] = useState(program.threshold)
  const [logo, setLogo] = useState(shop.logo ?? '')
  const [progress, setProgress] = useState(0)
  async function readLogo(file?: File) {
    if (!file) return
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5000000) { api.setFeedback({ error: true, text: 'Sélectionnez un PNG, JPEG ou WebP de 5 Mo maximum.' }); return }
    try {
      const bitmap = await createImageBitmap(file)
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 192; canvas.height = 192
        const crop = Math.min(bitmap.width, bitmap.height)
        canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, 192, 192)
        setLogo(canvas.toDataURL('image/webp', .88))
      } finally { bitmap.close() }
    } catch { api.setFeedback({ error: true, text: 'Ce fichier image est illisible.' }) }
  }
  function pick(id: string) {
    const model = findTemplate(id)
    setPurchase(model.purchase); setReward(model.reward); setThreshold(model.threshold); setColor(model.color); setProgress(0)
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    void api.run(async () => { await api.call('program', { ...data, purchase, color, reward, threshold, logo }); api.report('Programme enregistré. Les cycles en cours conservent leur récompense.'); onRefresh() })
  }
  return <div className="manage-grid">
    <section className="panel manage-panel"><div className="panel-heading"><div><h2>Règle et personnalisation</h2><p>Les modifications de la règle s’appliquent au prochain cycle.</p></div><div className="feature-icon"><Ticket size={19} /></div></div>
      {api.status}<form className="stack" onSubmit={submit}>
        <TemplateSelect onPick={pick} />
        <label>Achat éligible<input value={purchase} onChange={event => setPurchase(event.target.value)} minLength={2} maxLength={100} required /></label>
        <label>Achats payés avant le cadeau<input type="number" min={1} max={30} value={Number.isNaN(threshold) ? '' : threshold} onChange={event => { setThreshold(event.target.valueAsNumber); setProgress(0) }} required /></label>
        <label>Récompense<input value={reward} onChange={event => setReward(event.target.value)} minLength={2} maxLength={100} required /></label>
        <label>Couleur<input type="color" value={color} onChange={event => setColor(event.target.value)} /></label>
        <label>Logo du commerce<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => void readLogo(event.target.files?.[0])} /></label>
        {logo && <button type="button" className="btn outline" onClick={() => setLogo('')}>Retirer le logo</button>}
        <label>Fuseau horaire<input name="timezone" defaultValue={shop.timezone} required /></label>
        <label>Lien de réservation ou de commande<input name="booking" type="url" defaultValue={shop.booking_url ?? ''} placeholder="https://..." /></label>
        <div className="sticky-actions"><button className="btn primary" disabled={api.busy}>Enregistrer le programme <ArrowRight size={16} /></button></div>
      </form>
    </section>
    <section className="panel manage-panel"><div className="panel-heading"><div><h2>Aperçu de la carte</h2><p>Composition indicative pour Apple Wallet et Google Wallet.</p></div><div className="feature-icon"><Gift size={19} /></div></div>
      <PassPreview name={shop.name} color={color} logo={logo} count={progress} threshold={threshold >= 1 && threshold <= 30 ? threshold : 1} reward={reward} /><label className="field detail-form">Progression de l’aperçu<input type="range" min={0} max={threshold >= 1 && threshold <= 30 ? threshold : 1} value={progress} onChange={event => setProgress(event.target.valueAsNumber)} /></label>
      <div className="public-links"><a href={'/inscription/' + shop.slug} target="_blank" rel="noreferrer">Ouvrir l’inscription <ExternalLink size={12} /></a></div>
    </section>
  </div>
}

const dayNames = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
function Growth({ dashboard, onRefresh }: { dashboard: Dashboard; onRefresh: () => void }) {
  const api = useManage(dashboard.shop.id)
  const [shop, setShop] = useState<Shop>(dashboard.shop)
  const [hours, setHours] = useState<HappyHour[]>(dashboard.shop.happy_hours ?? [])
  const [apiKey, setApiKey] = useState<{ set: boolean; key?: string; endpoint?: string }>({ set: false })
  useEffect(() => { void api.call('growth').then(data => { setShop(data.shop); setHours(data.shop.happy_hours ?? []); setApiKey({ set: data.apiKey }) }).catch(cause => api.setFeedback({ error: true, text: message(cause) })) }, [api.call, api.setFeedback])
  const [lat, setLat] = useState(shop.latitude?.toString() ?? '')
  const [lng, setLng] = useState(shop.longitude?.toString() ?? '')
  useEffect(() => { setLat(shop.latitude?.toString() ?? ''); setLng(shop.longitude?.toString() ?? '') }, [shop.latitude, shop.longitude])
  function locate() {
    if (!navigator.geolocation) { api.setFeedback({ error: true, text: 'Géolocalisation indisponible sur cet appareil.' }); return }
    navigator.geolocation.getCurrentPosition(position => { setLat(position.coords.latitude.toFixed(6)); setLng(position.coords.longitude.toFixed(6)) }, () => api.setFeedback({ error: true, text: 'Position refusée. Saisissez-la à la main.' }))
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    const settings = { welcome_stamps: Number(data.welcome), referral_stamps: Number(data.referral), birthday_stamps: Number(data.birthday), happy_hours: hours, review_url: data.review ?? '', partner_offer: data.offer ?? '', latitude: lat ? Number(lat) : null, longitude: lng ? Number(lng) : null }
    void api.run(async () => { const reply = await api.call('growth-save', { settings }); setShop(reply.shop); api.report('Réglages enregistrés. Les cartes Wallet se mettent à jour.'); onRefresh() })
  }
  const update = (index: number, patch: Partial<HappyHour>) => setHours(list => list.map((item, position) => position === index ? { ...item, ...patch } : item))
  return <div className="manage-grid">
    <section className="panel manage-panel"><div className="panel-heading"><div><h2>Moteurs d’adhésion</h2><p>Les clients reçoivent ces bonus automatiquement.</p></div><div className="feature-icon"><Rocket size={19} /></div></div>
      {api.status}<form className="stack" onSubmit={save} key={shop.id + shop.welcome_stamps + shop.review_url}>
        <details className="section" open><summary><Sparkles size={16} /> Bonus automatiques</summary><div className="stack">
          <div className="field-row"><label>Tampons à l’inscription<input name="welcome" type="number" inputMode="numeric" min={0} max={10} defaultValue={shop.welcome_stamps} /></label><label>Tampons au parrain<input name="referral" type="number" inputMode="numeric" min={0} max={10} defaultValue={shop.referral_stamps} /></label></div>
          <label>Tampons le jour de l’anniversaire<input name="birthday" type="number" inputMode="numeric" min={0} max={10} defaultValue={shop.birthday_stamps} /></label>
          <small className="muted">Le parrain reçoit ses tampons au premier achat de son filleul. Si cet achat est corrigé, le bonus du parrain est annulé automatiquement.</small>
        </div></details>
        <details className="section"><summary><Clock3 size={16} /> Heures bonus {hours.length ? '· ' + hours.length + ' créneau(x)' : ''} <ProBadge dashboard={dashboard} /></summary><div className="stack">
          <small className="muted">Un passage compte double ou triple sur ces créneaux. Idéal pour remplir le mardi après-midi.</small>
          {hours.map((rule, index) => <div className="manage-item" key={index}><div className="stack"><div className="chips">{dayNames.map((label, day) => <button type="button" key={label} className={'chip' + (rule.days.includes(day + 1) ? ' active' : '')} aria-pressed={rule.days.includes(day + 1)} onClick={() => update(index, { days: rule.days.includes(day + 1) ? rule.days.filter(value => value !== day + 1) : [...rule.days, day + 1].sort() })}>{label}</button>)}</div>
            <div className="field-row"><label>De<input type="time" value={rule.start} onChange={event => update(index, { start: event.target.value })} /></label><label>À<input type="time" value={rule.end} onChange={event => update(index, { end: event.target.value })} /></label><label>Bonus<select value={rule.multiplier} onChange={event => update(index, { multiplier: Number(event.target.value) as 2 | 3 })}><option value={2}>×2</option><option value={3}>×3</option></select></label></div>
            <button type="button" className="text-btn" onClick={() => setHours(list => list.filter((_, position) => position !== index))}>Retirer ce créneau</button></div></div>)}
          {hours.length < 7 && <button type="button" className="btn outline" onClick={() => setHours(list => [...list, { days: [2], start: '14:00', end: '17:00', multiplier: 2 }])}>Ajouter un créneau bonus</button>}
        </div></details>
        <details className="section"><summary><Star size={16} /> Avis Google {shop.review_url ? '· actif' : ''}</summary><div className="stack">
          <label>Lien de votre fiche d’avis<input name="review" type="url" defaultValue={shop.review_url ?? ''} placeholder="https://g.page/r/…" /></label>
          <small className="muted">Le lien s’affiche sur la carte après un premier passage. Aucune récompense n’est liée au contenu de l’avis, conformément aux règles de Google et de la DGCCRF.</small>
        </div></details>
        <details className="section"><summary><Store size={16} /> Offre aux commerces partenaires</summary><div className="stack">
          <label>Votre offre pour leurs clients<input name="offer" maxLength={120} defaultValue={shop.partner_offer ?? ''} placeholder="-10 % sur présentation de leur carte" /></label>
        </div></details>
        <details className="section"><summary><MapPin size={16} /> Position du commerce {lat ? '· définie' : ''}</summary><div className="stack">
          <small className="muted">L’iPhone propose la carte sur l’écran verrouillé à l’approche de votre boutique.</small>
          <button type="button" className="btn outline" onClick={locate}><MapPin size={15} /> Utiliser ma position actuelle</button>
          <div className="field-row"><label>Latitude<input inputMode="decimal" value={lat} onChange={event => setLat(event.target.value)} /></label><label>Longitude<input inputMode="decimal" value={lng} onChange={event => setLng(event.target.value)} /></label></div>
        </div></details>
        <div className="sticky-actions"><button className="btn primary" disabled={api.busy}>Enregistrer <ArrowRight size={16} /></button></div>
      </form>
    </section>
    <section className="panel manage-panel stack"><div className="panel-heading"><div><h2>Caisse connectée</h2><p>SumUp, Zettle, Square ou votre logiciel de caisse ajoutent les tampons sans scan.</p></div><div className="feature-icon"><KeyRound size={19} /></div></div>
      <ProBadge dashboard={dashboard} />
      <p className="muted">{apiKey.set ? 'Une clé est active. En générer une nouvelle désactive l’ancienne.' : 'Aucune clé active.'}</p>
      {apiKey.key && <div className="campaign-preview stack"><strong>Copiez cette clé maintenant, elle ne sera plus affichée :</strong><code className="code wrap">{apiKey.key}</code><small>POST {apiKey.endpoint}</small><small>{'{ "card": "CODE", "amount_cents": 1850, "kind": "purchase" }'}</small></div>}
      <button className="btn outline" disabled={api.busy} onClick={() => void api.run(async () => { const reply = await api.call('api-key'); setApiKey({ set: true, key: reply.key, endpoint: reply.endpoint }) })}><KeyRound size={16} /> Générer une clé d’API</button>
    </section>
  </div>
}

type PartnerRow = { id: string; accepted_at: string | null; outgoing: boolean; name: string; slug: string; offer: string | null }
function Partners({ shop }: { shop: Shop }) {
  const api = useManage(shop.id)
  const [list, setList] = useState<PartnerRow[]>([])
  const refresh = useCallback(async (action = 'partners', data?: Record<string, unknown>) => setList((await api.call(action, data)).partners), [api.call])
  useEffect(() => { void refresh().catch(cause => api.setFeedback({ error: true, text: message(cause) })) }, [refresh, api.setFeedback])
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const slug = String(new FormData(form).get('slug'))
    void api.run(async () => { await refresh('partner-request', { slug }); form.reset(); api.report('Demande envoyée. Le commerce l’accepte depuis son espace Quartier.') })
  }
  const [link, setLink] = useState('')
  useEffect(() => setLink(window.location.origin + '/inscription/' + shop.slug), [shop.slug])
  const pending = list.filter(item => !item.accepted_at && !item.outgoing)
  return <div className="manage-grid"><section className="panel manage-panel stack"><div className="block-head"><h2>Échangez des clients avec vos voisins</h2><Store size={18} /></div>
    <ol className="steps-inline"><li>Envoyez votre lien au commerce voisin, ou collez le sien ci-dessous.</li><li>Le commerce accepte depuis son écran Quartier.</li><li>Chaque carte affiche l’offre de l’autre commerce.</li></ol>
    {link && <ShareLink url={link} text="Faisons découvrir nos commerces à nos clients : voici ma page Fidélia pour un partenariat." />}
    {api.status}
    {pending.length > 0 && <div className="todo">{pending.map(item => <div className="todo-row" key={item.id}><span className="todo-icon"><Store size={17} /></span><span><strong>{item.name}</strong><small>Vous propose un partenariat</small></span><button className="btn primary small-btn" disabled={api.busy} onClick={() => void api.run(() => refresh('partner-accept', { id: item.id }))}>Accepter</button></div>)}</div>}
    {list.filter(item => item.accepted_at || item.outgoing).map(item => <div className="person-row" key={item.id}><span className="avatar"><Store size={15} /></span><div><strong>{item.name}</strong><small>{item.accepted_at ? (item.offer ? 'Offre : ' + item.offer : 'Partenaire actif') : 'En attente de sa réponse'}</small></div><button className="text-btn" disabled={api.busy} onClick={() => void api.run(() => refresh('partner-remove', { id: item.id }))}>{item.accepted_at ? 'Retirer' : 'Annuler'}</button></div>)}
    {!list.length && <Empty icon={Store} title="Aucun partenaire pour l’instant" text="Le fleuriste, la boulangerie ou le café d’à côté sont de bons premiers partenaires." />}
    {!shop.partner_offer && <p className="muted small">Pensez à définir votre propre offre pour leurs clients dans Croissance.</p>}
  </section>
    <section className="panel manage-panel"><div className="block-head"><h2>Ajouter un partenaire</h2><UserPlus size={18} /></div><form className="stack" onSubmit={invite}><label>Lien Fidélia du commerce<input name="slug" required inputMode="url" autoComplete="off" placeholder="Collez le lien reçu" /></label><button className="btn primary" disabled={api.busy}>Proposer le partenariat <ArrowRight size={16} /></button></form>
    <a className="text-btn" href={'/quartier/' + shop.slug} target="_blank" rel="noreferrer">Voir votre page Quartier publique <ExternalLink size={12} /></a></section></div>
}

type Member = { user_id: string; email: string; role: string; paper: boolean; marketing: boolean }
type Invite = { id: string; email: string; role: string }
function Team({ shop, me }: { shop: string; me: string }) {
  const api = useManage(shop)
  const [members, setMembers] = useState<Member[]>([])
  const [invites, setInvites] = useState<Invite[]>([])
  const [role, setRole] = useState('seller')
  const update = useCallback(async () => { const data = await api.call('team'); setMembers(data.members); setInvites(data.invites) }, [api.call])
  useEffect(() => { void update().catch(cause => api.setFeedback({ error: true, text: message(cause) })) }, [update, api.setFeedback])
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = Object.fromEntries(new FormData(form))
    void api.run(async () => { const result = await api.call('team-invite', data); api.report(result.sent ? 'Invitation envoyée.' : 'Invitation créée. Transmettez le lien de connexion à cette personne.'); form.reset(); await update() })
  }
  const toggle = (member: Member, patch: Partial<Pick<Member, 'paper' | 'marketing'>>) => void api.run(async () => { await api.call('team-edit', { user: member.user_id, paper: member.paper, marketing: member.marketing, ...patch }); await update() })
  return <div className="manage-grid"><section className="panel manage-panel"><div className="block-head"><h2>L’équipe</h2><span className="pill">{members.length} membre{members.length > 1 ? 's' : ''}</span></div>
    {members.map(member => <div key={member.user_id}><div className="person-row"><span className="avatar">{member.email.slice(0, 2).toUpperCase()}</span><div><strong>{member.email}</strong><small>{member.role === 'manager' ? 'Gérant · tous les réglages' : 'Vendeur · caisse'}</small></div>
      {member.email === me ? <span className="pill">Vous</span> : <button className="text-btn" disabled={api.busy} onClick={() => { if (window.confirm('Retirer ' + member.email + ' de l’équipe ?')) void api.run(async () => { await api.call('team-revoke', { user: member.user_id }); await update() }) }}>Retirer</button>}</div>
      {member.role === 'seller' && <div className="switch-list" style={{ marginBottom: 8 }}>
        <label className="switch-row"><span><strong>Reprise des cartons papier</strong><small>Saisir les anciens tampons à l’ouverture</small></span><input type="checkbox" role="switch" checked={member.paper} disabled={api.busy} onChange={event => toggle(member, { paper: event.currentTarget.checked })} /></label>
        <label className="switch-row"><span><strong>Envoi de campagnes</strong><small>Notifications, e-mails et SMS</small></span><input type="checkbox" role="switch" checked={member.marketing} disabled={api.busy} onChange={event => toggle(member, { marketing: event.currentTarget.checked })} /></label>
      </div>}</div>)}
    {invites.map(invite => <div className="person-row" key={invite.id}><span className="avatar" data-color="peach"><Mail size={15} /></span><div><strong>{invite.email}</strong><small>Invitation en attente · {invite.role === 'manager' ? 'Gérant' : 'Vendeur'}</small></div><button className="text-btn" disabled={api.busy} onClick={() => void api.run(async () => { await api.call('team-revoke', { user: invite.id, pending: true }); await update() })}>Annuler</button></div>)}
  </section><section className="panel manage-panel"><div className="block-head"><h2>Inviter quelqu’un</h2><UserPlus size={18} /></div>{api.status}<form className="stack" onSubmit={invite}><label>Adresse e-mail<input required name="email" type="email" inputMode="email" autoComplete="off" /></label>
    <div className="option-cards" role="radiogroup" aria-label="Rôle"><label className="option-card"><input type="radio" name="role" value="seller" checked={role === 'seller'} onChange={() => setRole('seller')} /><strong>Vendeur</strong><small>Scanner et valider les passages</small></label><label className="option-card"><input type="radio" name="role" value="manager" checked={role === 'manager'} onChange={() => setRole('manager')} /><strong>Gérant</strong><small>Tous les réglages et l’abonnement</small></label></div>
    {role === 'seller' ? <div className="switch-list"><label className="switch-row"><span><strong>Reprise des cartons papier</strong></span><input name="paper" type="checkbox" role="switch" /></label><label className="switch-row"><span><strong>Envoi de campagnes</strong></span><input name="marketing" type="checkbox" role="switch" /></label></div> : <p className="muted small">Pour transmettre l’établissement : invitez le nouveau gérant, puis quittez l’établissement depuis « Mon établissement ».</p>}
    <button className="btn primary" disabled={api.busy}>Envoyer l’invitation <ArrowRight size={16} /></button></form></section></div>
}

const segments: Record<string, string> = { all: 'Tous les porteurs de carte', near: 'À un passage du cadeau', reward: 'Cadeau disponible', absent: 'Habitués absents' }
const channels: Record<string, string> = { wallet: 'Notification Wallet (gratuite)', email: 'E-mail', sms: 'SMS' }
const statuses: Record<string, string> = { queued: 'en attente', sending: 'en cours', accepted: 'acceptés', delivered: 'livrés', failed: 'échoués', excluded: 'exclus', uncertain: 'à rapprocher' }
type Quote = { count: number; credits: number; zones: Record<string, { people: number; segments: number; credits: number }>; skipped: number; sample: string; signature: string }
type CampaignList = { campaigns: { id: string; subject: string; channel: string; segment: string; created_at: string }[]; breakdown: { campaign_id: string; state: string; total: number }[]; returns: { campaign_id: string; eligible: number; returned: number }[]; credits: number; sms: boolean; email: boolean; wallet: boolean }
function Campaigns({ dashboard }: { dashboard: Dashboard }) {
  const api = useManage(dashboard.shop.id)
  const [channel, setChannel] = useState('wallet')
  const [segment, setSegment] = useState('all')
  const [text, setText] = useState('')
  const [goal, setGoal] = useState('')
  const [quote, setQuote] = useState<Quote>()
  const [overview, setOverview] = useState<CampaignList>()
  const confirmation = useRef<{ key: string; input: Record<string, unknown> } | null>(null)
  const refresh = useCallback(async () => setOverview(await api.call('campaign-list')), [api.call])
  useEffect(() => { void refresh().catch(cause => api.setFeedback({ error: true, text: message(cause) })) }, [refresh, api.setFeedback])
  const available = channel === 'wallet' ? true : channel === 'sms' ? overview?.sms : overview?.email
  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = { days: '45', ...Object.fromEntries(new FormData(event.currentTarget)), channel, segment, message: text }
    void api.run(async () => {
      const response = await api.call('campaign-quote', input)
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
    void api.run(async () => { const reply = await api.call('campaign-send', { ...saved.input, key: saved.key }); setQuote(undefined); confirmation.current = null; api.report(channel === 'wallet' ? (reply.count ?? 0) + ' carte(s) installée(s) dans un Wallet : la notification part dans les minutes qui suivent.' : 'Campagne placée dans la file d’envoi.'); await refresh() })
  }
  return <div className="manage-grid"><section className="panel manage-panel"><div className="panel-heading"><div><h2>Préparer un message</h2><p>{overview ? overview.credits + ' crédits SMS disponibles' : 'Choisissez votre canal et votre audience'}</p></div><div className="feature-icon"><Mail size={19} /></div></div>
  {api.status}<form className="stack" onSubmit={preview} onChange={() => setQuote(undefined)}>
    <label>Canal<select value={channel} onChange={event => { setChannel(event.target.value); if (event.target.value !== 'wallet' && segment === 'all') setSegment('near') }}>{Object.entries(channels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
    {channel === 'wallet' && <small className="muted"><Bell size={13} /> S’affiche sur l’écran verrouillé des clients ayant ajouté la carte. Une diffusion par jour, 300 caractères maximum.</small>}
    <label>Audience<select value={segment} onChange={event => setSegment(event.target.value)}>{Object.entries(segments).filter(([key]) => key !== 'all' || channel === 'wallet').map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
    {segment === 'absent' && <label>Sans visite depuis au moins (jours)<input name="days" type="number" min={1} max={365} defaultValue={45} required /></label>}
    <label>{channel === 'email' ? 'Objet de l’e-mail' : 'Titre interne'}<input name="subject" minLength={2} maxLength={100} required /></label>
    <label>Message<textarea value={text} onChange={event => setText(event.target.value)} rows={4} minLength={3} maxLength={channel === 'wallet' ? 300 : 1600} required /></label>
    <details><summary><Sparkles size={14} /> Rédiger avec l’assistant IA <ProBadge dashboard={dashboard} /></summary><div className="stack detail-form"><label>Objectif du message<input value={goal} onChange={event => setGoal(event.target.value)} maxLength={400} placeholder="Ex. remplir le mardi après-midi, nouveau menu, fêtes de fin d’année" /></label><button type="button" className="btn outline" disabled={api.busy} onClick={draft}><Sparkles size={16} /> Proposer un message</button></div></details>
    <div className="sticky-actions"><button className="btn primary" disabled={api.busy}>Calculer et prévisualiser <ArrowRight size={16} /></button></div></form>
  {quote && <div className="campaign-preview stack"><h3>{quote.count} destinataire{quote.count !== 1 ? 's' : ''} éligible{quote.count !== 1 ? 's' : ''}</h3>{channel === 'wallet' && <small className="muted">Seules les cartes ajoutées à Apple Wallet ou Google Wallet sont comptées.</small>}{channel === 'email' && <small className="muted">Seules les adresses confirmées par le client sont comptées.</small>}<p className="campaign-sample">{quote.sample}</p>{channel === 'sms' && <><strong>Total estimé • {quote.credits} crédits</strong>{Object.entries(quote.zones).map(([prefix, zone]) => <small key={prefix}>{prefix} · {zone.people} destinataires · {zone.segments} segments · {zone.credits} crédits</small>)}{quote.skipped > 0 && <small>{quote.skipped} numéro(s) absents ou hors zones couvertes</small>}</>}<button className="btn primary" onClick={send} disabled={api.busy || !quote.count || !available}>Confirmer l’envoi</button>{!available && <p className="muted">Le prestataire de ce canal doit être configuré.</p>}</div>}
  </section><section className="panel manage-panel"><div className="panel-heading"><h2>Historique des campagnes</h2><button className="text-btn" onClick={() => void api.run(refresh)}>Actualiser</button></div>{overview?.campaigns.length ? overview.campaigns.map(campaign => { const cohort = overview.returns.find(row => row.campaign_id === campaign.id); return <div className="manage-item" key={campaign.id}><div><strong>{campaign.subject}</strong><small>{channels[campaign.channel] ?? campaign.channel} · {campaign.segment.startsWith('auto-') ? 'automatique · ' : ''}{new Date(campaign.created_at).toLocaleDateString('fr-FR')}</small><small>{overview.breakdown.filter(row => row.campaign_id === campaign.id).map(row => row.total + ' ' + statuses[row.state]).join(' · ')}</small>{cohort && <small>Retour à 30 jours · {cohort.returned}/{cohort.eligible}</small>}</div></div> }) : <Empty icon={Mail} title="Aucune campagne envoyée" text="Vous retrouverez ici le suivi de vos envois." />}</section></div>
}

type Automation = { kind: string; enabled: boolean; channel: string; days: number; message: string }
const automationText: Record<string, { title: string; help: string; message: string; icon: typeof Cake }> = {
  birthday: { title: 'Anniversaire', help: 'Le jour J : tampons offerts (réglés dans Croissance) et message.', message: 'Joyeux anniversaire ! Vos tampons cadeaux vous attendent.', icon: Cake },
  near: { title: 'Cadeau tout proche', help: 'Dès qu’il ne manque qu’un passage, une fois par cycle.', message: 'Plus qu’un passage avant votre cadeau !', icon: Gift },
  winback: { title: 'Vous nous manquez', help: 'Après X jours sans visite, une fois par absence.', message: 'Cela fait longtemps ! Passez nous voir cette semaine.', icon: Bell },
}
function Automations({ dashboard }: { dashboard: Dashboard }) {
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
  return <section className="panel manage-panel stack" style={{ marginTop: 20 }}><div className="panel-heading"><div><h2>Relances automatiques</h2><p>Activez-les une fois : Fidélia s’en occupe chaque jour, sans doublon et en respectant les désinscriptions.</p></div><div className="feature-icon"><Rocket size={19} /></div></div><ProBadge dashboard={dashboard} />
    <label className="field">Heure d’envoi des relances (fuseau du commerce)<select value={hour} disabled={api.busy} onChange={event => { const value = Number(event.target.value); void api.run(async () => { await load('automation-hour', { hour: value }); api.report('Les relances partiront chaque jour à partir de ' + value + ' h.') }) }}>{Array.from({ length: 16 }, (_, index) => index + 6).map(value => <option key={value} value={value}>{value} h</option>)}</select></label>
    {api.status}<div className="manage-grid">{Object.entries(automationText).map(([kind, info]) => { const current = list.find(item => item.kind === kind); const Icon = info.icon; return <form key={kind + JSON.stringify(current)} className="stack campaign-preview" onSubmit={event => save(kind, event)}>
      <strong><Icon size={16} /> {info.title}</strong><small className="muted">{info.help} · {runs.find(item => item.kind === kind)?.total ?? 0} envoi(s) sur 30 jours</small>
      <label className="check"><input type="checkbox" name="enabled" defaultChecked={current?.enabled} /> Activer</label>
      <label>Canal<select name="channel" defaultValue={current?.channel ?? 'wallet'}><option value="wallet">Notification Wallet (gratuite)</option><option value="email">E-mail (membres ayant accepté)</option></select></label>
      {kind === 'winback' && <label>Après (jours sans visite)<input name="days" type="number" min={7} max={365} defaultValue={current?.days ?? 30} /></label>}
      <label>Message<textarea name="message" rows={2} maxLength={300} minLength={3} required defaultValue={current?.message ?? info.message} /></label>
      <button className="btn outline" disabled={api.busy}>Enregistrer</button></form> })}</div></section>
}

type BillingState = { billing: { status: string; customer: string | null; paid_until: string | null; sms_credits: number; cancel_at_period_end: boolean; plan: string } | null; config: { grace_days: number; email_quota: number; billing_required: boolean; free_members: number }; enabled: boolean; pro: boolean; smsPack?: number; plan: Dashboard['plan'] }
function Billing({ shop }: { shop: string }) {
  const api = useManage(shop)
  const [data, setData] = useState<BillingState>()
  useEffect(() => { void api.call('billing-status').then(setData).catch(cause => api.setFeedback({ error: true, text: message(cause) })) }, [api.call, api.setFeedback])
  function redirect(action: string, plan?: string) { void api.run(async () => { const reply = await api.call(action, plan ? { plan } : undefined); if (!reply.url) throw new Error('Paiement indisponible.'); window.location.assign(reply.url) }) }
  const names: Record<string, string> = { active: 'Actif', trialing: 'En essai', canceled: 'Résilié', past_due: 'Paiement en retard', unpaid: 'Impayé', paused: 'Suspendu', incomplete: 'À confirmer' }
  const subscribed = data?.billing && ['active', 'trialing', 'past_due', 'paused', 'unpaid'].includes(data.billing.status)
  const plans = [
    { id: 'gratuit', title: 'Gratuit', price: '0 €', unit: '', features: ['Jusqu’à ' + (data?.config.free_members ?? 50) + ' membres', 'Caisse, cartes Apple et Google Wallet', 'Bonus de bienvenue et parrainage'] },
    { id: 'essentiel', title: 'Essentiel', price: '30 €', unit: 'HT / an', features: ['Membres illimités', 'Notifications Wallet gratuites', 'Campagnes e-mail et SMS', 'Statistiques de retour client'] },
    { id: 'pro', title: 'Pro', price: data?.pro ? 'Sur abonnement' : 'Bientôt', unit: '', features: ['Relances automatiques', 'Assistant IA et heures bonus', 'Caisse connectée (API)', 'Plusieurs établissements'] },
  ]
  return <>{api.status}<div className="manage-grid"><section className="panel manage-panel stack"><div className="block-head"><h2>Votre formule</h2><span className={'pill' + (subscribed ? ' available' : '')}>{data?.billing ? names[data.billing.status] ?? 'En attente' : 'Sans abonnement'}</span></div>
    {data?.billing?.paid_until && <p className="muted small">{data.billing.cancel_at_period_end ? 'Accès jusqu’au ' : 'Prochaine échéance le '}{new Date(data.billing.paid_until).toLocaleDateString('fr-FR')}</p>}
    <div className="plans">{plans.map(plan => { const current = data?.plan.name === plan.id; const available = plan.id !== 'gratuit' && !subscribed && (plan.id === 'essentiel' ? data?.enabled : data?.pro); return <div className={'plan' + (current ? ' current' : '')} key={plan.id}>
      <div className="plan-head"><strong>{plan.title}</strong><span className="plan-price">{plan.price} <small>{plan.unit}</small></span></div>
      <ul>{plan.features.map(feature => <li key={feature}><Check size={15} />{feature}</li>)}</ul>
      {current ? <span className="pill available">Formule actuelle</span> : available ? <button className="btn primary" disabled={api.busy} onClick={() => redirect('billing-checkout', plan.id)}>Passer en {plan.title} <ArrowRight size={16} /></button> : null}
    </div> })}</div>
    {data?.billing?.customer && <button className="btn outline" onClick={() => redirect('billing-portal')} disabled={api.busy}>Factures et moyen de paiement <ExternalLink size={15} /></button>}
    {data && !data.enabled && <p className="muted small">Le paiement en ligne sera disponible une fois Stripe configuré.</p>}
  </section><section className="panel manage-panel stack"><div className="block-head"><h2>Envois</h2><Mail size={18} /></div>
    <div className="kpi-grid"><div className="kpi"><strong>{data?.billing?.sms_credits ?? 0}</strong><span>crédits SMS</span></div><div className="kpi"><strong>{data?.config.email_quota ?? '—'}</strong><span>e-mails / mois</span></div></div>
    <p className="muted small">Les notifications Wallet sont gratuites (une par jour). Un devis s’affiche avant chaque envoi SMS.</p>
    {data?.smsPack ? <button className="btn primary" onClick={() => redirect('billing-sms')} disabled={api.busy}>Acheter {data.smsPack} crédits SMS <ArrowRight size={16} /></button> : <p className="muted small">Les packs SMS seront disponibles une fois configurés.</p>}</section></div></>
}
type AdminData = { shops: { id: string; name: string; slug: string; suspended: boolean; is_demo: boolean; billing: { status: string; plan: string } | null }[]; integrations: Record<string, boolean>; health: { walletPending: number; walletRetrying: number; deliveryPending: number; deliveryUncertain: number; deliveryFailed: number } }
function Admin() {
  const api = useManage()
  const [admin, setAdmin] = useState<AdminData>()
  const reload = useCallback(async () => setAdmin(await api.call('admin-list')), [api.call])
  useEffect(() => { void reload().catch(cause => api.setFeedback({ error: true, text: message(cause) })) }, [reload, api.setFeedback])
  function make(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const input = Object.fromEntries(new FormData(form))
    void api.run(async () => { const result = await api.call('admin-create', input); api.report(result.sent ? 'Établissement créé et invitation envoyée.' : 'Établissement créé. L’invitation est disponible lors de la connexion.'); form.reset(); await reload() })
  }
  return <>{api.status}<div className="manage-grid"><section className="panel manage-panel"><div className="panel-heading"><div><h2>Établissements</h2><p>Commerces, abonnements et accès</p></div><div className="feature-icon"><Shield size={19} /></div></div>
    {admin && Object.entries(admin.integrations).map(([name, enabled]) => <span key={name} className={'pill ' + (enabled ? 'available' : '')} style={{ display: 'inline-block', margin: '0 4px 5px 0' }}>{name} · {enabled ? 'configuré' : 'à configurer'}</span>)}
    {admin?.shops.length ? admin.shops.map(shop => <div className="manage-item" key={shop.id}><div><strong>{shop.name}</strong><small>{shop.is_demo ? 'Démonstration · ' : ''}{shop.suspended ? 'Suspendu' : 'Ouvert'} · {shop.billing ? shop.billing.status + ' · ' + shop.billing.plan : 'Formule gratuite'}</small></div><button className="btn outline" disabled={api.busy} onClick={() => void api.run(async () => { setAdmin(await api.call('admin-toggle', { shop: shop.id, suspend: !shop.suspended })) })}>{shop.suspended ? 'Réactiver' : 'Suspendre'}</button></div>) : <Empty icon={Shield} title="Aucun établissement à afficher" text="Créez un commerce pour inviter son gérant." />}
  {admin && <div className="manage-item"><div><strong>Files de traitement</strong><small>Wallet · {admin.health.walletPending} en attente, {admin.health.walletRetrying} en reprise</small><small>Campagnes · {admin.health.deliveryPending} en attente, {admin.health.deliveryUncertain} à rapprocher, {admin.health.deliveryFailed} échec(s) sur 24 h</small></div><button className="btn outline" onClick={() => void api.run(reload)}>Actualiser</button></div>}
  </section><section className="panel manage-panel"><div className="panel-heading"><h2>Créer un établissement</h2></div><form className="stack" onSubmit={make}><label>Enseigne<input name="name" minLength={2} maxLength={60} required /></label><label>E-mail du premier gérant<input name="manager" type="email" required /></label><TemplateSelect /><label>Fuseau horaire<input name="timezone" defaultValue="Europe/Paris" required /></label><label className="check"><input type="checkbox" name="demo" /> Établissement fictif</label><button className="btn primary" disabled={api.busy}>Créer et inviter <ArrowRight size={16} /></button></form></section></div></>
}
