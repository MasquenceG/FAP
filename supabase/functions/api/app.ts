import { Hono } from 'npm:hono@4.13.27'
import { cors } from 'npm:hono@4.13.27/cors'
import { Api, type Deps, HttpError } from './core.ts'
import { mapAvailability } from './features/availability.ts'
import { mapBirthdays } from './features/birthdays.ts'
import { mapGifts } from './features/gifts.ts'
import { mapPolls } from './features/polls.ts'
import { mapPush } from './features/push.ts'
import { runReminders } from './features/reminders.ts'
import { mapRules } from './features/rules.ts'
import { mapSoiree } from './features/soiree.ts'
import { mapTripLogistics } from './features/trip-logistics.ts'
import { mapTripStages } from './features/trip-stages.ts'
import { mapTrips } from './features/trips.ts'
import { mapWeeks } from './features/weeks.ts'

export function createApp(deps: Deps) {
  // `/api` est aussi le nom de l'Edge Function : Supabase le laisse en tête du chemin.
  const http = new Hono().basePath('/api')

  // L'accès tient à la clé envoyée en en-tête, jamais à un cookie : toute origine peut appeler sans risque.
  // Le navigateur garde la réponse au préliminaire deux heures, ce qui divise par deux les appels facturés.
  http.use(cors({ origin: '*', allowHeaders: ['X-Fap-Key', 'Content-Type'], maxAge: 7200 }))

  http.onError((error, c) => {
    if (error instanceof HttpError) {
      return error.message === '' ? c.body(null, error.status) : c.json({ error: error.message }, error.status)
    }
    console.error(error)
    return c.json({ error: 'Le serveur a trébuché.' }, 500)
  })

  http.get('/health', (c) => c.json({ status: 'ok' }))

  http.post('/cron/reminders', async (c) => {
    const [row] = await deps.sql<{ value: string }[]>`select value from fap.app_settings where key = 'cron.secret'`
    if (!row || c.req.header('X-Fap-Cron') !== row.value) throw new HttpError(401)
    return c.json(await runReminders(deps))
  })

  const api = new Api(http, deps)
  api.get('/me', ({ me }) => Promise.resolve(me))
  api.get('/members', ({ sql }) => sql`select id, name, icon, is_admin from fap.members order by id`)
  // Le front fabrique le lien personnel : lui seul sait à quelle adresse il est servi.
  api.get('/admin/links', ({ sql }) => sql`select name, icon, access_key as key from fap.members order by id`, { admin: true })

  mapAvailability(api)
  mapPolls(api)
  mapSoiree(api)
  mapWeeks(api)
  mapTrips(api)
  mapTripStages(api)
  mapTripLogistics(api)
  mapRules(api)
  mapBirthdays(api)
  mapGifts(api)
  mapPush(api)

  return http
}
