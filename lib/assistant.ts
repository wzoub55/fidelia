import 'server-only'
import Anthropic from '@anthropic-ai/sdk'

// Assistant marketing du commerçant. Seules des données agrégées et anonymes quittent le serveur :
// aucun nom, e-mail ou téléphone de client n’est transmis.
const model = 'claude-opus-5-5'
export const assistantEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY)

const system = `Tu es l’assistant marketing de Fidélia, une application de carte de fidélité pour commerces de proximité en France.
Tu écris en français, avec un ton chaleureux, simple et local, sans jargon ni promesse exagérée.
Les messages respectent la prospection commerciale CNIL : ils identifient le commerce et ne créent pas de fausse urgence.
Réponds uniquement avec le texte demandé, sans préambule ni guillemets.`

async function ask(prompt: string, maxTokens = 2000) {
  if (!assistantEnabled()) throw new Error('Assistant IA : ANTHROPIC_API_KEY doit être configurée.')
  const client = new Anthropic()
  try {
    const response = await client.beta.messages.create({
      model, max_tokens: maxTokens, system,
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      messages: [{ role: 'user', content: prompt }],
    })
    if (response.stop_reason === 'refusal') throw new Error('Assistant IA : demande refusée. Reformulez votre objectif.')
    const text = response.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('').trim()
    if (!text) throw new Error('Assistant IA : réponse vide. Réessayez.')
    return text
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) throw new Error('Assistant IA : trop de demandes. Réessayez dans une minute.')
    if (error instanceof Anthropic.AuthenticationError) throw new Error('Assistant IA : clé API invalide.')
    if (error instanceof Anthropic.APIError) throw new Error('Assistant IA : service indisponible (' + error.status + ').')
    throw error
  }
}

export type ShopContext = { name: string; category: string | null; reward: string; threshold: number; booking: string | null }
export async function draftCampaign(shop: ShopContext, goal: string, channel: 'email' | 'sms' | 'wallet', audience: string) {
  const limit = channel === 'sms' ? 'moins de 150 caractères' : channel === 'wallet' ? 'moins de 200 caractères, lisible sur un écran verrouillé' : '3 à 5 phrases courtes'
  return ask(`Commerce : ${shop.name}${shop.category ? ' (' + shop.category + ')' : ''}.
Programme : après ${shop.threshold} achats, ${shop.reward}.${shop.booking ? ' Lien de réservation disponible.' : ''}
Audience : ${audience}. Canal : ${channel}.
Objectif du commerçant : ${goal}
Rédige le message (${limit}). N’ajoute ni lien ni mention de désinscription : Fidélia les ajoute automatiquement.`, 1000)
}
export async function monthlyReport(shop: ShopContext, stats: Record<string, unknown>) {
  return ask(`Voici les indicateurs anonymisés du commerce ${shop.name}${shop.category ? ' (' + shop.category + ')' : ''}, programme « ${shop.threshold} achats → ${shop.reward} ».
${JSON.stringify(stats)}
Les montants sont en centimes d’euro. Écris un bilan pour le gérant : 1) ce qui va bien, 2) le point à surveiller, 3) trois actions concrètes à faire cette semaine dans Fidélia (relance Wallet, heures bonus, parrainage, partenaires, avis Google…). 150 mots maximum, en puces.`)
}
