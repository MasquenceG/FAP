// Les anniversaires : un mois et un jour, sans l'année.
import { type Api, daysBetween, invalid, optInt } from '../core.ts'

const pad = (value: number) => String(value).padStart(2, '0')
const isLeap = (year: number) => new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1

/** Un jour et un mois existent-ils ? Le 29 février compte. */
export const isBirthday = (month: number, day: number) =>
  month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(2024, month, 0)).getUTCDate()

/** Le jour où on le fête une année donnée : un 29 février se fête le 28 hors année bissextile. */
export const birthdayIn = (month: number, day: number, year: number) =>
  `${year}-${pad(month)}-${pad(month === 2 && day === 29 && !isLeap(year) ? 28 : day)}`

/** Le prochain anniversaire, aujourd'hui compris. */
export function nextBirthday(month: number, day: number, today: string) {
  const year = Number(today.slice(0, 4))
  const date = birthdayIn(month, day, year)
  return date < today ? birthdayIn(month, day, year + 1) : date
}

export function mapBirthdays(api: Api) {
  api.put('/me/birthday', async ({ sql, me, body }) => {
    const [month, day] = [optInt(body.month), optInt(body.day)]
    if ((month === null) !== (day === null)) throw invalid('Il faut le mois et le jour, ou aucun des deux.')
    if (month !== null && day !== null && !isBirthday(month, day)) throw invalid("Cette date n'existe pas.")
    await sql`update fap.members set birth_month = ${month}, birth_day = ${day} where id = ${me.id}`
  })

  /** Ceux qui ont renseigné leur date, du plus proche au plus lointain. */
  api.get('/birthdays', async ({ sql, today }) => {
    const members = await sql<{ memberId: number; month: number; day: number }[]>`
      select id as member_id, birth_month as month, birth_day as day from fap.members where birth_month is not null order by id`
    return members
      .map((m) => ({ ...m, daysUntil: daysBetween(today, nextBirthday(m.month, m.day, today)) }))
      .sort((a, b) => a.daysUntil - b.daysUntil)
  })
}
