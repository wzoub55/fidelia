import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Fidélia — Votre espace fidélité',
  description: 'Gérez votre programme de fidélité et servez vos clients au comptoir.',
  manifest: '/manifest.webmanifest',
  icons: [{ rel: 'icon', url: '/mark.svg' }, { rel: 'apple-touch-icon', url: '/icon-192.png' }],
}
export const viewport: Viewport = { themeColor: '#f9f8fc', width: 'device-width', initialScale: 1 }

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fr"><body>{children}</body></html>
}
