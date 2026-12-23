// Les dispos : chacun se déclare créneau par créneau. Un créneau jamais renseigné reste inconnu.
import { addDays, type Api, date, inTwoYears, invalid, memberIds, objects, oneOf, optOneOf, type Sql, weekday } from '../core.ts'
import type { DayPart } from '../fr.ts'

export type Availability = 'unknown' | 'free' | 'busy'
export const PARTS = ['day', 'evening'] as const
const MAX_WEEKS = 26

/** Les dispos déclarées sur une période. */
export async function loadAvailability(sql: Sql, from: string, to: string) {
  const rows = await sql<{ memberId: number; date: string; part: DayPart; isFree: boolean }[]>`
    select member_id, date, part, is_free from fap.availabilities where date between ${from} and ${to}`
  const declared = new Map(rows.map((r) => [`${r.memberId} ${r.date} ${r.part}`, r.isFree]))
  return (memberId: number, date: string, part: DayPart): Availability => {
    const isFree = declared.get(`${memberId} ${date} ${part}`)
    return isFree === undefined ? 'unknown' : isFree ? 'free' : 'busy'
  }
}

/** Le vendredi du week-end en cours s'il n'est pas fini, sinon le prochain. */
export function firstFriday(today: string): string {
  const sinceFriday = (weekday(today) + 2) % 7
  return addDays(today, sinceFriday <= 1 ? -sinceFriday : 7 - sinceFriday)
}

/** Un nombre passé dans l'URL, ramené dans ses bornes. */
export function clampQuery(value: string | undefined, fallback: number, max: number): number {
  if (value === undefined) return fallback
  if (!/^-?\d{1,9}$/.test(value)) throw invalid('Requête invalide.')
  return Math.min(Math.max(Number(value), 1), max)
}

export function mapAvailability(api: Api) {
  /** Les prochains week-ends, avec la dispo de chacun sur les trois créneaux habituels. */
  api.get('/calendar', async ({ sql, today, query }) => {
    const weeks = clampQuery(query('weeks'), 8, MAX_WEEKS)
    const first = firstFriday(today)
    const ids = await memberIds(sql)
    const statusOf = await loadAvailability(sql, today, addDays(first, 7 * weeks))

    const weekends = Array.from({ length: weeks }, (_, week) => {
      const friday = addDays(first, 7 * week)
      const saturday = addDays(friday, 1)
      const slots: { date: string; part: DayPart }[] = [
        { date: friday, part: 'evening' },
        { date: saturday, part: 'day' },
        { date: saturday, part: 'evening' },
      ]
      return {
        friday,
        slots: slots.filter((s) => s.date >= today).map((s) => ({
          ...s,
          statuses: ids.map((memberId) => ({ memberId, status: statusOf(memberId, s.date, s.part) })),
        })),
      }
    })
    return { weekends }
  })

  api.put('/availability', async ({ sql, me, today, body }) => {
    const items = objects(body.items).map((i) => ({
      date: date(i.date),
      part: oneOf(i.part, PARTS),
      status: optOneOf(i.status, ['unknown', 'free', 'busy'] as const),
    }))
    if (items.length < 1 || items.length > 100 || items.some((i) => i.date < today || i.date > inTwoYears(today))) {
      throw invalid('Créneaux invalides ou déjà passés.')
    }

    // Un créneau envoyé deux fois : le dernier gagne.
    for (const { date, part, status } of items) {
      if (status === null || status === 'unknown') {
        await sql`delete from fap.availabilities where member_id = ${me.id} and date = ${date} and part = ${part}`
      } else {
        await sql`
          insert into fap.availabilities (member_id, date, part, is_free) values (${me.id}, ${date}, ${part}, ${status === 'free'})
          on conflict (member_id, date, part) do update set is_free = excluded.is_free`
      }
    }
  })
}
