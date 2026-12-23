// Les voyages : règles, lecture, création, participation et archive.
import {
  type Api, bool, conflict, type Ctx, daysBetween, int, invalid, memberIds, notFound, optInt, optOneOf, type Sql, text,
} from '../core.ts'
import { loadWeeks, MIN_TRIP_MEMBERS, rankWeeks, upcomingWeeks } from './weeks.ts'

/** Les étapes, dans l'ordre. Chacune se clôt par une décision de l'admin. */
export const STAGES = ['dates', 'budget', 'destination', 'lodging', 'transport', 'checklist'] as const
export type Stage = (typeof STAGES)[number]

const SKI_LEVELS = ['beginner', 'intermediate', 'advanced', 'expert'] as const

export interface TripMember {
  memberId: number
  going: boolean
  guestCount: number
  skiLevel: (typeof SKI_LEVELS)[number] | null
  needsRental: boolean
  needsPass: boolean
}

export interface TripOption {
  id: number
  stage: Stage
  label: string
  createdById: number
  weekStart: string | null
  amount: number | null
  url: string | null
  note: string | null
  /** Tous ceux qui approuvent, même s'ils ne partent plus. */
  voterIds: number[]
}

export interface TripCar {
  id: number
  driverId: number
  seats: number
  passengerIds: number[]
}

export interface TripTask {
  id: number
  label: string
  assigneeId: number | null
  dueDate: string | null
  done: boolean
}

export interface Trip {
  id: number
  title: string
  kind: 'summer' | 'ski'
  status: 'planning' | 'ready' | 'done' | 'cancelled'
  stage: Stage
  createdAt: Date
  stageOpenedAt: Date
  weekStart: string | null
  budgetPerPerson: number | null
  destination: string | null
  chosenLodgingId: number | null
  finalCost: number | null
  albumUrl: string | null
  members: TripMember[]
  options: TripOption[]
  cars: TripCar[]
  tasks: TripTask[]
}

export const MAX_TRIP_GUESTS = 9
export const MAX_AMOUNT = 1_000_000
const SUGGESTED_WEEKS = 26

// --- Règles ---

/** Les étapes qui passent par des options et un vote d'approbation. */
export const hasOptions = (stage: Stage) => stage !== 'transport' && stage !== 'checklist'

export const goingIds = (trip: Pick<Trip, 'members'>) => trip.members.filter((m) => m.going).map((m) => m.memberId)

/** Ceux qui partent, invités compris : les invités d'un membre qui se retire ne comptent plus. */
export const peopleCount = (members: TripMember[]) =>
  members.filter((m) => m.going).reduce((sum, m) => sum + 1 + m.guestCount, 0)

/** Prix total divisé par ceux qui partent, arrondi à l'euro supérieur pour que le compte y soit. */
export const pricePerPerson = (total: number | null, people: number) =>
  total !== null && people > 0 ? Math.ceil(total / people) : null

/** Les votes qui comptent sont ceux des membres qui partent. */
export const approvedBy = (option: Pick<TripOption, 'voterIds'>, going: number[]) =>
  option.voterIds.filter((id) => going.includes(id))

/** L'option la plus approuvée ; à égalité, la plus ancienne. */
export const mostApproved = (options: TripOption[], going: number[]): TripOption | undefined =>
  options.toSorted((a, b) => approvedBy(b, going).length - approvedBy(a, going).length || a.id - b.id)[0]

/** Places prises dans une voiture : les invités du conducteur, puis chaque passager avec les siens. */
export function seatsTaken(car: TripCar, members: TripMember[]) {
  const guests = (id: number) => members.find((m) => m.memberId === id)?.guestCount ?? 0
  return car.passengerIds.reduce((sum, id) => sum + 1 + guests(id), guests(car.driverId))
}

export function isHttpsUrl(url: string) {
  return url.length <= 300 && URL.canParse(url) && new URL(url).protocol === 'https:'
}

// --- Lecture ---

/** Sans identifiants : tous les voyages non annulés. */
export async function loadTrips(sql: Sql, ids?: number[]): Promise<Trip[]> {
  return await sql<Trip[]>`
    select t.*,
      (select coalesce(json_agg(json_build_object(
          'memberId', m.member_id, 'going', m.going, 'guestCount', m.guest_count, 'skiLevel', m.ski_level,
          'needsRental', m.needs_rental, 'needsPass', m.needs_pass) order by m.member_id), '[]')
        from fap.trip_members m where m.trip_id = t.id) as members,
      (select coalesce(json_agg(json_build_object(
          'id', o.id, 'stage', o.stage, 'label', o.label, 'createdById', o.created_by_id, 'weekStart', o.week_start,
          'amount', o.amount, 'url', o.url, 'note', o.note,
          'voterIds', (select coalesce(json_agg(v.member_id order by v.member_id), '[]')
            from fap.trip_votes v where v.option_id = o.id)) order by o.id), '[]')
        from fap.trip_options o where o.trip_id = t.id) as options,
      (select coalesce(json_agg(json_build_object(
          'id', c.id, 'driverId', c.driver_id, 'seats', c.seats,
          'passengerIds', (select coalesce(json_agg(s.member_id order by s.member_id), '[]')
            from fap.trip_seats s where s.car_id = c.id)) order by c.id), '[]')
        from fap.trip_cars c where c.trip_id = t.id) as cars,
      (select coalesce(json_agg(json_build_object(
          'id', k.id, 'label', k.label, 'assigneeId', k.assignee_id, 'dueDate', k.due_date, 'done', k.done) order by k.id), '[]')
        from fap.trip_tasks k where k.trip_id = t.id) as tasks
    from fap.trips t
    where t.status <> 'cancelled' and ${ids === undefined} or t.id = any(${ids ?? []}::int[])
    order by t.id`
}

export async function findTrip(sql: Sql, id: number): Promise<Trip> {
  const [trip] = await loadTrips(sql, [id])
  if (!trip) throw notFound()
  return trip
}

async function toDtos({ sql, today }: Ctx, trips: Trip[]) {
  // Les semaines suggérées ne servent qu'à l'étape des dates : inutile de les calculer ailleurs.
  const picksDates = (t: Trip) => t.status === 'planning' && t.stage === 'dates'
  const weeks = upcomingWeeks(today, SUGGESTED_WEEKS)
  const declared = trips.some(picksDates) ? await loadWeeks(sql, weeks) : []

  return trips.map((trip) => {
    const going = goingIds(trip)
    const people = peopleCount(trip.members)
    const inCar = new Set(trip.cars.flatMap((c) => [c.driverId, ...c.passengerIds]))
    return {
      id: trip.id,
      title: trip.title,
      kind: trip.kind,
      status: trip.status,
      stage: trip.stage,
      createdAtUtc: trip.createdAt,
      weekStart: trip.weekStart,
      budgetPerPerson: trip.budgetPerPerson,
      destination: trip.destination,
      chosenLodgingId: trip.chosenLodgingId,
      finalCost: trip.finalCost,
      albumUrl: trip.albumUrl,
      daysLeft: trip.weekStart === null ? null : daysBetween(today, trip.weekStart),
      belowMinimum: going.length < MIN_TRIP_MEMBERS,
      peopleCount: people,
      members: trip.members,
      options: trip.options.map(({ voterIds, ...option }) => ({
        ...option,
        approvedBy: approvedBy({ voterIds }, going),
        pricePerPerson: option.stage === 'lodging' ? pricePerPerson(option.amount, people) : null,
      })),
      suggestedWeeks: picksDates(trip) ? rankWeeks(going, declared, weeks) : [],
      cars: trip.cars.map((car) => {
        const taken = seatsTaken(car, trip.members)
        return { ...car, seatsTaken: taken, seatsLeft: car.seats - taken }
      }),
      withoutCarIds: going.filter((id) => !inCar.has(id)),
      tasks: trip.tasks,
    }
  })
}

/** Le voyage tel qu'il est maintenant en base. */
export const tripDto = async (ctx: Ctx, id: number) => (await toDtos(ctx, [await findTrip(ctx.sql, id)]))[0]

// --- Garde-fous communs ---

export const tripClosed = () => conflict('Ce voyage est clos.')

/** Un voyage qu'on peut encore faire évoluer : ni archivé, ni annulé. */
export function checkActive(trip: Trip) {
  if (trip.status !== 'planning' && trip.status !== 'ready') throw tripClosed()
}

/** Ma participation, si je pars. */
export function checkGoing(trip: Trip, memberId: number): TripMember {
  const mine = trip.members.find((m) => m.memberId === memberId)
  if (!mine?.going) throw conflict('Tu ne pars pas à ce voyage.')
  return mine
}

export function mapTrips(api: Api) {
  /** Les voyages en cours, puis les archives. Les voyages annulés ne s'affichent plus. */
  api.get('/trips', async (ctx) => {
    const trips = await loadTrips(ctx.sql)
    const current = trips.filter((t) => t.status !== 'done').sort((a, b) => b.id - a.id)
    const archived = trips.filter((t) => t.status === 'done')
      .sort((a, b) => (b.weekStart ?? '').localeCompare(a.weekStart ?? '') || b.id - a.id)
    return toDtos(ctx, [...current, ...archived])
  })

  api.get('/trips/:id', (ctx) => tripDto(ctx, ctx.id()))

  api.post('/trips', async (ctx) => {
    const { sql, me, now, body } = ctx
    const title = text(body.title)
    const kind = optOneOf(body.kind, ['summer', 'ski'] as const)
    if (title.length < 1 || title.length > 60 || kind === null) {
      throw invalid('Il faut un titre de 60 caractères au plus, et été ou ski.')
    }

    const [{ id }] = await sql<{ id: number }[]>`
      insert into fap.trips (title, kind, created_at, stage_opened_at) values (${title}, ${kind}, ${now}, ${now}) returning id`
    await sql`insert into fap.trip_members (trip_id, member_id) select ${id}::int, id from fap.members`

    ctx.notify((await memberIds(sql)).filter((m) => m !== me.id), {
      title: `Nouveau voyage : ${title}`,
      body: `${me.name} lance l'organisation. Première étape : les dates.`,
      url: `/voyages/${id}`,
    })
    return tripDto(ctx, id)
  }, { admin: true, status: 201 })

  api.put('/trips/:id/me', async (ctx) => {
    const { sql, me, body } = ctx
    const trip = await findTrip(sql, ctx.id())
    checkActive(trip)

    const going = bool(body.going)
    const guestCount = int(body.guestCount)
    if (guestCount < 0 || guestCount > MAX_TRIP_GUESTS) throw invalid(`Entre 0 et ${MAX_TRIP_GUESTS} invités.`)

    // Le niveau, la location et le forfait n'ont de sens qu'au ski.
    const ski = trip.kind === 'ski'
    const level = optOneOf(body.skiLevel, SKI_LEVELS)
    const [needsRental, needsPass] = [bool(body.needsRental), bool(body.needsPass)]
    await sql`
      update fap.trip_members set going = ${going}, guest_count = ${guestCount}, ski_level = ${ski ? level : null},
        needs_rental = ${ski && needsRental}, needs_pass = ${ski && needsPass}
      where trip_id = ${trip.id} and member_id = ${me.id}`

    // Qui ne part pas ne prend plus de place en voiture, et ne conduit plus.
    if (!going) {
      await sql`delete from fap.trip_cars where trip_id = ${trip.id} and driver_id = ${me.id}`
      await leaveCars(sql, trip.id, me.id)
    }
    return tripDto(ctx, trip.id)
  })

  api.post('/trips/:id/cancel', async (ctx) => {
    const trip = await findTrip(ctx.sql, ctx.id())
    checkActive(trip)
    await ctx.sql`update fap.trips set status = 'cancelled' where id = ${trip.id}`
    return tripDto(ctx, trip.id)
  }, { admin: true })

  /** Le voyage est fait : on garde le coût final et le lien de l'album. */
  api.post('/trips/:id/archive', async (ctx) => {
    const trip = await findTrip(ctx.sql, ctx.id())
    if (trip.status !== 'ready') throw conflict("On n'archive qu'un voyage prêt.")

    const cost = optInt(ctx.body.finalCost)
    const album = text(ctx.body.albumUrl) || null
    if ((cost !== null && (cost < 0 || cost > MAX_AMOUNT)) || (album !== null && !isHttpsUrl(album))) {
      throw invalid("Un coût en euros, et un lien d'album en https de 300 caractères au plus.")
    }
    await ctx.sql`update fap.trips set status = 'done', final_cost = ${cost}, album_url = ${album} where id = ${trip.id}`
    return tripDto(ctx, trip.id)
  }, { admin: true })
}

/** Descend un membre de toutes les voitures d'un voyage. */
export const leaveCars = (sql: Sql, tripId: number, memberId: number) =>
  sql`
    delete from fap.trip_seats where member_id = ${memberId}
      and car_id in (select id from fap.trip_cars where trip_id = ${tripId})`
