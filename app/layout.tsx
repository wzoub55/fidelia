import type { Metadata, Viewport } from 'next'
import { connection } from 'next/server'
import './globals.css'

export const metadata: Metadata = {
  title: 'Rudia — Votre espace fidélité',
  description: 'Gérez votre programme de fidélité et servez vos clients au comptoir.',
  manifest: '/manifest.webmanifest',
  icons: [{ rel: 'icon', url: '/mark.svg' }, { rel: 'apple-touch-icon', url: '/apple-touch-icon.png' }],
}
export const viewport: Viewport = { themeColor: '#f9f8fc', width: 'device-width', initialScale: 1 }

export default async function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection()
  return <html lang="fr"><body>{children}</body></html>
}
