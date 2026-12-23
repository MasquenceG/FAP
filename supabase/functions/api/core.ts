// Le socle de l'API : dépendances, base, dates, erreurs, lecture des entrées et déclaration des routes.
import { type Context, Hono } from 'npm:hono@4.13.27'
import postgres from 'npm:postgres@3.4.11'
import webpush from 'npm:web-push@3.6.7'

export type Sql = postgres.Sql | postgres.TransactionSql

export function connect(url: string) {
  return postgres(url, {
    // Cinq utilisateurs : peu de connexions, vite rendues, la base gratuite en a un nombre limité.
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    // Les requêtes préparées ne passent pas par le pooler de Supabase.
    prepare: false,
    onnotice: () => {},
    transform: postgres.camel,
    // Une date reste un texte `AAAA-MM-JJ`, comme dans le JSON : jamais de fuseau à traverser.
    types: { date: { to: 1082, from: [1082], serialize: (v: string) => v, parse: (v: string) => v } },
  })
}

/** Contenu d'une notification. `url` est le chemin ouvert dans l'appli au clic. */
export interface PushMessage {
  title: string
  body: string
  url: string
}

export interface Subscription {
  id: number
  memberId: number
  endpoint: string
  p256dh: string
  auth: string
}

/** `gone` : l'abonnement n'existe plus côté navigateur, à supprimer. */
export type PushResult = 'sent' | 'gone' | 'failed'

export interface VapidKeys {
  publicKey: string
  privateKey: string
}

/** Tout ce que les tests remplacent. */
export interface Deps {
  sql: postgres.Sql
  now: () => Date
  sendPush: (subscription: Subscription, message: PushMessage, keys: VapidKeys) => Promise<PushResult>
  /** Travail à finir après la réponse. */
  background: (work: Promise<unknown>) => void
}

export interface Member {
  id: number
  name: string
  icon: string
  isAdmin: boolean
}

// --- Erreurs ---

export class HttpError extends Error {
  constructor(readonly status: 400 | 401 | 403 | 404 | 409, message = '') {
    super(message)
  }
}

export const invalid = (message: string) => new HttpError(400, message)
export const conflict = (message: string) => new HttpError(409, message)
export const forbidden = () => new HttpError(403)
export const notFound = () => new HttpError(404)

// --- Dates : des textes `AAAA-MM-JJ`, comparables tels quels ---

const DAY_MS = 86_400_000
const paris = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'medium' })

/** Le groupe vit à l'heure de Paris : le jour, là-bas, d'un instant. */
export const parisDate = (instant: Date) => paris.format(instant).slice(0, 10)
export const parisHour = (instant: Date) => Number(paris.format(instant).slice(11, 13))

const toMs = (date: string) => Date.parse(`${date}T00:00:00Z`)
export const addDays = (date: string, days: number) => new Date(toMs(date) + days * DAY_MS).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY_MS)
/** 0 = dimanche, 6 = samedi. */
export const weekday = (date: string) => new Date(toMs(date)).getUTCDay()
export const inTwoYears = (date: string) => `${Number(date.slice(0, 4)) + 2}${date.slice(4)}`

// --- Lecture des entrées : tout ce qui vient d'un membre est vérifié ici ---

export type Body = Record<string, unknown>

const badRequest = () => invalid('Requête invalide.')
const MAX_INT = 2_147_483_647

export function optInt(value: unknown): number | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || Math.abs(value) > MAX_INT) throw badRequest()
  return value
}

export function int(value: unknown): number {
  return optInt(value) ?? fail()
}

export function bool(value: unknown): boolean {
  return typeof value === 'boolean' ? value : fail()
}

/** Un texte sans espaces autour ; vide s'il est absent. */
export function text(value: unknown): string {
  if (value === undefined || value === null) return ''
  // Postgres refuse le caractère nul.
  if (typeof value !== 'string' || value.includes('\0')) throw badRequest()
  return value.trim()
}

export function optDate(value: unknown): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw badRequest()
  const ms = toMs(value)
  // Le détour par Date écarte les jours qui n'existent pas, comme un 31 février.
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== value || value < '0001') throw badRequest()
  return value
}

export function date(value: unknown): string {
  return optDate(value) ?? fail()
}

export function optOneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  if (value === undefined || value === null) return null
  return allowed.includes(value as T) ? (value as T) : fail()
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T {
  return optOneOf(value, allowed) ?? fail()
}

/** Une liste d'objets ; vide si elle est absente. */
export function objects(value: unknown): Body[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'object' || v === null)) throw badRequest()
  return value
}

function fail(): never {
  throw badRequest()
}

// --- Routes ---

/** Ce que reçoit une route : la base, l'auteur de la requête et l'heure. */
export interface Ctx {
  sql: Sql
  me: Member
  now: Date
  /** Aujourd'hui, à Paris. */
  today: string
  deps: Deps
  body: Body
  /** Un paramètre du chemin, toujours un identifiant. */
  id: (name?: string) => number
  query: (name: string) => string | undefined
  /** Prévient des membres, une fois la transaction validée. */
  notify: (memberIds: number[], message: PushMessage) => void
}

export type Handler = (ctx: Ctx) => Promise<unknown>

export interface Options {
  admin?: boolean
  status?: 200 | 201
}

/** Un seul écrivain à la fois : les règles lisent puis écrivent, deux votes simultanés ne doivent pas se croiser. */
export const lockWrites = (sql: Sql) => sql`select pg_advisory_xact_lock(4632)`

export class Api {
  constructor(readonly http: Hono, private readonly deps: Deps) {}

  get(path: string, handler: Handler, options: Options = {}) {
    this.http.get(path, (c) => this.run(c, handler, options, false))
  }

  post(path: string, handler: Handler, options: Options = {}) {
    this.http.post(path, (c) => this.run(c, handler, options, true))
  }

  put(path: string, handler: Handler, options: Options = {}) {
    this.http.put(path, (c) => this.run(c, handler, options, true))
  }

  delete(path: string, handler: Handler, options: Options = {}) {
    this.http.delete(path, (c) => this.run(c, handler, options, true))
  }

  private async run(c: Context, handler: Handler, options: Options, writes: boolean) {
    const { deps } = this
    const me = await identify(deps.sql, c.req.header('X-Fap-Key'))
    if (options.admin && !me.isAdmin) throw forbidden()

    const outbox: { memberIds: number[]; message: PushMessage }[] = []
    const now = deps.now()
    const ctx: Ctx = {
      sql: deps.sql,
      me,
      now,
      today: parisDate(now),
      deps,
      body: writes ? await readBody(c) : {},
      id: (name = 'id') => {
        const id = Number(c.req.param(name))
        if (!Number.isInteger(id) || id < 1 || id > MAX_INT) throw notFound()
        return id
      },
      query: (name) => c.req.query(name),
      notify: (memberIds, message) => void outbox.push({ memberIds, message }),
    }

    const result = writes
      ? await deps.sql.begin(async (sql) => {
        await lockWrites(sql)
        return handler({ ...ctx, sql })
      })
      : await handler(ctx)

    if (outbox.length > 0) deps.background(sendAll(deps, outbox))
    return result === undefined ? c.body(null, 204) : c.json(result, options.status ?? 200)
  }
}

async function identify(sql: Sql, key: string | undefined): Promise<Member> {
  if (!key) throw new HttpError(401)
  const [member] = await sql<Member[]>`select id, name, icon, is_admin from fap.members where access_key = ${key}`
  if (!member) throw new HttpError(401)
  return member
}

async function readBody(c: Context): Promise<Body> {
  const raw = await c.req.text()
  if (raw === '') return {}
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    throw badRequest()
  }
  if (body === null) return {}
  if (typeof body !== 'object' || Array.isArray(body)) throw badRequest()
  return body as Body
}

// --- Notifications ---

/** Envoie à tous les appareils des membres. Un envoi raté ne fait jamais échouer l'action qui l'a déclenché. */
export async function sendAll(deps: Deps, outbox: { memberIds: number[]; message: PushMessage }[]) {
  try {
    const { sql } = deps
    const keys = await vapidKeys(sql)
    for (const { memberIds, message } of outbox) {
      const subscriptions = await sql<Subscription[]>`
        select id, member_id, endpoint, p256dh, auth from fap.push_subscriptions
        where member_id = any(${memberIds}::int[]) order by id`
      const results = await Promise.all(subscriptions.map((s) => deps.sendPush(s, message, keys)))
      const gone = subscriptions.filter((_, i) => results[i] === 'gone').map((s) => s.id)
      if (gone.length > 0) await sql`delete from fap.push_subscriptions where id = any(${gone}::int[])`
    }
  } catch (error) {
    console.error('Notifications non envoyées', error)
  }
}

/** Les clés VAPID, générées à la première demande et gardées en base : rien à configurer, et elles restent stables. */
export async function vapidKeys(sql: Sql): Promise<VapidKeys> {
  const read = async () => {
    const [row] = await sql<{ value: string }[]>`select value from fap.app_settings where key = 'vapid'`
    return row && (JSON.parse(row.value) as VapidKeys)
  }
  const existing = await read()
  if (existing) return existing

  // Une seule ligne pour la paire : deux premières demandes simultanées gardent la même.
  await sql`
    insert into fap.app_settings (key, value) values ('vapid', ${JSON.stringify(webpush.generateVAPIDKeys())})
    on conflict (key) do nothing`
  return (await read())!
}

// --- Le groupe ---

export async function memberIds(sql: Sql): Promise<number[]> {
  return (await sql<{ id: number }[]>`select id from fap.members order by id`).map((m) => m.id)
}

/** Vérifie qu'un identifiant facultatif désigne un membre. */
export async function checkMember(sql: Sql, id: number | null) {
  if (id !== null && !(await memberIds(sql)).includes(id)) throw invalid("Ce membre n'existe pas.")
}
