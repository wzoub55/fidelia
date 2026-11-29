import { Browser } from '@capacitor/browser'
import { CapacitorHttp } from '@capacitor/core'
import { Share } from '@capacitor/share'

const origin = 'https://rudia.yuky.fr'
const storage = 'rudia.public-poster.v1'
const el = id => document.getElementById(id)
function signupLink(input) {
  const url = new URL(input)
  if (url.origin !== origin || url.username || url.password || !/^\/inscription\/[a-z0-9-]{2,80}\/?$/.test(url.pathname)) throw Error('Lien invalide')
  return origin + url.pathname.replace(/\/$/, '')
}
function stored() {
  try {
    const item = JSON.parse(localStorage.getItem(storage))
    if (signupLink(item.url) === item.url && item.png.startsWith('iVBORw0KGgo')) return item
  } catch { /* No valid local poster yet. */ }
  return null
}
function render(edit = false) {
  const poster = window.location.hash === '#affiche'
  const item = stored()
  el('status').textContent = ''
  el('home').hidden = poster
  el('poster').hidden = !poster
  el('saved').hidden = !item || edit
  el('setup').hidden = !!item && !edit
  if (item) {
    el('image').src = 'data:image/png;base64,' + item.png
    el('url').value = item.url
  }
}
async function open(path) {
  try { await Browser.open({ url: origin + path, toolbarColor: '#fbf8ff' }) }
  catch { el('status').textContent = 'Ouverture impossible. Vérifiez que votre téléphone dispose d’un navigateur.' }
}
el('cash').onclick = () => open('/')
el('help').onclick = () => open('/aide')
el('open-poster').onclick = () => { location.hash = 'affiche' }
el('back').onclick = () => { location.hash = '' }
el('replace').onclick = () => render(true)
el('share').onclick = async () => {
  const item = stored()
  if (!item) return
  try { await Share.share({ title: 'Carte de fidélité', url: item.url }) }
  catch { el('status').textContent = 'Le lien n’a pas été partagé.' }
}
el('save').onsubmit = async event => {
  event.preventDefault()
  let url
  try { url = signupLink(el('url').value.trim()) }
  catch { el('status').textContent = 'Collez le lien d’inscription Rudia de votre commerce.'; return }
  el('download').disabled = true
  el('status').textContent = 'Téléchargement de votre affiche…'
  try {
    const slug = url.split('/').pop()
    const result = await CapacitorHttp.get({ url: origin + '/affiche/' + slug + '/image', responseType: 'arraybuffer', connectTimeout: 10000, readTimeout: 20000 })
    if (result.status !== 200 || typeof result.data !== 'string' || !result.data.startsWith('iVBORw0KGgo') || result.data.length > 3500000) throw Error()
    localStorage.setItem(storage, JSON.stringify({ url, png: result.data }))
    render()
    el('status').textContent = 'Affiche enregistrée sur ce téléphone.'
  } catch { el('status').textContent = 'Enregistrement impossible. Vérifiez le lien, la connexion et l’espace disponible.' }
  finally { el('download').disabled = false }
}
window.addEventListener('hashchange', () => render())
render()
