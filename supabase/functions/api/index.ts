// Point d'entrée de l'Edge Function `api`. Sert aussi l'API en local (voir docker-compose.yml).
import { createApp } from './app.ts'
import { connect } from './core.ts'
import { webPushSender } from './features/push.ts'

// Fourni par Supabase aux Edge Functions ; absent en local.
declare const EdgeRuntime: { waitUntil: (work: Promise<unknown>) => void } | undefined

const app = createApp({
  sql: connect(Deno.env.get('SUPABASE_DB_URL')!),
  now: () => new Date(),
  sendPush: webPushSender('https://github.com/MasquenceG/FAP'),
  background: (work) => {
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work)
  },
})

Deno.serve(app.fetch)
