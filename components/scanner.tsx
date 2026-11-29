'use client'
import { useEffect, useRef, useState } from 'react'
import { CameraOff, ScanLine } from 'lucide-react'

export function Scanner({ onRead }: { onRead: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const callback = useRef(onRead)
  const [status, setStatus] = useState('Ouverture de la caméra…')
  const [failed, setFailed] = useState(false)
  useEffect(() => { callback.current = onRead }, [onRead])
  useEffect(() => {
    let active = true
    let stop: (() => void) | undefined
    let stream: MediaStream | undefined
    const element = video.current
    async function start() {
      try {
        if (!element || !navigator.mediaDevices?.getUserMedia) throw new Error()
        const { BrowserQRCodeReader } = await import('@zxing/browser')
        if (!active) return
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        if (!active) { stream.getTracks().forEach(track => track.stop()); return }
        const controls = await new BrowserQRCodeReader().decodeFromStream(stream, element, (result, _error, controller) => {
          if (!active || !result) return
          controller.stop()
          setStatus('Code détecté. Recherche de la carte…')
          callback.current(result.getText())
        })
        stop = () => controls.stop()
        if (!active) stop()
        else setStatus('Placez le QR de la carte dans le cadre.')
      } catch {
        if (active) { setStatus('Caméra indisponible. Saisissez le code inscrit sur la carte.'); setFailed(true) }
      }
    }
    void start()
    return () => { active = false; stop?.(); stream?.getTracks().forEach(track => track.stop()) }
  }, [])
  return <div className="scanner-feed"><video ref={video} muted playsInline hidden={failed} /><div className="scanner-guide">{failed ? <CameraOff size={30} /> : <ScanLine size={72} />}</div><p role="status">{status}</p></div>
}
