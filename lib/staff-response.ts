import { NextResponse } from 'next/server'

export const ok = (data: object) => NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } })
export const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
