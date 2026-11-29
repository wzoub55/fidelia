'use client'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Activity, ArrowRight, Check, ChevronDown, Circle, ChevronRight, CircleHelp, CreditCard, Gift, History, LayoutGrid, LogOut, Mail, Map, Menu, Plus, QrCode, Rocket, ScanLine, Search, Shield, Stamp, Store, Ticket, UsersRound, WifiOff, X } from 'lucide-react'
import { Brand, Empty } from './brand'
import { Scanner } from './scanner'
import { ApiError, request, message } from './api'
import { Counter, ActivityRows, Modal, initials, Insights } from './presentation'
import { Manage, TemplateSelect } from './manage'
import { euros, movementLabels, type Card, type Dashboard, type Movement } from '@/lib/model'
import { happyMultiplier } from '@/lib/card-rules'

const core = [{ id: 'caisse', name: 'Caisse', icon: LayoutGrid }, { id: 'clients', name: 'Clients', icon: UsersRound }, { id: 'activite', name: 'Activité', icon: Activity }] as const
const extra = [{ id: 'programme', name: 'Programme', icon: Ticket }, { id: 'croissance', name: 'Croissance', icon: Rocket }, { id: 'campagnes', name: 'Campagnes', icon: Mail }, { id: 'quartier', name: 'Quartier', icon: Map }, { id: 'equipe', name: 'Équipe', icon: UsersRound }, { id: 'abonnement', name: 'Abonnement', icon: CreditCard }, { id: 'admin', name: 'Administration', icon: Shield }] as const
type View = (typeof core | typeof extra)[number]['id'] | 'plus'
type Dialog = 'scan' | 'login' | 'create' | 'shop' | 'help'

export function Console() {
  const [view, setView] = useState<View>('caisse')
  const [dashboard, setDashboard] = useState<Dashboard>()
  const [access, setAccess] = useState<Dashboard['access']>([])
  const [state, setState] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [modal, setModal] = useState<Dialog>()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [results, setResults] = useState<Card[]>()
  const [selected, setSelected] = useState<Card>()
  const [history, setHistory] = useState<Movement[]>([])
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(true)
  const [completed, setCompleted] = useState(false)
  const [unresolved, setUnresolved] = useState(false)
  const [scanKey, setScanKey] = useState(0)
  const [spend, setSpend] = useState('')
  const [report, setReport] = useState('')
  const inFlight = useRef(false)
  const pending = useRef<Record<string, unknown> | null>(null)
  const shop = dashboard?.shop
  const role = access.find(item => item.shop.id === shop?.id)
  const load = useCallback(async (id?: string) => {
    try {
      const reply = await request('bootstrap', { shop: id ?? sessionStorage.getItem('fidelia-shop') ?? undefined })
      setState(reply.state); setAccess(reply.access ?? []); setDashboard(reply.dashboard)
      if (reply.dashboard) sessionStorage.setItem('fidelia-shop', reply.dashboard.shop.id)
      if (reply.state === 'choose') setModal('shop')
      if (reply.state === 'admin') setView('admin')
      if (reply.state === 'onboarding') setModal('create')
    } catch (cause) { setState('error'); setError(message(cause)) }
  }, [])
  useEffect(() => {
    void load()
    const params = new URLSearchParams(window.location.search)
    if (params.get('auth') === 'expired') setError('Ce lien de connexion a expiré. Demandez un nouveau lien.')
    if (params.get('paiement') === 'confirme') { setView('abonnement'); setNotice('Retour de Stripe. L’état du paiement est synchronisé dès réception de la confirmation.') }
    if (params.get('paiement') === 'annule') setView('abonnement')
    // Liens des e-mails de notification : /?vue=quartier, /?vue=abonnement…
    const target = params.get('vue')
    if (target && [...core, ...extra].some(item => item.id === target)) setView(target as View)
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {})
    const update = () => setOnline(navigator.onLine)
    update()
    window.addEventListener('online', update); window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [load])
  useEffect(() => {
    if (!shop || view !== 'clients' || (!query.trim() && filter === 'all')) { setResults(undefined); return }
    let current = true
    const delay = setTimeout(() => void request('search', { shop: shop.id, query, filter }).then(reply => { if (current) setResults(reply.cards) }).catch(cause => { if (current) setError(message(cause)) }), 230)
    return () => { current = false; clearTimeout(delay) }
  }, [query, filter, shop, view])

  function go(next: View) { setView(next); setQuery(''); setFilter('all'); setResults(undefined); setError('') }
  function show(next: Dialog) { setError(''); setModal(next) }
  function scan() {
    if (shop) { setScanKey(value => value + 1); show('scan') }
    else if (state === 'guest') show('login')
    else if (state === 'onboarding') show('create')
    else setError('Connectez votre établissement pour ouvrir la caisse.')
  }
  async function openCard(lookup: string) {
    if (!shop) return
    setBusy(true); setError('')
    try {
      const reply = await request('card', { shop: shop.id, query: lookup })
      if (!reply.card) { setError('Aucune carte trouvée dans cet établissement.'); return }
      setModal(undefined); setSelected(reply.card); setHistory(reply.history); setNotice(''); setSpend('')
      setCompleted(false)
      const saved = sessionStorage.getItem('fidelia-op-' + shop.id + '-' + reply.card.id)
      pending.current = saved ? JSON.parse(saved) : null
      setUnresolved(Boolean(saved))
    } catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }
  async function operate(kind: string, amount?: number, reason?: string, replay = false) {
    if (!shop || !selected || inFlight.current) return
    const keyName = 'fidelia-op-' + shop.id + '-' + selected.id
    const saved = sessionStorage.getItem(keyName)
    const previous = pending.current ?? (saved ? JSON.parse(saved) : null)
    if (previous && !replay && (previous.version !== selected.version || previous.kind !== kind || previous.amount !== amount || previous.reason !== reason)) {
      setError('Terminez la confirmation précédente avec les mêmes paramètres.'); return
    }
    // Montant facultatif saisi en euros : il alimente le chiffre d’affaires et le panier moyen.
    const cents = kind === 'purchase' && spend.trim() ? Math.round(Number(spend.replace(',', '.')) * 100) : undefined
    if (cents !== undefined && (!Number.isFinite(cents) || cents < 0 || cents > 10000000)) { setError('Montant invalide.'); return }
    const payload = previous ? previous : { shop: shop.id, card: selected.id, version: selected.version, key: crypto.randomUUID(), kind, amount, reason, spend: cents }
    pending.current = payload
    sessionStorage.setItem(keyName, JSON.stringify(payload))
    inFlight.current = true; setBusy(true); setError('')
    try {
      const reply = await request('operate', payload)
      setSelected(reply.card); setHistory(reply.history); setNotice(movementLabels[kind as keyof typeof movementLabels] + '.')
      setCompleted(kind === 'purchase' || kind === 'reward'); setUnresolved(false)
      pending.current = null; sessionStorage.removeItem(keyName)
      // Rafraîchissement léger : compteurs, journal et la carte modifiée, sans recharger tout l’espace.
      void request('pulse', { shop: shop.id }).then(pulse => setDashboard(current => current && { ...current, metrics: pulse.metrics, movement: pulse.movement, members: current.members.map(item => item.id === reply.card.id ? reply.card : item) })).catch(() => {})
    } catch (cause) {
      const text = message(cause)
      if (cause instanceof ApiError && cause.status < 500) {
        pending.current = null; sessionStorage.removeItem(keyName); setUnresolved(false)
        if (cause.status === 409) await openCard(selected.id)
      } else setUnresolved(true)
      setError(text)
    } finally { setBusy(false); inFlight.current = false }
  }
  async function submit(event: FormEvent<HTMLFormElement>, action: string) {
    event.preventDefault()
    if (busy) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true); setError('')
    try {
      const reply = await request(action, values)
      if (action === 'login') { setModal(undefined); setNotice('Consultez votre boîte e-mail pour ouvrir votre espace.') }
      else { await load(reply.shop); setModal(undefined); go('programme') }
    } catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }
  async function logout() {
    try { await request('logout'); for (const key of Object.keys(sessionStorage)) if (key.startsWith('fidelia-')) sessionStorage.removeItem(key); setDashboard(undefined); setModal(undefined); go('caisse'); await load() }
    catch (cause) { setError(message(cause)) }
  }

  const settings = extra.filter(item => {
    if (item.id === 'admin') return dashboard?.isAdmin || state === 'admin'
    if (item.id === 'campagnes') return role?.marketing || role?.role === 'manager' || !dashboard
    return role?.role === 'manager' || !dashboard
  })
  const metrics = dashboard?.metrics
  const movements = dashboard?.movement ?? []
  const cards = results ?? (query || filter !== 'all' ? [] : dashboard?.members ?? [])
  const isManager = role?.role === 'manager'
  const bonus = shop ? happyMultiplier(shop.happy_hours ?? [], new Date(), shop.timezone) : 1
  const managedShops = access.filter(item => item.role === 'manager').length
  async function leave() {
    if (!shop || busy || !window.confirm('Quitter « ' + shop.name + ' » ? Vous perdrez l’accès à cet établissement.')) return
    setBusy(true); setError('')
    try { await request('team-leave', { shop: shop.id }); sessionStorage.removeItem('fidelia-shop'); setModal(undefined); setDashboard(undefined); go('caisse'); await load() }
    catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }
  async function aiReport() {
    if (!shop || busy) return
    setBusy(true); setError('')
    try { setReport((await request('ai-report', { shop: shop.id })).text) } catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }
  const errorText = error && <div role="alert" className="form-error">{error}</div>
  const nav = (items: readonly (typeof core | typeof extra)[number][]) => items.map(({ id, name, icon: Icon }) => <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)} className={view === id ? 'nav-active' : ''}><Icon size={18} />{name}{view === id && <i />}</button>)
  return <div className="app">
    <aside className="sidebar">
      <Brand />
      <button className="workspace-select" onClick={() => show('shop')}><span className="workspace-icon"><Store size={17} /></span><span><strong>{shop?.name ?? 'Mon établissement'}</strong><small>{role?.role === 'seller' ? 'Vendeur' : shop ? 'Gérant' : 'Espace fidélité'}</small></span><ChevronDown size={15} /></button>
      <nav aria-label="Navigation principale"><div className="nav-caption">ESPACE DE TRAVAIL</div>{nav(core)}{settings.length > 0 && <><div className="nav-caption spaced">GESTION</div>{nav(settings)}</>}</nav>
      <div className="sidebar-footer"><button className="help" onClick={() => show('help')}><CircleHelp size={18} /> Aide</button><div className="profile"><span className="avatar">{dashboard?.email ? dashboard.email.slice(0, 2).toUpperCase() : <Store size={16} />}</span><span><strong>{dashboard?.email ?? 'Mon espace'}</strong><small>{dashboard ? 'Compte connecté' : 'Compte commerçant'}</small></span><button className="icon-btn" aria-label={dashboard ? 'Se déconnecter' : 'Se connecter'} onClick={() => dashboard ? void logout() : show('login')}>{dashboard ? <LogOut size={16} /> : <ChevronRight size={17} />}</button></div></div>
    </aside>
    <div className="main">
      <header className="topbar"><div className="desktop-crumb"><Store size={16} /> Espace commerçant <ChevronRight size={13} /><strong>{[...core, ...extra].find(item => item.id === view)?.name ?? 'Plus'}</strong></div><div className="mobile-brand"><Brand /></div><div className="top-actions"><span className="status"><i className={state === 'ready' && online ? 'live' : ''} />{!online ? 'Hors ligne' : state === 'ready' ? 'Caisse en ligne' : state === 'loading' ? 'Connexion…' : 'Espace commerçant'}</span><button className="icon-btn top-help" aria-label="Aide" onClick={() => show('help')}><CircleHelp size={19} /></button><button className="avatar top-avatar" aria-label="Compte et établissement" onClick={() => show('shop')}>{dashboard?.email ? dashboard.email.slice(0, 2).toUpperCase() : <Store size={16} />}</button></div></header>
      <main className="content">
        {(!online || state === 'unconfigured' || state === 'error') && <div className="connection"><WifiOff size={16} />{!online ? 'Connexion interrompue. Réessayez après la reconnexion.' : state === 'unconfigured' ? 'Configuration de la base de données requise (DATABASE_URL).' : 'Impossible de joindre votre espace.'}{state === 'error' && <button onClick={() => void load(shop?.id)}>Réessayer</button>}</div>}
        {notice && <div role="status" className="toast"><Check size={18} />{notice}<button className="icon-btn" aria-label="Fermer la notification" onClick={() => setNotice('')}><X size={16} /></button></div>}
        {!modal && !selected && errorText}
        {view === 'caisse' && bonus > 1 && <div role="status" className="toast"><Rocket size={18} />Heure bonus en cours : chaque passage compte {bonus} tampons.</div>}
        {view === 'caisse' && isManager && dashboard && <Checklist dashboard={dashboard} go={go} />}
        {view === 'caisse' && <Counter data={dashboard} scan={scan} find={value => { if (shop) { go('clients'); setQuery(value) } else if (state === 'guest') show('login'); else setError('Connectez votre établissement pour rechercher une carte.') }} clients={() => go('clients')} activity={() => go('activite')} />}
        {view === 'clients' && <><div className="page-heading"><div><h1>Clients<span>.</span></h1><p>Retrouvez les membres et consultez leurs cartes.</p></div>{shop && <a className="btn primary" href={'/affiche/' + shop.slug}><QrCode size={18} /> QR d’inscription</a>}</div>
          <section className="panel list-panel"><div className="toolbar"><div className="search-box"><Search size={18} /><input aria-label="Rechercher un client" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nom, e-mail ou code de carte" /></div><select aria-label="Filtrer les clients" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Tous les clients</option><option value="reward">Cadeau disponible</option><option value="near">À un passage du cadeau</option></select></div>
          {cards.length ? <div className="clients-table"><div className="clients-head"><span>Client</span><span>Code carte</span><span>Progression</span><span /></div>{cards.map(card => <button className="client-row" key={card.id} onClick={() => void openCard(card.id)}><span className="person"><b className="avatar">{initials(card.first_name, card.last_name)}</b><span><strong>{card.first_name} {card.last_name}</strong><small>{card.email}</small></span></span><span className="code">{card.code}</span><span className={card.count === card.program.threshold ? 'pill available' : 'pill'}>{card.count}/{card.program.threshold}</span><ChevronRight size={17} /></button>)}</div> : <Empty icon={UsersRound} title={query ? 'Aucun résultat' : 'Aucun client à afficher'} text={query ? 'Essayez un autre nom ou le code de la carte.' : 'Les cartes apparaîtront après les inscriptions confirmées.'} />}</section></>}
        {view === 'activite' && <><div className="page-heading"><div><h1>Activité<span>.</span></h1><p>Suivez les visites et les récompenses de votre établissement.</p></div></div><div className="stats-grid secondary">{[{ title: 'Deuxième visite à 45 jours', value: metrics?.eligible ? Math.round(metrics.returning / metrics.eligible * 100) + ' %' : '—', note: metrics ? metrics.returning + ' retours · ' + metrics.eligible + ' membres éligibles' : 'Cohorte en attente' }, { title: 'Cadeaux disponibles', value: metrics?.available ?? '—', note: 'Sur les cartes actives' }, { title: 'Habitués absents', value: metrics?.absent ?? '—', note: 'Dernière visite il y a 45 jours ou plus' }].map(item => <div className="panel stat" key={item.title}><div className="stat-info"><strong>{item.value}</strong><h3>{item.title}</h3><p>{item.note}</p></div></div>)}</div>
          <Insights data={dashboard?.insights} busy={busy} onPeriod={days => { if (!shop) return; setBusy(true); void request('insights', { shop: shop.id, days }).then(reply => setDashboard(current => current && { ...current, insights: reply.insights })).catch(cause => setError(message(cause))).finally(() => setBusy(false)) }} />
          {isManager && managedShops > 1 && <Network current={shop?.id} open={id => { setModal(undefined); go('activite'); void load(id) }} />}
          {isManager && <section className="panel activity-card stack"><div className="panel-heading"><div><h2>Bilan de l’assistant IA</h2><p>Analyse anonymisée de vos chiffres et trois actions pour la semaine{managedShops > 1 ? ' · ' + managedShops + ' établissements gérés' : ''}.</p></div><button className="btn outline" disabled={busy} onClick={() => void aiReport()}><Rocket size={16} /> {report ? 'Actualiser' : 'Générer le bilan'}</button></div>{report && <p className="campaign-sample">{report}</p>}</section>}
          <section className="panel activity-card"><div className="panel-heading"><div><h2>Journal des mouvements</h2><p>Passages, cadeaux, reprises et corrections</p></div><select aria-label="Type de mouvement" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Tous</option>{Object.entries(movementLabels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></div><ActivityRows rows={movements.filter(row => filter === 'all' || row.kind === filter)} zone={shop?.timezone} /></section></>}
        {view === 'plus' && <><div className="page-heading"><div><h1>Plus<span>.</span></h1><p>Gérez votre espace commerçant.</p></div></div><section className="panel more-list">{nav(settings)}<button onClick={() => show('shop')}><Store size={20} /> Mon établissement <ChevronRight size={18} /></button><button onClick={() => show('help')}><CircleHelp size={20} /> Aide <ChevronRight size={18} /></button></section></>}
        {extra.some(item => item.id === view) && <Manage key={view + (shop?.id ?? '')} view={view} dashboard={dashboard} onRefresh={() => void load(shop?.id)} onLogin={() => show('login')} />}
      </main>
    </div>
    <nav className="mobile-nav" aria-label="Navigation mobile">{[...core, { id: 'plus', name: 'Plus', icon: Menu } as const].map(({ id, name, icon: Icon }) => <button className={view === id || (id === 'plus' && extra.some(item => item.id === view)) ? 'nav-active' : ''} key={id} onClick={() => go(id)}><Icon size={21} /><span>{name}</span></button>)}</nav>
    {modal === 'scan' && <Modal title="Scanner une carte" onClose={() => setModal(undefined)}><Scanner key={scanKey} onRead={code => void openCard(code)} /><form className="stack" onSubmit={event => { event.preventDefault(); void openCard(String(new FormData(event.currentTarget).get('code'))) }}><label>Code inscrit sur la carte<input name="code" autoComplete="off" placeholder="Ex. 7H2K9V6M" required /></label>{errorText}{error && <button type="button" className="btn outline" onClick={() => { setScanKey(value => value + 1); setError('') }}>Relancer la caméra</button>}<button className="btn primary" disabled={busy}>Retrouver la carte <ArrowRight size={16} /></button></form></Modal>}
    {modal === 'login' && <Modal title="Ouvrir mon espace" onClose={() => setModal(undefined)}><p className="muted">Recevez un lien de connexion sur votre adresse e-mail professionnelle.</p><form className="stack" onSubmit={event => void submit(event, 'login')}><label>Adresse e-mail<input name="email" type="email" autoComplete="email" required placeholder="bonjour@moncommerce.fr" /></label>{errorText}<button className="btn primary" disabled={busy}>Envoyer le lien <ArrowRight size={17} /></button></form></Modal>}
    {modal === 'create' && <Modal title="Créer un établissement" onClose={() => setModal(undefined)}><form className="stack" onSubmit={event => void submit(event, 'create')}><label>Nom de l’établissement<input name="name" required maxLength={60} /></label><TemplateSelect /><label>Fuseau horaire<input name="timezone" defaultValue={Intl.DateTimeFormat().resolvedOptions().timeZone} required /></label>{errorText}<button className="btn primary" disabled={busy}>Créer mon espace <ArrowRight size={17} /></button></form></Modal>}
    {modal === 'shop' && <Modal title="Mon établissement" onClose={() => setModal(undefined)}><div className="stack">{access.map(item => <button className="btn outline" key={item.shop.id} onClick={() => { setModal(undefined); go('caisse'); void load(item.shop.id) }}><Store size={18} /> {item.shop.name} <ChevronRight size={16} /></button>)}{dashboard || state === 'onboarding' || state === 'admin' || state === 'choose' ? <><button className="btn primary" onClick={() => show('create')}><Plus size={18} /> Créer un établissement</button>{shop && <button className="btn outline" disabled={busy} onClick={() => void leave()}><X size={18} /> Quitter « {shop.name} »</button>}<button className="btn outline" onClick={() => void logout()}><LogOut size={18} /> Se déconnecter</button></> : <button className="btn primary" onClick={() => show('login')}>Se connecter <ArrowRight size={18} /></button>}{errorText}</div></Modal>}
    {modal === 'help' && <Modal title="Aide au comptoir" onClose={() => setModal(undefined)}><div className="help-steps"><p><ScanLine size={20} /><span><strong>Identifier la carte</strong>Scannez le QR personnel ou saisissez le code indiqué sur la carte.</span></p><p><Stamp size={20} /><span><strong>Confirmer l’achat éligible</strong>Le compteur évolue après votre validation.</span></p><p><Gift size={20} /><span><strong>Remettre un cadeau</strong>Une carte pleine affiche l’action de remise.</span></p></div>{shop && <a href={'/affiche/' + shop.slug} className="btn outline"><QrCode size={18} /> Affichette d’inscription</a>}</Modal>}
    {selected && <Modal title={selected.first_name + ' ' + selected.last_name} onClose={() => { if (!busy) { setSelected(undefined); setError('') } }}><div className="card-summary"><div><span>Passages payés</span><strong>{selected.count}<small>/{selected.program.threshold}</small></strong></div><div className="code">{selected.code}</div></div><div className="progress" role="progressbar" aria-label="Progression" aria-valuemax={selected.program.threshold} aria-valuenow={selected.count}><span style={{ width: selected.count / selected.program.threshold * 100 + '%' }} /></div><p className="muted">{selected.count === selected.program.threshold ? 'Cadeau disponible · ' : 'Récompense · '}{selected.program.reward}</p>{errorText}{notice && <p role="status" className="success-text">{notice}</p>}<div className="stack">{selected.count < selected.program.threshold && !completed && <label>Montant de l’achat en € (facultatif)<input inputMode="decimal" value={spend} onChange={event => setSpend(event.target.value)} placeholder="Ex. 18,50" maxLength={9} />{bonus > 1 && <small className="pill available">Heure bonus · ×{bonus}</small>}</label>}<button className="btn primary" disabled={busy || !online || completed || unresolved} onClick={() => void operate(selected.count === selected.program.threshold ? 'reward' : 'purchase')}>{selected.count === selected.program.threshold ? <><Gift size={18} /> Remettre le cadeau</> : <><Stamp size={18} /> Valider le passage</>}</button>{unresolved && <button className="btn primary" disabled={busy || !online} onClick={() => { const item = pending.current; if (item) void operate(String(item.kind), item.amount as number | undefined, item.reason as string | undefined, true) }}>Réessayer la confirmation</button>}{notice && <button className="btn outline" onClick={() => { setSelected(undefined); scan() }}><ScanLine size={18} /> Retour au scanner</button>}
    {!selected.paper_used && selected.count < selected.program.threshold && !history.some(item => item.kind === 'purchase' || item.kind === 'reward') && (role?.paper || isManager) && <details><summary>Reprendre un carton papier</summary><form className="stack detail-form" onSubmit={event => { event.preventDefault(); void operate('paper', Number(new FormData(event.currentTarget).get('amount'))) }}><label>Nombre de tampons<input type="number" name="amount" min={0} max={selected.program.threshold} defaultValue={0} required /></label><button className="btn outline" disabled={busy || !online || unresolved}>Confirmer la reprise</button></form></details>}
    {isManager && history.length > 0 && <details><summary>Corriger le dernier mouvement</summary><form className="stack detail-form" onSubmit={event => { event.preventDefault(); void operate('reversal', undefined, String(new FormData(event.currentTarget).get('reason'))) }}><label>Motif<input name="reason" minLength={3} maxLength={250} required /></label><button className="btn outline" disabled={busy || !online || unresolved}>Enregistrer la correction</button></form></details>}</div><h3 className="history-title"><History size={16} /> Historique</h3><ActivityRows rows={history} zone={shop?.timezone} details /></Modal>}
  </div>
}

/** Premiers pas du gérant : disparaît une fois tout fait ou masqué (préférence locale). */
function Checklist({ dashboard, go }: { dashboard: Dashboard; go: (view: View) => void }) {
  const key = 'fidelia-checklist-' + dashboard.shop.id
  const [hidden, setHidden] = useState(true)
  const [poster, setPoster] = useState(false)
  useEffect(() => { try { setHidden(localStorage.getItem(key) === 'off'); setPoster(localStorage.getItem(key + '-poster') === 'on') } catch { setHidden(false) } }, [key])
  const { shop, members, movement, program } = dashboard
  const steps: { label: string; done: boolean; action: () => void; cta: string }[] = [
    { label: 'Personnaliser la carte (logo, couleur, récompense)', done: Boolean(shop.logo) && program.reward.length > 0, action: () => go('programme'), cta: 'Programme' },
    { label: 'Imprimer l’affiche QR pour le comptoir', done: poster, action: () => { try { localStorage.setItem(key + '-poster', 'on') } catch { /* stockage indisponible */ } setPoster(true); window.open('/affiche/' + shop.slug, '_blank') }, cta: 'Affiche' },
    { label: 'Inscrire votre premier client', done: members.length > 0, action: () => window.open('/inscription/' + shop.slug, '_blank'), cta: 'Inscription' },
    { label: 'Valider un premier passage en caisse', done: movement.some(item => item.kind === 'purchase'), action: () => go('clients'), cta: 'Clients' },
    { label: 'Activer un moteur de croissance (avis Google, heures bonus…)', done: Boolean(shop.review_url) || (shop.happy_hours ?? []).length > 0, action: () => go('croissance'), cta: 'Croissance' },
  ]
  const remaining = steps.filter(step => !step.done).length
  if (hidden || remaining === 0) return null
  return <section className="panel activity-card stack" style={{ marginBottom: 16 }}><div className="panel-heading"><div><h2>Bien démarrer</h2><p>{steps.length - remaining}/{steps.length} étapes terminées</p></div><button className="text-btn" onClick={() => { try { localStorage.setItem(key, 'off') } catch { /* stockage indisponible */ } setHidden(true) }}>Masquer</button></div>
    <ul className="checklist">{steps.map(step => <li key={step.label} className={step.done ? 'done' : ''}>{step.done ? <Check size={16} /> : <Circle size={16} />}<span>{step.label}</span>{!step.done && <button className="text-btn" onClick={step.action}>{step.cta}</button>}</li>)}</ul></section>
}

type NetworkRow = { id: string; name: string; metrics: Dashboard['metrics'] | null; insights: Dashboard['insights'] | null }
/** Vue consolidée des établissements gérés (réseau, franchise, plusieurs boutiques). */
function Network({ current, open }: { current?: string; open: (id: string) => void }) {
  const [list, setList] = useState<NetworkRow[]>()
  useEffect(() => { void request('network').then(reply => setList(reply.shops)).catch(() => setList([])) }, [])
  if (!list?.length) return null
  const total = (pick: (row: NetworkRow) => number) => list.reduce((sum, row) => sum + pick(row), 0)
  return <section className="panel activity-card"><div className="panel-heading"><div><h2>Vos établissements</h2><p>{list.length} commerces · {total(row => row.insights?.members ?? 0)} membres · {euros(total(row => row.insights?.revenue ?? 0))} sur 30 jours</p></div></div>
    <div className="activity-rows">{list.map(row => <button type="button" className="activity-row" style={{ width: '100%', textAlign: 'left', background: 'none', border: 0, cursor: 'pointer' }} key={row.id} onClick={() => open(row.id)}><span className="avatar"><Store size={16} /></span><span><strong>{row.name}{row.id === current ? ' · ouvert' : ''}</strong><small>{row.metrics?.purchases ?? 0} passage(s) aujourd’hui · {row.insights?.newMembers ?? 0} nouveau(x) membre(s) sur 30 j · 2e visite {row.metrics?.eligible ? Math.round(row.metrics.returning / row.metrics.eligible * 100) + ' %' : '—'}</small></span><span className="pill">{euros(row.insights?.revenue ?? 0)}</span></button>)}</div></section>
}
