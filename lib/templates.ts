// Modèles de programme par métier. Le gérant peut tout modifier ensuite.
export type Template = { id: string; label: string; category: string; threshold: number; purchase: string; reward: string; color: string }
export const templates: Template[] = [
  { id: 'salon', label: 'Coiffure · 9 coupes', category: 'Beauté', threshold: 9, purchase: 'Coupe de cheveux', reward: 'Une coupe offerte', color: '#663aca' },
  { id: 'barber', label: 'Barbier · 8 tailles', category: 'Beauté', threshold: 8, purchase: 'Coupe ou taille de barbe', reward: 'Une taille de barbe offerte', color: '#1f2937' },
  { id: 'nails', label: 'Onglerie · 6 poses', category: 'Beauté', threshold: 6, purchase: 'Pose ou remplissage', reward: 'Une pose de vernis offerte', color: '#db2777' },
  { id: 'beauty', label: 'Institut · 8 soins', category: 'Beauté', threshold: 8, purchase: 'Soin du visage ou du corps', reward: '-50 % sur le prochain soin', color: '#be185d' },
  { id: 'food', label: 'Restauration · 5 plats', category: 'Restauration', threshold: 5, purchase: 'Plat du jour', reward: 'Un plat du jour offert', color: '#ea580c' },
  { id: 'cafe', label: 'Café · 9 boissons', category: 'Restauration', threshold: 9, purchase: 'Boisson chaude', reward: 'Une boisson offerte', color: '#78350f' },
  { id: 'bakery', label: 'Boulangerie · 10 achats', category: 'Restauration', threshold: 10, purchase: 'Achat de plus de 5 €', reward: 'Une viennoiserie offerte', color: '#b45309' },
  { id: 'snack', label: 'Snack / kebab · 8 menus', category: 'Restauration', threshold: 8, purchase: 'Menu', reward: 'Un menu offert', color: '#dc2626' },
  { id: 'pizza', label: 'Pizzeria · 9 pizzas', category: 'Restauration', threshold: 9, purchase: 'Pizza', reward: 'Une pizza offerte', color: '#16a34a' },
  { id: 'sushi', label: 'Sushi · 7 commandes', category: 'Restauration', threshold: 7, purchase: 'Commande de plus de 20 €', reward: 'Un plateau découverte offert', color: '#0f766e' },
  { id: 'juice', label: 'Bar à jus · 8 boissons', category: 'Restauration', threshold: 8, purchase: 'Jus ou smoothie', reward: 'Un smoothie offert', color: '#65a30d' },
  { id: 'florist', label: 'Fleuriste · 6 bouquets', category: 'Commerce', threshold: 6, purchase: 'Bouquet', reward: 'Un petit bouquet offert', color: '#9333ea' },
  { id: 'pressing', label: 'Pressing · 10 dépôts', category: 'Services', threshold: 10, purchase: 'Dépôt de vêtements', reward: 'Un nettoyage de chemise offert', color: '#0369a1' },
  { id: 'carwash', label: 'Lavage auto · 6 lavages', category: 'Services', threshold: 6, purchase: 'Lavage complet', reward: 'Un lavage extérieur offert', color: '#1d4ed8' },
  { id: 'grocery', label: 'Épicerie · 10 achats', category: 'Commerce', threshold: 10, purchase: 'Achat de plus de 10 €', reward: 'Un bon de 5 € offert', color: '#15803d' },
  { id: 'butcher', label: 'Boucherie · 10 achats', category: 'Commerce', threshold: 10, purchase: 'Achat de plus de 15 €', reward: 'Un bon de 5 € offert', color: '#991b1b' },
  { id: 'fitness', label: 'Salle de sport · 10 séances', category: 'Loisirs', threshold: 10, purchase: 'Séance', reward: 'Une séance offerte', color: '#0e7490' },
  { id: 'books', label: 'Librairie · 8 achats', category: 'Commerce', threshold: 8, purchase: 'Livre acheté', reward: '-5 € sur le prochain livre', color: '#4338ca' },
  { id: 'pets', label: 'Toilettage · 6 séances', category: 'Services', threshold: 6, purchase: 'Toilettage', reward: 'Un toilettage offert', color: '#a16207' },
]
export const templateIds = templates.map(item => item.id) as [string, ...string[]]
export const findTemplate = (id: string) => templates.find(item => item.id === id) ?? templates[0]
