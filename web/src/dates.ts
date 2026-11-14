import type { DayPart, SlotRef } from './api'

/** Les dates de l'API sont des jours sans heure (`2026-11-20`) : on les lit en heure locale. */
export function parseDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function toIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const longDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const shortDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' })

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export const partLabel = (part: DayPart) => (part === 'day' ? 'journée' : 'soir')

/** « Vendredi 20 novembre · soir » */
export const slotLabel = (slot: SlotRef) => `${capitalize(longDay.format(parseDate(slot.date)))} · ${partLabel(slot.part)}`

const weekdayOnly = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' })

/** « Vendredi soir », « Samedi journée » : le nom d'un créneau dans une carte qui porte déjà la date. */
export const slotName = (slot: SlotRef) =>
  `${capitalize(weekdayOnly.format(parseDate(slot.date)))} ${partLabel(slot.part)}`

/** « 20 – 21 novembre », ou « 30 novembre – 1 décembre » à cheval sur deux mois. */
export function weekendLabel(friday: string): string {
  const start = parseDate(friday)
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
  return start.getMonth() === end.getMonth()
    ? `${start.getDate()} – ${dayMonth.format(end)}`
    : `${dayMonth.format(start)} – ${dayMonth.format(end)}`
}

const monthShort = new Intl.DateTimeFormat('fr-FR', { month: 'short' })

/** Les trois lignes du talon d'un ticket : « ven. », « 20 », « nov. ». */
export function ticketParts(iso: string) {
  const date = parseDate(iso)
  return { weekday: shortDay.format(date), day: date.getDate(), month: monthShort.format(date) }
}

/** Dans combien de temps, dit comme à l'oral : « ce soir », « vendredi », « le 20 novembre ». */
export function whenLabel(slot: SlotRef): string {
  const date = parseDate(slot.date)
  const today = new Date()
  const days = Math.round((date.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000)
  if (days === 0) return slot.part === 'evening' ? 'ce soir' : "aujourd'hui"
  if (days === 1) return 'demain'
  if (days > 1 && days < 7) return weekdayOnly.format(date)
  return `le ${dayMonth.format(date)}`
}

export const slotKey = (slot: SlotRef) => `${slot.date}/${slot.part}`

/** « 10 – 17 juillet », ou « 28 juin – 5 juillet » : une semaine de vacances, du samedi au samedi. */
export function weekLabel(start: string): string {
  const from = parseDate(start)
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7)
  return from.getMonth() === to.getMonth()
    ? `${from.getDate()} – ${dayMonth.format(to)}`
    : `${dayMonth.format(from)} – ${dayMonth.format(to)}`
}

/** « 3 avril » : un jour et un mois sans année, le 29 février compris. */
export const monthDayLabel = (month: number, day: number) => dayMonth.format(new Date(2024, month - 1, day))

/** « 12 juillet » */
export const dayLabel = (iso: string) => dayMonth.format(parseDate(iso))
