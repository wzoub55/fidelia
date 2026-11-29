(() => {
  try { sessionStorage.getItem('fidelia-shop') }
  catch {
    const state = new Map()
    Object.defineProperty(window, 'sessionStorage', { value: {
      getItem: key => state.get(key) ?? null,
      setItem: (key, value) => state.set(key, String(value)),
      removeItem: key => state.delete(key),
    }})
  }
  const card = new URLSearchParams(location.search).get('etat-carte') ?? 'carte'
  const validCard = ['carte','cadeau','nouveau-cycle'].includes(card) ? card : 'carte'
  const go = file => { window.location.href = file }
  let timer
  function notify(text) {
    let notice = document.querySelector('.preview-note')
    if (!notice) {
      notice = document.createElement('div')
      notice.className = 'preview-note'
      notice.role = 'status'
      document.body.append(notice)
    }
    notice.textContent = text
    clearTimeout(timer)
    timer = setTimeout(() => notice.remove(), 4500)
  }
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('.poster button')) { window.print(); return }
    const anchor = target?.closest('a[href]')
    const raw = anchor?.getAttribute('href')
    if (!raw || raw.startsWith('#') || (!raw.startsWith('/') && !raw.startsWith('https://'))) return
    const url = new URL(raw, 'https://fidelia-preview.invalid')
    const path = url.pathname
    const here = location.pathname.split('/').at(-1)?.replace('.html','')
    const state = ['carte','cadeau','nouveau-cycle'].includes(here) ? here : validCard
    let next
    if (path === '/') next = 'index.html'
    else if (path.startsWith('/inscription/')) next = url.searchParams.get('mode') ? 'recuperation.html' : 'inscription.html'
    else if (path.startsWith('/affiche/')) next = 'affiche.html'
    else if (path.startsWith('/confidentialite/')) next = 'confidentialite.html'
    else if (path.startsWith('/carte/') && path.endsWith('/preferences')) next = 'preferences.html?etat-carte=' + state
    else if (path.startsWith('/carte/') && path.endsWith('/donnees')) next = 'donnees.html?etat-carte=' + state
    else if (path.startsWith('/carte/')) next = state + '.html'
    else if (path.startsWith('/retrait/')) next = 'retrait.html'
    event.preventDefault()
    if (next) go(next)
    else if (path.startsWith('/api/wallet/')) notify('Aperçu de la carte. L’ajout nécessite un pass émis par le prestataire Wallet.')
    else if (path.startsWith('/api/membre/donnees')) notify('Les données affichées ici sont fictives.')
    else notify('Ce lien externe reste désactivé dans l’aperçu hors ligne.')
  })
  document.addEventListener('submit', event => {
    if (!(event.target instanceof HTMLFormElement)) return
    const route = event.target.getAttribute('action')
    if (!route?.startsWith('/')) return
    event.preventDefault()
    const action = new FormData(event.target).get('action')
    if (route === '/api/membre/demande') go('email-client.html')
    else if (route === '/api/membre/verifier') go('carte.html')
    else if (route.startsWith('/api/membre/retrait/')) go('retrait-confirme.html')
    else if (route === '/auth/confirm') go('index.html')
    else if (route === '/api/membre/donnees' && action === 'delete') go('suppression.html')
    else notify('Cette action reste désactivée dans l’aperçu.')
  })
})()
