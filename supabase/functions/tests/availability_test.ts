import { assertEquals } from 'jsr:@std/assert@1'
import { weekday } from '../api/core.ts'
import { startApp } from './harness.ts'
import { addDaysTo, dayFromNow, ok, status } from './helpers.ts'

// deno-lint-ignore no-explicit-any
const statusOf = (calendar: any, date: string, part: string, memberId: number) => {
  // deno-lint-ignore no-explicit-any
  const slot = calendar.weekends.flatMap((w: any) => w.slots).find((s: any) => s.date === date && s.part === part)
  return slot.statuses.find((s: { memberId: number }) => s.memberId === memberId).status
}

Deno.test('Les dispos', async (t) => {
  const app = await startApp()

  await t.step('le calendrier liste les prochains week-ends', async () => {
    const calendar = await ok(app.get('Kiki', '/calendar?weeks=6'))
    assertEquals(calendar.weekends.length, 6)
    for (const weekend of calendar.weekends) assertEquals(weekday(weekend.friday), 5)

    const later = calendar.weekends[1]
    assertEquals(later.slots.map((s: { date: string; part: string }) => [s.date, s.part]), [
      [later.friday, 'evening'],
      [addDaysTo(later.friday, 1), 'day'],
      [addDaysTo(later.friday, 1), 'evening'],
    ])
    for (const slot of later.slots) assertEquals(slot.statuses.length, 5)
  })

  await t.step('chacun déclare ses dispos créneau par créneau', async () => {
    const { Quent: quent, Rider: rider } = app.ids
    let calendar = await ok(app.get('Quent', '/calendar?weeks=4'))
    const friday = calendar.weekends[2].friday
    const saturday = addDaysTo(friday, 1)
    assertEquals(statusOf(calendar, friday, 'evening', quent), 'unknown')

    await status(
      app.put('Quent', '/availability', {
        items: [
          { date: friday, part: 'evening', status: 'free' },
          { date: saturday, part: 'day', status: 'free' },
          { date: saturday, part: 'evening', status: 'free' },
        ],
      }),
      204,
    )
    await ok(app.put('Quent', '/availability', { items: [{ date: saturday, part: 'day', status: 'busy' }] }))

    calendar = await ok(app.get('Quent', '/calendar?weeks=4'))
    assertEquals(statusOf(calendar, friday, 'evening', quent), 'free')
    assertEquals(statusOf(calendar, saturday, 'day', quent), 'busy')
    assertEquals(statusOf(calendar, saturday, 'evening', quent), 'free')

    // Ça ne vaut que pour ce week-end-là, et que pour lui.
    assertEquals(statusOf(calendar, addDaysTo(friday, 7), 'evening', quent), 'unknown')
    assertEquals(statusOf(calendar, friday, 'evening', rider), 'unknown')

    // Effacer une dispo la rend inconnue.
    await ok(app.put('Quent', '/availability', { items: [{ date: friday, part: 'evening', status: null }] }))
    calendar = await ok(app.get('Quent', '/calendar?weeks=4'))
    assertEquals(statusOf(calendar, friday, 'evening', quent), 'unknown')
  })

  await t.step('on ne touche pas à un créneau passé', async () => {
    const items = [{ date: dayFromNow(-2), part: 'evening', status: 'free' }]
    await status(app.put('Kiki', '/availability', { items }), 400)
  })

  await app.stop()
})
