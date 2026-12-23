// L'API démarrée sur une base Postgres neuve, propre à chaque fichier de tests, avec les vraies migrations.
import { createApp } from '../api/app.ts'
import { connect, type PushMessage } from '../api/core.ts'

const SERVER = Deno.env.get('TEST_DATABASE_URL') ?? 'postgres://postgres:postgres@localhost:5432/postgres'
const MIGRATIONS = new URL('../../migrations/', import.meta.url)

export type Name = 'Masquence' | 'Mammouth' | 'Rider' | 'Quent' | 'Kiki'

export interface Reply {
  status: number
  // Les réponses sont comparées telles quelles : inutile de redire leurs types.
  // deno-lint-ignore no-explicit-any
  body: any
}

export async function startApp() {
  const database = `fap_test_${crypto.randomUUID().replaceAll('-', '')}`
  const server = connect(SERVER)
  await server.unsafe(`create database ${database}`)

  const url = new URL(SERVER)
  url.pathname = `/${database}`
  const sql = connect(url.href)
  const files = [...Deno.readDirSync(MIGRATIONS)].map((f) => f.name).sort()
  for (const file of files) await sql.unsafe(await Deno.readTextFile(new URL(file, MIGRATIONS)))

  /** Les notifications que l'API a voulu envoyer. */
  const pushes: { memberId: number; message: PushMessage }[] = []
  /** Adresses d'abonnement que le navigateur est censé avoir révoquées. */
  const gone = new Set<string>()
  /** L'horloge de l'API, qu'un test peut avancer. */
  const time = { now: new Date() }
  const pending: Promise<unknown>[] = []

  const app = createApp({
    sql,
    now: () => time.now,
    sendPush: (subscription, message) => {
      if (gone.has(subscription.endpoint)) return Promise.resolve('gone')
      pushes.push({ memberId: subscription.memberId, message })
      return Promise.resolve('sent')
    },
    background: (work) => void pending.push(work),
  })

  const members = await sql<{ id: number; name: Name; accessKey: string }[]>`select id, name, access_key from fap.members order by id`
  const ids = Object.fromEntries(members.map((m) => [m.name, m.id])) as Record<Name, number>
  const keys = Object.fromEntries(members.map((m) => [m.name, m.accessKey])) as Record<Name, string>

  /** Une requête brute. `path` commence par `/api`. */
  const raw = async (path: string, init?: RequestInit) => {
    const response = await app.request(path, init)
    // Les notifications partent après la réponse : on les attend pour pouvoir les vérifier. La liste est prise
    // avant d'attendre : avec des requêtes simultanées, l'envoi d'une autre ne doit pas être oublié.
    await Promise.all(pending.splice(0))
    return response
  }

  /** Un appel fait par un membre. `path` est relatif à `/api`. */
  const call = async (name: Name, method: string, path: string, body?: unknown): Promise<Reply> => {
    const response = await raw(`/api${path}`, {
      method,
      headers: { 'X-Fap-Key': keys[name], 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const content = await response.text()
    return { status: response.status, body: content === '' ? null : JSON.parse(content) }
  }

  return {
    sql,
    ids,
    keys,
    pushes,
    gone,
    time,
    raw,
    get: (name: Name, path: string) => call(name, 'GET', path),
    post: (name: Name, path: string, body: unknown = {}) => call(name, 'POST', path, body),
    put: (name: Name, path: string, body: unknown = {}) => call(name, 'PUT', path, body),
    del: (name: Name, path: string) => call(name, 'DELETE', path),
    /** Abonne un membre aux notifications, sur un appareil à lui. */
    subscribe: (name: Name, endpoint = `https://push.test/${name}`) =>
      call(name, 'POST', '/push/subscriptions', { endpoint, keys: { p256dh: 'p', auth: 'a' } }),
    /** Le travail du soir, par la vraie route du cron, à l'heure `time.now`. */
    async runReminders(): Promise<{ reminded: number; birthdays: number }> {
      const [{ value }] = await sql<{ value: string }[]>`select value from fap.app_settings where key = 'cron.secret'`
      const response = await raw('/api/cron/reminders', { method: 'POST', headers: { 'X-Fap-Cron': value } })
      if (response.status !== 200) throw new Error(`cron : ${response.status}`)
      return await response.json()
    },
    async stop() {
      await sql.end()
      await server.unsafe(`drop database ${database}`)
      await server.end()
    },
  }
}

export type App = Awaited<ReturnType<typeof startApp>>

/** Un vendredi dans le futur, décalé de `weeks` semaines. */
export function futureFriday(weeks = 0): string {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + 60 + 7 * weeks)
  while (date.getUTCDay() !== 5) date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}
