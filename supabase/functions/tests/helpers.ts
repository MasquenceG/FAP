// Outils communs à plusieurs fichiers de tests.
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { parisDate } from '../api/core.ts'
import { type App, futureFriday, type Name, type Reply } from './harness.ts'

export const EVERYONE: Name[] = ['Masquence', 'Mammouth', 'Rider', 'Quent', 'Kiki']

/** Le corps d'une réponse qui doit avoir réussi. */
export async function ok(reply: Promise<Reply>): Promise<Reply['body']> {
  const { status, body } = await reply
  assert(status >= 200 && status < 300, `réponse ${status} : ${JSON.stringify(body)}`)
  return body
}

export async function status(reply: Promise<Reply>, expected: number) {
  const { status, body } = await reply
  assertEquals(status, expected, JSON.stringify(body))
}

export async function subscribeAll(app: App) {
  for (const name of EVERYONE) await ok(app.subscribe(name))
}

/** 18 h UTC (19 h ou 20 h à Paris) du jour situé `days` jours après le vrai aujourd'hui. */
export const evening = (days = 0) => new Date(`${parisDate(new Date(Date.now() + days * 86_400_000))}T18:00:00Z`)

/** Aujourd'hui décalé de `days` jours. */
export const dayFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

export function addDaysTo(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/** Un sondage ouvert sur un seul créneau, un vendredi soir. */
export const openPoll = (app: App, creator: Name, weeks: number, title = 'Soirée') =>
  ok(app.post(creator, '/polls', { title, slots: [{ date: futureFriday(weeks), part: 'evening' }] }))

/** Un sondage calé sur son premier créneau (soir), avec ces présents : une soirée. */
export async function lockedPoll(app: App, creator: Name, weeks: number, present: Name[]) {
  const friday = futureFriday(weeks)
  const poll = await ok(app.post(creator, '/polls', {
    title: 'Soirée',
    slots: [{ date: friday, part: 'evening' }, { date: addDaysTo(friday, 1), part: 'evening' }],
  }))
  for (const name of present) {
    await ok(app.put(name, `/polls/${poll.id}/votes`, { votes: [{ slotId: poll.slots[0].id, answer: 'yes' }] }))
  }
  const locked = await ok(app.post(creator, `/polls/${poll.id}/lock`, { slotId: poll.slots[0].id }))
  assertEquals(locked.status, 'locked')
  return locked
}
