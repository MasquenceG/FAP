import type { DayPart } from './api'

/** Une soirée à glisser dans un agenda. */
export interface CalendarEvent {
  /** Identifiant stable : rouvrir le fichier met l'événement à jour au lieu de le doubler. */
  id: number
  title: string
  date: string
  part: DayPart
  location?: string
  description?: string
}

const TIME_ZONE = 'Europe/Paris'

// Le soir : 19h00 à 23h59. La journée : 12h00 à 18h00. Heure de Paris, pas celle du navigateur.
const HOURS: Record<DayPart, { start: string; end: string }> = {
  evening: { start: '190000', end: '235900' },
  day: { start: '120000', end: '180000' },
}

/** Début et fin au format des agendas (`20261120T190000`), sans fuseau : il est dit à côté. */
export function eventTimes(date: string, part: DayPart) {
  const day = date.replaceAll('-', '')
  return { start: `${day}T${HOURS[part].start}`, end: `${day}T${HOURS[part].end}` }
}

/** Échappe un texte pour une valeur ICS (RFC 5545) : `\`, `;`, `,` et les sauts de ligne. */
export function escapeIcs(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n')
}

/** Une ligne ICS ne dépasse pas 75 octets : on la coupe, la suite commence par une espace. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    // La première ligne a 75 octets, les suivantes 74 (l'espace de tête compte).
    if (size + bytes > (parts.length === 0 ? 75 : 74)) {
      parts.push(current)
      current = ''
      size = 0
    }
    current += char
    size += bytes
  }
  parts.push(current)
  return parts.join('\r\n ')
}

const TIME_ZONE_BLOCK = [
  'BEGIN:VTIMEZONE',
  `TZID:${TIME_ZONE}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
]

const utcStamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/** Le contenu d'un fichier .ics pour cette soirée. */
export function buildIcs(event: CalendarEvent, now = new Date()): string {
  const { start, end } = eventTimes(event.date, event.part)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FAP//Soiree//FR',
    'CALSCALE:GREGORIAN',
    ...TIME_ZONE_BLOCK,
    'BEGIN:VEVENT',
    `UID:fap-soiree-${event.id}@fap`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART;TZID=${TIME_ZONE}:${start}`,
    `DTEND;TZID=${TIME_ZONE}:${end}`,
    `SUMMARY:${escapeIcs(event.title)}`,
    ...(event.location ? [`LOCATION:${escapeIcs(event.location)}`] : []),
    ...(event.description ? [`DESCRIPTION:${escapeIcs(event.description)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(foldIcsLine).join('\r\n') + '\r\n'
}

/** Le lien qui pré-remplit un événement dans Google Agenda. */
export function googleCalendarUrl(event: CalendarEvent): string {
  const { start, end } = eventTimes(event.date, event.part)
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${start}/${end}`,
    ctz: TIME_ZONE,
  })
  if (event.location) params.set('location', event.location)
  if (event.description) params.set('details', event.description)
  return `https://calendar.google.com/calendar/render?${params}`
}

/** Fabrique le fichier dans le navigateur et le télécharge. */
export function downloadIcs(event: CalendarEvent) {
  const url = URL.createObjectURL(new Blob([buildIcs(event)], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'soiree.ics'
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
