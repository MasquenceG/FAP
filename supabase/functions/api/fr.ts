// Libellés français des notifications.
import { addDays, weekday } from './core.ts'

export type DayPart = 'day' | 'evening'

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MONTHS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]

const day = (date: string) => Number(date.slice(8))
const month = (date: string) => MONTHS[Number(date.slice(5, 7)) - 1]

/** « Vendredi 20 novembre · soir » */
export function slotLabel(date: string, part: DayPart): string {
  const name = DAYS[weekday(date)]
  return `${name[0].toUpperCase()}${name.slice(1)} ${day(date)} ${month(date)} · ${part === 'day' ? 'journée' : 'soir'}`
}

/** « 10 – 17 juillet », ou « 28 juin – 5 juillet » à cheval sur deux mois : du samedi au samedi. */
export function weekLabel(start: string): string {
  const end = addDays(start, 7)
  return month(start) === month(end)
    ? `${day(start)} – ${day(end)} ${month(end)}`
    : `${day(start)} ${month(start)} – ${day(end)} ${month(end)}`
}
