import 'server-only'
import { origin } from './db'

// Modèles d’e-mails : HTML compatible messageries (tableaux, styles en ligne) et version texte équivalente.
export type Mail = { subject: string; html: string; text: string }
export type Brand = { id?: string; name: string; color: string }
const rudia: Brand = { name: 'Rudia', color: '#6335d8' }
const escape = (value: string) => value.replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]!))

function layout(brand: Brand, subject: string, title: string, lines: string[], button?: { label: string; url: string }, footer: string[] = [], highlight = ''): Mail {
  const color = /^#[0-9a-f]{6}$/i.test(brand.color) ? brand.color : rudia.color
  const logo = brand.id ? '<img src="' + origin() + '/api/wallet/image/' + brand.id + '/logo" width="48" height="48" alt="" style="border-radius:12px;display:block;margin:0 auto 12px">' : '<img src="' + origin() + '/icon-192.png" width="48" height="48" alt="" style="border-radius:12px;display:block;margin:0 auto 12px">'
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f6f3fb;font-family:Helvetica,Arial,sans-serif;color:#2a2238">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f3fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:${color};padding:22px;text-align:center;color:#ffffff">${logo}<div style="font-size:18px;font-weight:bold">${escape(brand.name)}</div></td></tr>
<tr><td style="padding:26px 26px 8px"><h1 style="font-size:21px;margin:0 0 14px">${escape(title)}</h1>${highlight ? `<p style="font-size:34px;letter-spacing:9px;font-weight:bold;text-align:center;margin:18px 0;color:${color}">${escape(highlight)}</p>` : ''}
${lines.map(line => `<p style="font-size:15px;line-height:1.55;margin:0 0 12px">${escape(line).replace(/\n/g, '<br>')}</p>`).join('')}
${button ? `<p style="margin:22px 0;text-align:center"><a href="${escape(button.url)}" style="background:${color};color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:12px;display:inline-block">${escape(button.label)}</a></p>
<p style="font-size:12px;color:#7a6d8a;word-break:break-all">Si le bouton ne fonctionne pas : ${escape(button.url)}</p>` : ''}</td></tr>
<tr><td style="padding:14px 26px 24px;font-size:12px;color:#7a6d8a;border-top:1px solid #eee8f5">${footer.map(item => escape(item)).join('<br>')}${footer.length ? '<br>' : ''}Envoyé avec Rudia, la carte de fidélité des commerces de proximité.</td></tr>
</table></td></tr></table></body></html>`
  const text = [title, '', ...(highlight ? [highlight, ''] : []), ...lines, ...(button ? ['', button.label + ' : ' + button.url] : []), ...(footer.length ? ['', ...footer] : [])].join('\n')
  return { subject, html, text }
}
const withdrawFooter = (url: string) => ['Vous recevez ce message car vous avez accepté les offres de ce commerce.', 'Se désinscrire : ' + url]

export const emails = {
  staffLogin: (link: string, code = '') => layout(rudia, (code ? code + ' · ' : '') + 'Votre code de connexion Rudia', 'Votre code de connexion', [...(code ? ['Saisissez ce code dans l’application Rudia.'] : []), 'Il est valable 20 minutes et ne fonctionne qu’une fois. Sur ordinateur, vous pouvez aussi utiliser le bouton ci-dessous.'], { label: 'Se connecter sur ce navigateur', url: link }, ['Vous n’êtes pas à l’origine de cette demande ? Ignorez simplement ce message.'], code),
  invite: (shop: Brand, role: 'manager' | 'seller') => layout(shop, 'Votre invitation à ' + shop.name, 'Vous êtes invité à rejoindre ' + shop.name,
    [role === 'manager' ? 'Vous êtes invité comme gérant : programme, équipe, campagnes et abonnement.' : 'Vous êtes invité comme vendeur : scan des cartes et validation des passages en caisse.', 'Connectez-vous avec cette adresse e-mail. L’invitation est valable 7 jours.'],
    { label: 'Ouvrir Rudia', url: origin() + '/' }),
  welcome: (shop: Brand, first: string, rule: string, cardLink: string, bonus: number) => layout(shop, 'Votre carte ' + shop.name + ' est prête', 'Bienvenue ' + first + ' !',
    [rule, ...(bonus > 0 ? [bonus + ' tampon' + (bonus > 1 ? 's vous ont été offerts' : ' vous a été offert') + ' pour votre inscription.'] : []), 'Ouvrez votre carte pour confirmer votre adresse e-mail et l’ajouter à Apple Wallet ou Google Wallet. Vous pourrez ensuite la présenter au comptoir.'],
    { label: 'Ouvrir ma carte', url: cardLink }, ['Le lien est valable 20 minutes. Il est ensuite possible d’en redemander un depuis la page du commerce.', 'Vous n’êtes pas à l’origine de cette inscription ? Ignorez ce message : sans confirmation ni utilisation, la carte est supprimée automatiquement sous 30 jours.']),
  recovery: (shop: Brand, cardLink: string) => layout(shop, 'Votre carte · ' + shop.name, 'Retrouver votre carte', ['Ouvrez ce lien dans les 20 minutes pour accéder à votre carte de fidélité.'], { label: 'Ouvrir ma carte', url: cardLink }, ['Vous n’êtes pas à l’origine de cette demande ? Ignorez simplement ce message.']),
  emailChange: (shop: Brand, link: string) => layout(shop, 'Confirmez votre nouvelle adresse · ' + shop.name, 'Confirmez votre nouvelle adresse', ['Ouvrez ce lien dans les 20 minutes pour associer cette adresse à votre carte de fidélité.'], { label: 'Confirmer cette adresse', url: link }, ['Vous n’êtes pas à l’origine de cette demande ? Ignorez simplement ce message : votre carte ne change pas.']),
  campaign: (shop: Brand, subject: string, body: string, withdraw: string) => layout(shop, subject, subject, [body], undefined, withdrawFooter(withdraw)),
  manager: (shop: Brand, subject: string, title: string, lines: string[], button?: { label: string; url: string }) => layout(shop, subject, title, lines, button ?? { label: 'Ouvrir mon espace', url: origin() + '/' }, ['Notification de service pour les gérants de ' + shop.name + '.']),
}
