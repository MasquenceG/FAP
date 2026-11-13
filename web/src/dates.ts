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

/** « Ven soir » : sans le point de l'abréviation, pour tenir sur une ligne à côté des 5 icônes. */
export const shortSlotLabel = (slot: SlotRef) =>
  `${capitalize(shortDay.format(parseDate(slot.date)).replace('.', ''))} ${partLabel(slot.part)}`

/** « Week-end du 20 novembre » */
export const weekendLabel = (friday: string) => `Week-end du ${dayMonth.format(parseDate(friday))}`

export const slotKey = (slot: SlotRef) => `${slot.date}/${slot.part}`
