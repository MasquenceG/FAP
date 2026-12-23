// Les semaines de vacances, du samedi au samedi.
import { addDays, type Api, date, inTwoYears, invalid, memberIds, objects, optOneOf, type Sql, weekday } from '../core.ts'
import { clampQuery } from './availability.ts'

export type WeekStatus = 'possible' | 'impossible' | 'booked'

export interface WeekAvailability {
  memberId: number
  weekStart: string
  status: WeekStatus
}

/** Un voyage se fait à partir de 4 membres. */
export const MIN_TRIP_MEMBERS = 4

/** Des vacances ne se calent pas à la dernière minute : on saute les 6 premières semaines. */
export const LEAD_WEEKS = 6

const MAX_WEEKS = 52

/** Le premier samedi strictement après aujourd'hui. */
export const nextSaturday = (today: string) => addDays(today, (6 - weekday(today) + 7) % 7 || 7)

/** Les semaines proposées, à partir de `LEAD_WEEKS` semaines d'avance. */
export const upcomingWeeks = (today: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(nextSaturday(today), 7 * (LEAD_WEEKS + i)))

/**
 * Les semaines qui tiennent (possible ou congés posés) pour au moins 4 membres : d'abord celles qui tiennent
 * pour le plus de monde, puis celles avec le plus de congés posés, puis les plus proches. Sans réponse, un
 * membre ne tient pas : on ne sait pas.
 */
export function rankWeeks(ids: number[], declared: WeekAvailability[], weeks: string[]) {
  const statuses = new Map(declared.map((w) => [`${w.memberId} ${w.weekStart}`, w.status]))
  return [...new Set(weeks)]
    .map((weekStart) => {
      const statusOf = (id: number) => statuses.get(`${id} ${weekStart}`)
      const holds = (id: number) => statusOf(id) === 'possible' || statusOf(id) === 'booked'
      return {
        weekStart,
        holdingIds: ids.filter(holds),
        missingIds: ids.filter((id) => !holds(id)),
        bookedCount: ids.filter((id) => statusOf(id) === 'booked').length,
      }
    })
    .filter((week) => week.holdingIds.length >= MIN_TRIP_MEMBERS)
    .sort((a, b) =>
      b.holdingIds.length - a.holdingIds.length || b.bookedCount - a.bookedCount || a.weekStart.localeCompare(b.weekStart)
    )
}

export const loadWeeks = (sql: Sql, weeks: string[]) =>
  sql<WeekAvailability[]>`
    select member_id, week_start, status from fap.week_availabilities where week_start between ${weeks[0]} and ${weeks.at(-1)!}`

export function mapWeeks(api: Api) {
  api.get('/weeks', async ({ sql, today, query }) => {
    const weeks = upcomingWeeks(today, clampQuery(query('count'), 26, MAX_WEEKS))
    const ids = await memberIds(sql)
    const declared = await loadWeeks(sql, weeks)
    return weeks.map((weekStart) => ({
      weekStart,
      statuses: ids.map((memberId) => ({
        memberId,
        status: declared.find((w) => w.memberId === memberId && w.weekStart === weekStart)?.status ?? null,
      })),
    }))
  })

  api.put('/weeks', async ({ sql, me, today, body }) => {
    const items = objects(body.items).map((i) => ({
      weekStart: date(i.weekStart),
      status: optOneOf(i.status, ['possible', 'impossible', 'booked'] as const),
    }))
    if (
      items.length < 1 || items.length > 100 ||
      items.some((i) => weekday(i.weekStart) !== 6 || i.weekStart < today || i.weekStart > inTwoYears(today))
    ) {
      throw invalid('Il faut des samedis à venir, qui ouvrent chacun une semaine.')
    }

    // Si une semaine est envoyée deux fois, la dernière gagne.
    for (const { weekStart, status } of items) {
      if (status === null) {
        await sql`delete from fap.week_availabilities where member_id = ${me.id} and week_start = ${weekStart}`
      } else {
        await sql`
          insert into fap.week_availabilities (member_id, week_start, status) values (${me.id}, ${weekStart}, ${status})
          on conflict (member_id, week_start) do update set status = excluded.status`
      }
    }
  })
}
