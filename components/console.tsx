'use client'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { Activity, ArrowRight, Bell, Check, ChevronDown, Palette, PartyPopper, UserPlus, ChevronRight, CircleHelp, CreditCard, Gift, History, LayoutGrid, LogOut, Mail, Map, Menu, Plus, QrCode, Rocket, ScanLine, Search, Shield, Stamp, Store, Ticket, UsersRound, WifiOff, X } from 'lucide-react'
import { Brand, Empty } from './brand'
import { Scanner } from './scanner'
import { ApiError, request, message } from './api'
import { ActivityRows, Counter, Modal, initials } from './presentation'
import { ActivityView } from './activity'
import { Manage, ShopCreationFields } from './manage'
import { euros, movementLabels, type Card, type Dashboard, type Movement } from '@/lib/model'
import { StaffHelp, StaffLogin, StaffWelcome, TimezoneSelect } from './staff-access'
import { RudiaLanding } from './rudia-landing'
import { MemberForm, hasEmail, memberPageSize } from './staff-members'
import { happyMultiplier } from '@/lib/card-rules'

const core = [{ id: 'caisse', name: 'Caisse', icon: LayoutGrid }, { id: 'clients', name: 'Clients', icon: UsersRound }, { id: 'activite', name: 'Activité', icon: Activity }] as const
const extra = [{ id: 'programme', name: 'Programme', icon: Ticket }, { id: 'profil', name: 'Profil du commerce', icon: Store }, { id: 'croissance', name: 'Croissance', icon: Rocket }, { id: 'campagnes', name: 'Campagnes', icon: Mail }, { id: 'quartier', name: 'Quartier', icon: Map }, { id: 'equipe', name: 'Équipe', icon: UsersRound }, { id: 'abonnement', name: 'Abonnement', icon: CreditCard }, { id: 'admin', name: 'Administration', icon: Shield }] as const
type View = (typeof core | typeof extra)[number]['id'] | 'plus'
type Dialog = 'scan' | 'login' | 'create' | 'shop' | 'help' | 'member' | 'notices'
type ShopNotice = { id: number; title: string; body: string; link: string | null; created_at: string }

export function Console({ hasSession }: { hasSession: boolean }) {
  const [requestedView, setView] = useState<View>('caisse')
  const [dashboard, setDashboard] = useState<Dashboard>()
  const [access, setAccess] = useState<Dashboard['access']>([])
  const [canCreateShop, setCanCreateShop] = useState(false)
  const [state, setState] = useState(hasSession ? 'loading' : 'guest')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [modal, setModal] = useState<Dialog>()
  const [query, setQuery] = useState('')
  const [campaignSegment, setCampaignSegment] = useState('all')
  const [filter, setFilter] = useState('all')
  const [results, setResults] = useState<{ cards: Card[]; total: number }>()
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)
  const [flags, setFlags] = useState<Dashboard['features']>()
  const [inbox, setInbox] = useState<ShopNotice[]>([])
  const [inboxLoading, setInboxLoading] = useState(false)
  const [selected, setSelected] = useState<Card>()
  const [history, setHistory] = useState<Movement[]>([])
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(true)
  const [completed, setCompleted] = useState(false)
  const [unresolved, setUnresolved] = useState(false)
  const [scanKey, setScanKey] = useState(0)
  const [spend, setSpend] = useState('')
  const inFlight = useRef(false)
  const pending = useRef<Record<string, unknown> | null>(null)
  const shop = dashboard?.shop
  const shopId = shop?.id
  const role = access.find(item => item.shop.id === shop?.id)
  const isManager = role?.role === 'manager'
  const settings = extra.filter(item => {
    if (item.id === 'admin') return dashboard?.isAdmin || state === 'admin'
    if (item.id === 'campagnes') return role?.marketing || isManager
    return isManager
  })
  const view = extra.some(item => item.id === requestedView) && !settings.some(item => item.id === requestedView) ? 'caisse' : requestedView
  const latestLoad = useRef(0)
  const load = useCallback(async (id?: string) => {
    const sequence = ++latestLoad.current
    try {
      const reply = await request('bootstrap', { shop: id ?? sessionStorage.getItem('rudia-shop') ?? undefined })
      if (sequence !== latestLoad.current) return
      setState(reply.state); setAccess(reply.access ?? []); setDashboard(reply.dashboard)
      setCanCreateShop(reply.canCreateShop === true)
      setFlags(reply.dashboard?.features ?? reply.features)
      if (reply.dashboard) sessionStorage.setItem('rudia-shop', reply.dashboard.shop.id)
      if (reply.state === 'choose') setModal('shop')
      if (reply.state === 'admin') setView('admin')
    } catch (cause) {
      if (sequence === latestLoad.current) { setCanCreateShop(false); setState('error'); setError(message(cause)) }
    }
  }, [])
  useEffect(() => {
    void load()
    const params = new URLSearchParams(window.location.search)
    if (params.get('auth') === 'expired') setError('Ce lien de connexion a expiré. Demandez un nouveau lien.')
    if (params.get('paiement') === 'confirme') { setView('abonnement'); setNotice('Retour de Stripe. L’état du paiement est synchronisé dès réception de la confirmation.') }
    if (params.get('paiement') === 'annule') setView('abonnement')
    // Liens des e-mails de notification : /?vue=quartier, /?vue=abonnement…
    const syncView = () => {
      const target = new URLSearchParams(window.location.search).get('vue') ?? 'caisse'
      if (target === 'plus' || [...core, ...extra].some(item => item.id === target)) {
        setView(target as View)
        setCampaignSegment('all')
        setModal(undefined)
        setSelected(undefined)
      }
    }
    if (params.has('vue')) syncView()
    window.addEventListener('popstate', syncView)
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {})
    const update = () => setOnline(navigator.onLine)
    update()
    window.addEventListener('online', update); window.addEventListener('offline', update)
    return () => { window.removeEventListener('popstate', syncView); window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [load])
  useEffect(() => {
    if (!shopId || view !== 'clients') return
    let current = true
    const delay = setTimeout(() => void request('members', { shop: shopId, query, filter, offset: page * memberPageSize }).then(reply => {
      if (!current) return
      if (page > 0 && !reply.cards.length && page * memberPageSize >= reply.total) setPage(Math.max(0, Math.ceil(reply.total / memberPageSize) - 1))
      else setResults({ cards: reply.cards, total: reply.total })
    }).catch(cause => { if (current) setError(message(cause)) }), 200)
    return () => { current = false; clearTimeout(delay) }
  }, [query, filter, shopId, view, page, revision])

  function go(next: View) {
    const url = new URL(window.location.href)
    if ((url.searchParams.get('vue') ?? 'caisse') !== next) {
      if (next === 'caisse') url.searchParams.delete('vue')
      else url.searchParams.set('vue', next)
      window.history.pushState(null, '', url)
    }
    setCampaignSegment('all'); setView(next); setQuery(''); setFilter('all'); setPage(0); setResults(undefined); setError('') }
  function show(next: Dialog) { setError(''); setModal(next) }
  function scan() {
    if (shop) { setScanKey(value => value + 1); show('scan') }
    else if (state === 'guest') show('login')
    else if (state === 'onboarding' && canCreateShop) show('create')
    else setError('Connectez votre établissement pour ouvrir la caisse.')
  }
  async function openCard(lookup: string) {
    if (!shop) return
    setBusy(true); setError('')
    try {
      const reply = await request('card', { shop: shop.id, query: lookup })
      if (!reply.card) { setError('Aucune carte trouvée dans cet établissement.'); return }
      displayCard(reply.card, reply.history, shop.id)
    } catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }
  function displayCard(card: Card, movements: Movement[], id: string) {
    setModal(undefined); setSelected(card); setHistory(movements); setNotice(''); setSpend(''); setCompleted(false)
    const key = 'rudia-op-' + id + '-' + card.id
    const legacyKey = 'fidelia-op-' + id + '-' + card.id
    const durableKey = pendingPrefix(id) + card.id
    const saved = localStorage.getItem(durableKey) ?? sessionStorage.getItem(key) ?? sessionStorage.getItem(legacyKey)
    if (saved) {
      localStorage.setItem(durableKey, saved)
      sessionStorage.removeItem(key)
      sessionStorage.removeItem(legacyKey)
    }
    pending.current = saved ? JSON.parse(saved) : null
    setUnresolved(Boolean(saved))
  }
  async function saveMember(event: FormEvent<HTMLFormElement>, card?: Card) {
    event.preventDefault()
    if (!shop || busy) return
    setBusy(true); setError('')
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget))
      const reply = await request(card ? 'member-save' : 'member-create', { shop: shop.id, ...data, card: card?.id })
      displayCard(reply.card, reply.history, shop.id)
      setRevision(value => value + 1)
      setNotice(card ? 'Coordonnées enregistrées.' : 'Carte créée. Code : ' + reply.card.code)
    } catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }
  async function deleteMember(card: Card) {
    if (!shop || busy || unresolved || !window.confirm('Supprimer définitivement cette carte et anonymiser ses coordonnées ?')) return
    setBusy(true); setError('')
    try {
      await request('member-delete', { shop: shop.id, card: card.id })
      setSelected(undefined); setRevision(value => value + 1); setNotice('Carte supprimée.')
      await load(shop.id)
    } catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }
  async function showNotices() {
    if (!shop) return
    show('notices')
    setInbox([]); setInboxLoading(true)
    try {
      const reply = await request('notices', { shop: shop.id })
      setInbox(reply.notices)
      const read = await request('notices-read', { shop: shop.id, ids: reply.notices.map((item: ShopNotice) => item.id) })
      setDashboard(current => current && current.shop.id === shop.id ? { ...current, unread: read.unread } : current)
    } catch (cause) { setError(message(cause)) } finally { setInboxLoading(false) }
  }
  async function operate(kind: string, amount?: number, reason?: string, replay = false) {
    if (!shop || !selected || inFlight.current) return
    const keyName = pendingPrefix(shop.id) + selected.id
    const saved = localStorage.getItem(keyName)
    const previous = pending.current ?? (saved ? JSON.parse(saved) : null)
    if (previous && !replay && (previous.version !== selected.version || previous.kind !== kind || previous.amount !== amount || previous.reason !== reason)) {
      setError('Terminez la confirmation précédente avec les mêmes paramètres.'); return
    }
    // Montant facultatif saisi en euros : il alimente le chiffre d’affaires et le panier moyen.
    const cents = kind === 'purchase' && shop.track_purchase_amounts && spend.trim() ? Math.round(Number(spend.replace(',', '.')) * 100) : undefined
    if (cents !== undefined && (!Number.isFinite(cents) || cents < 0 || cents > 10000000)) { setError('Montant invalide.'); return }
    const payload = previous ? previous : { shop: shop.id, card: selected.id, version: selected.version, key: crypto.randomUUID(), kind, amount, reason, spend: cents }
    pending.current = payload
    localStorage.setItem(keyName, JSON.stringify(payload))
    if (!navigator.onLine && kind === 'purchase') {
      setUnresolved(true)
      setNotice('Passage en attente. Confirmez-le après la reconnexion.')
      return
    }
    inFlight.current = true; setBusy(true); setError('')
    try {
      const reply = await request('operate', payload)
      setSelected(reply.card); setHistory(reply.history); setNotice((kind === 'purchase' ? 'Passage validé' : kind === 'paper' ? 'Tampons transférés' : movementLabels[kind as keyof typeof movementLabels]) + ' · ' + reply.card.count + ' / ' + reply.card.program.threshold + ' tampons.')
      setCompleted(kind === 'purchase' || kind === 'reward'); setUnresolved(false)
      setRevision(value => value + 1)
      pending.current = null; localStorage.removeItem(keyName)
      // Rafraîchissement léger : compteurs, journal et la carte modifiée, sans recharger tout l’espace.
      void request('pulse', { shop: shop.id }).then(pulse => setDashboard(current => current && { ...current, metrics: pulse.metrics, movement: pulse.movement, members: current.members.map(item => item.id === reply.card.id ? reply.card : item) })).catch(() => {})
    } catch (cause) {
      const text = message(cause)
      if (cause instanceof ApiError && [400, 404, 409, 422].includes(cause.status)) {
        pending.current = null; localStorage.removeItem(keyName); setUnresolved(false)
        if (cause.status === 409) await openCard(selected.id)
      } else setUnresolved(true)
      setError(text)
    } finally { setBusy(false); inFlight.current = false }
  }
  async function createShop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !canCreateShop) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true); setError('')
    try {
      const reply = await request('create', values)
      await load(reply.shop); setModal(undefined); go('programme')
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setModal(undefined)
        await load()
      }
      setError(message(cause))
    } finally { setBusy(false) }
  }
  function pendingCards() {
    if (!shop || !dashboard) return []
    const current = pendingPrefix(shop.id)
    const legacy = ['rudia-op-' + shop.id + '-', 'fidelia-op-' + shop.id + '-']
    return [...new Set([
      ...Object.keys(localStorage).filter(key => key.startsWith(current)).map(key => key.slice(current.length)),
      ...legacy.flatMap(prefix => Object.keys(sessionStorage).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length))),
    ])]
  }
  function pendingPrefix(shopId: string) {
    return 'rudia-pending:' + encodeURIComponent(dashboard?.email ?? '') + ':' + shopId + ':'
  }
  async function logout() {
    if (dashboard) {
      // Conserver aussi les confirmations créées par les anciennes versions, sur tous les établissements.
      for (const item of access) {
        for (const prefix of ['rudia-op-' + item.shop.id + '-', 'fidelia-op-' + item.shop.id + '-']) {
          for (const key of Object.keys(sessionStorage).filter(key => key.startsWith(prefix))) {
            const saved = sessionStorage.getItem(key)
            const target = pendingPrefix(item.shop.id) + key.slice(prefix.length)
            if (saved && !localStorage.getItem(target)) localStorage.setItem(target, saved)
          }
        }
      }
    }
    if (dashboard && Object.keys(localStorage).some(key => key.startsWith('rudia-pending:' + encodeURIComponent(dashboard.email) + ':')) && !window.confirm('Des passages attendent une confirmation sur cet appareil. Quitter la caisse et les reprendre à votre prochaine connexion ?')) return
    try { await request('logout'); for (const key of Object.keys(sessionStorage)) if (/^(rudia-|fidelia-op-)/.test(key)) sessionStorage.removeItem(key); setDashboard(undefined); setModal(undefined); go('caisse'); await load() }
    catch (cause) { setError(message(cause)) }
  }

  const metrics = dashboard?.metrics
  const movements = dashboard?.movement ?? []
  const cards = results?.cards ?? []
  const standalone = state === 'onboarding' || state === 'suspended'
  const bonus = shop ? happyMultiplier(shop.happy_hours ?? [], new Date(), shop.timezone) : 1
  const managedShops = access.filter(item => item.role === 'manager').length
  async function leave() {
    if (!shop || busy || !window.confirm('Quitter « ' + shop.name + ' » ? Vous perdrez l’accès à cet établissement.')) return
    setBusy(true); setError('')
    try { await request('team-leave', { shop: shop.id }); sessionStorage.removeItem('rudia-shop'); setModal(undefined); setDashboard(undefined); go('caisse'); await load() }
    catch (cause) { setError(message(cause)) } finally { setBusy(false) }
  }
  const errorText = error && <div role="alert" className="form-error">{error}</div>
  const nav = (items: readonly (typeof core | typeof extra)[number][]) => items.map(({ id, name, icon: Icon }) => <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)} className={view === id ? 'nav-active' : ''}><Icon size={18} />{name}{view === id && <i />}</button>)
  return <div className={state === 'guest' ? undefined : standalone ? 'staff-entry' : 'app'}>
    {state === 'guest' ? <RudiaLanding launchFree={flags?.launchFree} available={flags?.email !== false} appleWallet={Boolean(flags?.apple)} googleWallet={Boolean(flags?.googleWalletPublic)} onStart={() => show('login')} /> : standalone ? (
      canCreateShop ? <StaffWelcome onStart={() => show('create')} onHelp={() => show('help')} /> :
        <section className="staff-welcome panel stack"><Brand /><h1>Accès à l’établissement suspendu</h1>
          <p className="muted">Contactez le support Rudia pour retrouver l’accès à votre commerce.</p>
          <Link className="btn primary" href="/aide#contact">Contacter le support</Link>
          <button className="text-btn" onClick={() => void logout()}><LogOut size={17} /> Se déconnecter</button>{errorText}
        </section>
    ) : <>
    <aside className="sidebar">
      <Brand />
      <button className="workspace-select" onClick={() => show('shop')}><span className="workspace-icon"><Store size={17} /></span><span><strong>{shop?.name ?? 'Mon établissement'}</strong><small>{role?.role === 'seller' ? 'Vendeur' : shop ? 'Gérant' : 'Espace fidélité'}</small></span><ChevronDown size={15} /></button>
      <nav aria-label="Navigation principale"><div className="nav-caption">ESPACE DE TRAVAIL</div>{nav(core)}{settings.length > 0 && <><div className="nav-caption spaced">GESTION</div>{nav(settings)}</>}</nav>
      <div className="sidebar-footer"><button className="help" onClick={() => show('help')}><CircleHelp size={18} /> Aide</button><div className="profile"><span className="avatar">{dashboard?.email ? dashboard.email.slice(0, 2).toUpperCase() : <Store size={16} />}</span><span><strong>{dashboard?.email ?? 'Mon espace'}</strong><small>{dashboard ? 'Compte connecté' : 'Compte commerçant'}</small></span><button className="icon-btn" aria-label={dashboard ? 'Se déconnecter' : 'Se connecter'} onClick={() => dashboard ? void logout() : show('login')}>{dashboard ? <LogOut size={16} /> : <ChevronRight size={17} />}</button></div></div>
    </aside>
    <div className="main">
      <header className="topbar"><div className="desktop-crumb"><Store size={16} /> Espace commerçant <ChevronRight size={13} /><strong>{[...core, ...extra].find(item => item.id === view)?.name ?? 'Plus'}</strong></div><div className="mobile-brand">{shop ? <button className="text-btn" onClick={() => show('shop')}>{shop.name}</button> : <Brand />}</div><div className="top-actions"><span className="status"><i className={state === 'ready' && online ? 'live' : ''} />{!online ? 'Hors ligne' : state === 'ready' ? 'Caisse en ligne' : state === 'loading' ? 'Connexion…' : 'Espace commerçant'}</span><button className="icon-btn top-help" aria-label="Aide" onClick={() => show('help')}><CircleHelp size={19} /></button>{shop && <button className="icon-btn" aria-label={'Notifications' + (dashboard?.unread ? ' (' + dashboard.unread + ' non lues)' : '')} onClick={() => void showNotices()}><Bell size={19} />{Boolean(dashboard?.unread) && <small>{dashboard?.unread}</small>}</button>}<button className="avatar top-avatar" aria-label="Compte et établissement" onClick={() => show('shop')}>{dashboard?.email ? dashboard.email.slice(0, 2).toUpperCase() : <Store size={16} />}</button></div></header>
      <main className="content">
        {(!online || state === 'unconfigured' || state === 'error') && <div className="connection"><WifiOff size={16} />{!online ? 'Connexion interrompue. Réessayez après la reconnexion.' : state === 'unconfigured' ? 'Configuration de la base de données requise (DATABASE_URL).' : 'Impossible de joindre votre espace.'}{state === 'error' && <button onClick={() => void load(shop?.id)}>Réessayer</button>}</div>}
        {notice && !selected && !modal && <div role="status" className="toast action-toast"><Check size={18} />{notice}<button className="icon-btn" aria-label="Fermer la notification" onClick={() => setNotice('')}><X size={16} /></button></div>}
        {!modal && !selected && errorText}
        {view === 'caisse' && dashboard && pendingCards().length > 0 && <section className="panel manage-panel"><h2>Passages à rapprocher</h2><p>Rouvrez la carte puis vérifiez la confirmation après reconnexion.</p>{pendingCards().map(id => <button key={id} className="btn outline" disabled={!online || busy} onClick={() => void openCard(id)}>Reprendre la carte · {id.slice(-6)}</button>)}</section>}
        {view === 'caisse' && bonus > 1 && <div role="status" className="toast"><Rocket size={18} />Heure bonus en cours : chaque passage compte {bonus} tampons.</div>}
        {view === 'caisse' && <Counter data={dashboard} scan={scan} start={isManager && dashboard ? <Launchpad dashboard={dashboard} go={go} scan={scan} /> : null} find={value => { if (shop) { go('clients'); setQuery(value) } else if (state === 'guest') show('login'); else setError('Connectez votre établissement pour rechercher une carte.') }} clients={() => go('clients')} activity={() => go('activite')} />}
        {view === 'clients' && <><div className="screen-head"><h1>Clients</h1>{shop && <div className="staff-actions"><button className="btn primary small-btn" onClick={() => show('member')}><UserPlus size={16} /> Créer une carte</button><a className="btn outline small-btn" href={'/affiche/' + shop.slug}><QrCode size={16} /> QR d’inscription</a>{isManager && <a className="btn outline small-btn" href={'/api/export?shop=' + shop.id + '&type=clients'}>Exporter les clients</a>}</div>}</div>
          <section className="panel list-panel"><div className="toolbar"><div className="search-box"><Search size={18} /><input aria-label="Rechercher un client" value={query} onChange={event => { setQuery(event.target.value); setPage(0); setResults(undefined) }} placeholder="Nom, e-mail ou code de carte" /></div><div className="chips scroll" role="group" aria-label="Filtrer les clients">{[['all', 'Tous'], ['reward', 'Cadeau disponible'], ['near', 'À un passage'], ['outsideWallet', 'Hors Wallet']].map(([value, name]) => <button key={value} type="button" className={'chip' + (filter === value ? ' active' : '')} aria-pressed={filter === value} onClick={() => { setFilter(value); setPage(0); setResults(undefined) }}>{name}</button>)}</div></div>
          {cards.length ? <div className="clients-table"><div className="clients-head"><span>Client</span><span>Code carte</span><span>Progression</span><span /></div>{cards.map(card => <button className="client-row" key={card.id} onClick={() => void openCard(card.id)}><span className="person"><b className="avatar">{initials(card.first_name, card.last_name)}</b><span><strong>{card.first_name} {card.last_name}</strong><small>{hasEmail(card.email) ? card.email : 'Sans e-mail'}</small></span></span><span className="code">{card.code}</span><span className={card.count === card.program.threshold ? 'pill available' : 'pill'}>{card.count}/{card.program.threshold}</span><ChevronRight size={17} /></button>)}</div> : <Empty icon={UsersRound} title={query || filter !== 'all' ? 'Aucun résultat' : 'Aucun client à afficher'} text={query ? 'Essayez un autre nom ou le code de la carte.' : 'Les cartes apparaîtront après les premières inscriptions.'} />}{results && <div className="staff-pagination"><span>{results.total} client{results.total === 1 ? '' : 's'}</span><button className="btn outline small-btn" disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</button><button className="btn outline small-btn" disabled={(page + 1) * memberPageSize >= results.total} onClick={() => setPage(page + 1)}>Suivant</button></div>}</section></>}
        {view === 'activite' && <ActivityView dashboard={dashboard} manager={isManager} managedShops={managedShops} onInsights={insights => setDashboard(current => current && { ...current, insights })} onClients={next => { go('clients'); setFilter(next) }} onCampaign={isManager || role?.marketing ? () => { go('campagnes'); setCampaignSegment('absent') } : undefined} onOpenShop={id => { go('activite'); void load(id) }} />}
        {view === 'plus' && <><div className="page-heading"><div><h1>Plus<span>.</span></h1><p>Gérez votre espace commerçant.</p></div></div><section className="panel more-list">{nav(settings)}<button onClick={() => show('shop')}><Store size={20} /> Mon établissement <ChevronRight size={18} /></button><button onClick={() => show('help')}><CircleHelp size={20} /> Aide <ChevronRight size={18} /></button></section></>}
        {extra.some(item => item.id === view) && <Manage campaignSegment={campaignSegment} key={view + (shop?.id ?? '')} view={view} dashboard={dashboard} onRefresh={() => void load(shop?.id)} onClosed={() => { sessionStorage.removeItem('rudia-shop'); setDashboard(undefined); go('caisse'); void load() }} onLogin={() => show('login')} />}
      </main>
    </div>
    <nav className="mobile-nav" aria-label="Navigation mobile">{[...core.slice(0, 2), { id: 'scan', name: 'Scanner', icon: ScanLine } as const, ...core.slice(2), { id: 'plus', name: 'Plus', icon: Menu } as const].map(({ id, name, icon: Icon }) => id === 'scan'
      ? <button key={id} className="nav-scan" aria-label="Scanner une carte" onClick={scan}><span><Icon size={24} /></span></button>
      : <button className={view === id || (id === 'plus' && extra.some(item => item.id === view)) ? 'nav-active' : ''} key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}><Icon size={21} /><span>{name}</span></button>)}</nav></>}
    {modal === 'scan' && <Modal title="Scanner une carte" onClose={() => setModal(undefined)}><Scanner key={scanKey} onRead={code => void openCard(code)} /><form className="stack" onSubmit={event => { event.preventDefault(); void openCard(String(new FormData(event.currentTarget).get('code'))) }}><label>Code inscrit sur la carte<input name="code" autoComplete="off" placeholder="Ex. 7H2K9V6M" required /></label>{errorText}{error && <button type="button" className="btn outline" onClick={() => { setScanKey(value => value + 1); setError('') }}>Relancer la caméra</button>}<button className="btn primary" disabled={busy}>Retrouver la carte <ArrowRight size={16} /></button><button className="btn outline" type="button" onClick={() => show('member')}><UserPlus size={16} /> Créer une carte</button></form></Modal>}
    {modal === 'login' && <StaffLogin onClose={() => setModal(undefined)} onSignedIn={async () => { setModal(undefined); await load() }} />}
    {modal === 'member' && <Modal title="Créer une carte en caisse" onClose={() => setModal(undefined)}>{errorText}<MemberForm busy={busy} emailEnabled={Boolean(flags?.email)} onSubmit={event => void saveMember(event)} /></Modal>}
    {modal === 'notices' && <Modal title="Notifications" onClose={() => setModal(undefined)}>{errorText}
      {inboxLoading ? <p role="status">Chargement…</p> : inbox.length ? <ul className="stack staff-notices">{inbox.map(item => <li key={item.id}><strong>{item.title}</strong><p>{item.body}</p><small>{new Date(item.created_at).toLocaleString('fr-FR')}</small>{item.link?.startsWith('/?vue=') && <a className="text-btn" href={item.link}>Ouvrir</a>}</li>)}</ul> : <p>Aucune notification.</p>}
    </Modal>}
    {modal === 'create' && canCreateShop && <Modal title="Créer un établissement" onClose={() => setModal(undefined)}><form className="stack" onSubmit={createShop}><label>Nom de l’établissement<input name="name" required minLength={2} maxLength={60} /></label><ShopCreationFields /><TimezoneSelect />{errorText}<button className="btn primary" disabled={busy}>Créer mon espace <ArrowRight size={17} /></button></form></Modal>}
    {modal === 'shop' && <Modal title={state === 'choose' ? 'Choisir un établissement' : 'Mon établissement'} onClose={() => setModal(undefined)}><div className="stack">
      {shop && <strong>{shop.name}</strong>}
      {isManager && <button className="btn primary" onClick={() => { setModal(undefined); go('profil') }}><Store size={18} /> Modifier mon établissement</button>}
      {access.filter(item => item.shop.id !== shop?.id).map(item => <button className="btn outline" key={item.shop.id} onClick={() => { setModal(undefined); go('caisse'); void load(item.shop.id) }}><Store size={18} /> {item.shop.name} <ChevronRight size={16} /></button>)}
      {canCreateShop && <button className="btn outline" onClick={() => show('create')}><Plus size={18} /> Créer un établissement</button>}
      {shop && <button className="btn outline" disabled={busy} onClick={() => void leave()}><X size={18} /> Quitter « {shop.name} »</button>}
      <Link href="/suppression-compte">Supprimer mon compte Rudia</Link>
      {dashboard || state === 'admin' || state === 'choose' ? <button className="btn outline" onClick={() => void logout()}><LogOut size={18} /> Se déconnecter</button> : <button className="btn primary" onClick={() => show('login')}>Se connecter <ArrowRight size={18} /></button>}
      {errorText}
    </div></Modal>}
    {modal === 'help' && <StaffHelp slug={shop?.slug} support={flags?.support} onClose={() => setModal(undefined)} />}
    {selected && <Modal title={selected.first_name + ' ' + selected.last_name} onClose={() => { if (!busy) { setSelected(undefined); setError('') } }}><div className="card-summary"><div><span>Passages payés</span><strong>{selected.count}<small>/{selected.program.threshold}</small></strong></div><div className="code">{selected.code}</div></div><div className="progress" role="progressbar" aria-label="Progression" aria-valuemax={selected.program.threshold} aria-valuenow={selected.count}><span style={{ width: selected.count / selected.program.threshold * 100 + '%' }} /></div><p className="muted">{selected.count === selected.program.threshold ? 'Cadeau disponible · ' : 'Récompense · '}{selected.program.reward}</p>{errorText}{notice && <p role="status" className="success-text">{notice}</p>}<div className="stack">{selected.count < selected.program.threshold && !completed && <>{shop?.track_purchase_amounts && <label>Montant de l’achat en € (facultatif)<input inputMode="decimal" value={spend} onChange={event => setSpend(event.target.value)} placeholder="Ex. 18,50" maxLength={9} /></label>}{bonus > 1 && <small className="pill available">Heure bonus · ×{bonus}</small>}</>}<button className="btn primary" disabled={busy || (!online && selected.count === selected.program.threshold) || completed || unresolved} onClick={() => void operate(selected.count === selected.program.threshold ? 'reward' : 'purchase')}>{selected.count === selected.program.threshold ? <><Gift size={18} /> Remettre le cadeau</> : <><Stamp size={18} /> {online ? 'Valider le passage' : 'Mettre le passage en attente'}</>}</button>{unresolved && <button className="btn primary" disabled={busy || !online} onClick={() => { const item = pending.current; if (item) void operate(String(item.kind), item.amount as number | undefined, item.reason as string | undefined, true) }}>Réessayer la confirmation</button>}{notice && <button className="btn outline" onClick={() => { setSelected(undefined); scan() }}><ScanLine size={18} /> Retour au scanner</button>}
    {!selected.paper_used && selected.count < selected.program.threshold && !history.some(item => item.kind === 'purchase' || item.kind === 'reward') && (role?.paper || isManager) && <details className="card-action"><summary>Transférer les tampons d’une carte papier</summary><form className="stack detail-form" onSubmit={event => { event.preventDefault(); void operate('paper', Number(new FormData(event.currentTarget).get('amount'))) }}><label>Tampons sur la carte papier<input type="number" name="amount" min={0} max={selected.program.threshold} placeholder="Ex. 3" required /></label><button className="btn outline" disabled={busy || !online || unresolved}>Transférer les tampons</button></form></details>}
    {isManager && history.length > 0 && <details className="card-action"><summary>Annuler la dernière opération</summary><form className="stack detail-form" onSubmit={event => { event.preventDefault(); void operate('reversal', undefined, String(new FormData(event.currentTarget).get('reason'))) }}><label>Motif<input name="reason" minLength={3} maxLength={250} required /></label><button className="btn outline" disabled={busy || !online || unresolved}>Confirmer l’annulation</button></form></details>}</div>{isManager && <details className="card-action" key={selected.id + '-' + selected.version}><summary>Modifier les coordonnées ou supprimer la carte</summary><div className="stack detail-form">
      <MemberForm card={selected} busy={busy || unresolved} emailEnabled={Boolean(flags?.email)} onSubmit={event => void saveMember(event, selected)} />
      <button className="btn outline" disabled={busy || unresolved} onClick={() => void deleteMember(selected)}>Supprimer la carte</button>
    </div></details>}<h3 className="history-title"><History size={16} /> Historique</h3><ActivityRows rows={history} zone={shop?.timezone} details /></Modal>}
  </div>
}

/** Démarrage du commerce : une étape à la fois, avec progression, explication et action directe. */
function Launchpad({ dashboard, go, scan }: { dashboard: Dashboard; go: (view: View) => void; scan: () => void }) {
  const key = 'rudia-launch-' + dashboard.shop.id
  const [state, setState] = useState<'open' | 'folded' | 'hidden'>('hidden')
  const [poster, setPoster] = useState(false)
  const [focus, setFocus] = useState<number>()
  useEffect(() => { try { setState((localStorage.getItem(key) as 'folded' | 'hidden' | null) ?? 'open'); setPoster(localStorage.getItem('rudia-checklist-' + dashboard.shop.id + '-poster') === 'on') } catch { setState('open') } }, [key, dashboard.shop.id])
  const remember = (value: 'open' | 'folded' | 'hidden') => { setState(value); try { localStorage.setItem(key, value) } catch { /* stockage indisponible */ } }
  const { shop, members, movement } = dashboard
  const steps = [
    { icon: Palette, title: 'Personnalisez votre carte', text: 'Ajoutez votre logo et votre couleur : vos clients reconnaissent votre enseigne dans leur Wallet.', done: Boolean(shop.logo), cta: 'Personnaliser', action: () => go('programme') },
    { icon: QrCode, title: 'Ouvrez l’affiche du commerce', text: 'Imprimez l’affichette A5 et posez-la près de la caisse : c’est elle qui déclenche les inscriptions.', done: poster, cta: 'Imprimer l’affiche', action: () => { try { localStorage.setItem('rudia-checklist-' + shop.id + '-poster', 'on') } catch { /* stockage indisponible */ } setPoster(true); window.open('/affiche/' + shop.slug, '_blank') } },
    { icon: UserPlus, title: 'Inscrivez un premier client', text: 'Faites le test vous-même : scannez le QR avec votre téléphone, la carte est prête en 15 secondes.', done: members.length > 0, cta: 'Ouvrir l’inscription', action: () => window.open('/inscription/' + shop.slug, '_blank') },
    { icon: Stamp, title: 'Validez un premier passage', text: 'Scannez la carte du client puis touchez « Valider le passage » : le tampon s’ajoute instantanément.', done: movement.some(item => item.kind === 'purchase'), cta: 'Scanner une carte', action: scan },
    { icon: Rocket, title: 'Activez un accélérateur', text: 'Avis Google, heures bonus ou parrainage : choisissez ce qui fera revenir vos clients plus souvent.', done: Boolean(shop.review_url) || (shop.happy_hours ?? []).length > 0, cta: 'Choisir', action: () => go('croissance') },
  ]
  const done = steps.filter(step => step.done).length
  const current = focus ?? Math.max(0, steps.findIndex(step => !step.done))
  const step = steps[current]
  if (state === 'hidden') return null
  if (done === steps.length) return <section className="panel launch done-all"><PartyPopper size={22} /><div><strong>Votre programme est prêt !</strong><small>Les cinq étapes sont terminées. Bonne fidélisation.</small></div><button type="button" className="text-btn" onClick={() => remember('hidden')}>Fermer</button></section>
  const Icon = step.icon
  return <section className="panel launch">
    <button type="button" className="launch-head" onClick={() => remember(state === 'open' ? 'folded' : 'open')} aria-expanded={state === 'open'}>
      <span><strong>Lancez votre fidélité</strong><small>{done} sur {steps.length} étapes · {state === 'open' ? 'Réduire' : 'Continuer'}</small></span>
      <span className="launch-bar" aria-hidden="true"><i style={{ width: done / steps.length * 100 + '%' }} /></span>
    </button>
    {state === 'open' && <>
      <div className="launch-step"><span className="launch-icon"><Icon size={22} /></span><div><small>Étape {current + 1}{step.done ? ' · terminée' : ''}</small><strong>{step.title}</strong><p>{step.text}</p></div></div>
      {!step.done && <button type="button" className="btn primary" onClick={step.action}>{step.cta} <ArrowRight size={16} /></button>}
      <div className="launch-dots" role="tablist" aria-label="Étapes">{steps.map((item, index) => <button key={item.title} type="button" role="tab" aria-selected={index === current} aria-label={item.title} className={(item.done ? 'done ' : '') + (index === current ? 'current' : '')} onClick={() => setFocus(index)}>{item.done ? <Check size={13} /> : index + 1}</button>)}<button type="button" className="text-btn" onClick={() => remember('hidden')}>Masquer</button></div>
    </>}
  </section>
}
