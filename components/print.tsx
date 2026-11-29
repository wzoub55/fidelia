'use client'
import { Printer } from 'lucide-react'
export function Print() { return <button className="btn primary no-print" onClick={() => window.print()}><Printer size={17} /> Imprimer ou enregistrer en PDF</button> }
