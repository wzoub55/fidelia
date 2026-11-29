'use client'
import { useEffect, useState } from 'react'

const center = { x: 50, y: 50, zoom: 1 }
export function LogoCrop({ logo, onChange, onBusy, onError }: { logo: string; onChange: (logo: string) => void; onBusy: (busy: boolean) => void; onError: (message: string) => void }) {
  const [file, setFile] = useState<File>()
  const [authorized, setAuthorized] = useState(false)
  const [settings, setSettings] = useState(center)
  useEffect(() => {
    if (!file) return
    let active = true
    onBusy(true)
    void createImageBitmap(file).then(bitmap => {
      try {
        if (!active) return
        const canvas = document.createElement('canvas')
        canvas.width = 192
        canvas.height = 192
        const size = Math.min(bitmap.width, bitmap.height) / settings.zoom
        canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - size) * (settings.x / 100), (bitmap.height - size) * (settings.y / 100), size, size, 0, 0, 192, 192)
        onChange(canvas.toDataURL('image/webp', 0.88))
      } finally { bitmap.close() }
    }).catch(() => {
      if (active) onError('Ce fichier image est illisible.')
    }).finally(() => { if (active) onBusy(false) })
    return () => { active = false }
  }, [file, settings, onChange, onBusy, onError])
  return <>
    <label>Logo du commerce<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
      const next = event.target.files?.[0]
      if (!next) return
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(next.type) || next.size > 5000000) {
        onError('Sélectionnez un PNG, JPEG ou WebP de 5 Mo maximum.')
        return
      }
      setAuthorized(false); onBusy(true); setSettings(center); setFile(next)
    }} /></label>
    {file && <fieldset className="stack">
      <legend>Recadrer le logo</legend>
      <label>Position horizontale<input type="range" value={settings.x} onChange={event => { onBusy(true); setSettings({ ...settings, x: event.target.valueAsNumber }) }} /></label>
      <label>Position verticale<input type="range" value={settings.y} onChange={event => { onBusy(true); setSettings({ ...settings, y: event.target.valueAsNumber }) }} /></label>
      <label>Zoom<input type="range" min={1} max={3} step={0.05} value={settings.zoom} onChange={event => { onBusy(true); setSettings({ ...settings, zoom: event.target.valueAsNumber }) }} /></label>
    </fieldset>}
    {file && <label className="check"><input type="checkbox" name="logoAuthorization" value="logo-v1" required checked={authorized} onChange={event => setAuthorized(event.target.checked)} />Je dispose des droits sur ce logo et j’autorise YUKY à l’afficher pour mon commerce dans Rudia, sur les cartes de fidélité et sur les supports du programme.</label>}
    {(logo || file) && <button type="button" className="btn outline" onClick={() => { setFile(undefined); setAuthorized(false); onBusy(false); onChange('') }}>Retirer le logo</button>}
  </>
}
