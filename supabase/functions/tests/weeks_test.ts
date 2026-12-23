import { assert, assertEquals } from 'jsr:@std/assert@1'
import { weekday } from '../api/core.ts'
import { LEAD_WEEKS, nextSaturday, rankWeeks, upcomingWeeks, type WeekAvailability, type WeekStatus } from '../api/features/weeks.ts'
import { futureFriday, startApp } from './harness.ts'
import { addDaysTo, dayFromNow, ok, status } from './helpers.ts'

const MEMBERS = [1, 2, 3, 4, 5]
const W1 = '2027-07-03'
const W2 = '2027-07-10'
const W3 = '2027-07-17'
const W4 = '2027-07-24'

const all = (weekStart: string, status: WeekStatus, ...members: number[]): WeekAvailability[] =>
  members.map((memberId) => ({ memberId, weekStart, status }))

const saturday = (weeks: number) => addDaysTo(futureFriday(weeks), 1)

Deno.test('Les règles des semaines', async (t) => {
  await t.step('les semaines à 5 passent avant celles à 4, qui disent qui manque', () => {
    const ranked = rankWeeks(MEMBERS, [
      ...all(W1, 'possible', 1, 2, 3, 4),
      ...all(W1, 'booked', 5),
      ...all(W2, 'booked', 1, 2, 3, 4),
      ...all(W2, 'impossible', 5),
    ], [W1, W2])
    assertEquals(ranked.map((w) => w.weekStart), [W1, W2])
    assertEquals(ranked[1].missingIds, [5])
    assertEquals(ranked[0].missingIds, [])
  })

  await t.step('dans un même groupe, les congés posés puis les plus proches', () => {
    const ranked = rankWeeks(MEMBERS, [
      ...all(W1, 'possible', 1, 2, 3, 4, 5),
      ...all(W2, 'possible', 1, 2, 3, 4, 5),
      ...all(W3, 'possible', 1, 2, 3, 4),
      ...all(W3, 'booked', 5),
      ...all(W4, 'booked', 1, 2, 3, 4, 5),
    ], [W1, W2, W3, W4])
    assertEquals(ranked.map((w) => w.weekStart), [W4, W3, W1, W2])
    assertEquals(ranked[0].bookedCount, 5)
  })

  await t.step("moins de 4 ou sans réponse, la semaine n'est pas proposée", () => {
    const declared = [...all(W1, 'possible', 1, 2, 3), ...all(W1, 'impossible', 4, 5), ...all(W2, 'possible', 1, 2, 3)]
    assertEquals(rankWeeks(MEMBERS, declared, [W1, W2, W3]), [])
  })

  await t.step('le prochain samedi est strictement après aujourd\'hui, puis 6 semaines d\'avance', () => {
    assertEquals(nextSaturday('2027-07-02'), W1)
    assertEquals(nextSaturday(W1), W2)
    assertEquals(nextSaturday('2027-07-04'), W2)
    assertEquals(upcomingWeeks('2027-07-02', 2), ['2027-08-14', '2027-08-21'])
  })
})

Deno.test('Les semaines de vacances', async (t) => {
  const app = await startApp()
  const quent = app.ids.Quent
  interface Week {
    weekStart: string
    statuses: { memberId: number; status: string | null }[]
  }
  const list = async (query = ''): Promise<Week[]> => await ok(app.get('Kiki', `/weeks${query}`))

  await t.step('la liste donne les prochains samedis avec le statut de chacun', async () => {
    const weeks = await list()
    assertEquals(weeks.length, 26)
    for (const week of weeks) {
      assertEquals(weekday(week.weekStart), 6)
      assertEquals(week.statuses.length, 5)
      assert(week.statuses.every((s) => s.status === null))
    }
    assert(weeks[0].weekStart > dayFromNow(7 * LEAD_WEEKS))
    assertEquals(weeks[1].weekStart, addDaysTo(weeks[0].weekStart, 7))
    assertEquals((await list('?count=200')).length, 52)
  })

  await t.step('je déclare mes semaines et je peux les effacer', async () => {
    const week = saturday(3)
    for (const value of ['booked', 'impossible', null]) {
      await ok(app.put('Quent', '/weeks', { items: [{ weekStart: week, status: value }] }))
      const seen = (await list()).find((w) => w.weekStart === week)!
      assertEquals(seen.statuses.find((s) => s.memberId === quent)!.status, value)
    }
  })

  await t.step("un jour qui n'est pas un samedi ou une date passée est refusé", async () => {
    const past = '2020-01-04'
    assertEquals(weekday(past), 6)
    for (const weekStart of [addDaysTo(saturday(2), 1), past]) {
      await status(app.put('Kiki', '/weeks', { items: [{ weekStart, status: 'possible' }] }), 400)
    }
    await status(app.put('Kiki', '/weeks', { items: [] }), 400)
  })

  await app.stop()
})
