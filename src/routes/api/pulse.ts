import { createFileRoute } from '@tanstack/react-router'

// Backs the tiny header dot. Runs on the server so the public pages never carry
// these details. Returns only true/false; no message data.
const BASE = 'https://thcorbmxxnverahxtvox.supabase.co/rest/v1/rpc/'
const KEY = 'sb_publishable_Dc14G2ScgyzgEZw-5GjAIA_00aXfi41'

async function rpc(name: string) {
  const res = await fetch(BASE + name, {
    method: 'POST',
    headers: { apikey: KEY, 'content-type': 'application/json' },
    body: '{}',
  })
  if (!res.ok) throw new Error(`pulse ${res.status}`)
  return res.status === 204 ? null : res.json()
}

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export const Route = createFileRoute('/api/pulse')({
  server: {
    handlers: {
      GET: async () => {
        try {
          return reply({ on: (await rpc('site_pulse')) === true })
        } catch {
          return reply({}, 503)
        }
      },
      POST: async () => {
        try {
          await rpc('site_pulse_ack')
          return reply({})
        } catch {
          return reply({}, 503)
        }
      },
    },
  },
})
