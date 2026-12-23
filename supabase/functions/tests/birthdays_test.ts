import { assertEquals } from 'jsr:@std/assert@1'
import { daysBetween } from '../api/core.ts'
import { birthdayIn, isBirthday, nextBirthday } from '../api/features/birthdays.ts'
import { startApp } from './harness.ts'
import { ok, status, subscribeAll } from './helpers.ts'

const daysUntil = (month: number, day: number, today: string) => daysBetween(today, nextBirthday(month, day, today))

Deno.test("Les règles d'anniversaire", async (t) => {
  await t.step('une date impossible est refusée et le 29 février accepté', () => {
    const cases: [number, number, boolean][] = [
      [2, 29, true],
      [2, 30, false],
      [4, 31, false],
      [12, 31, true],
      [13, 1, false],
      [0, 1, false],
      [1, 0, false],
    ]
    for (const [month, day, valid] of cases) assertEquals(isBirthday(month, day), valid, `${month}/${day}`)
  })

  await t.step('le jour même il reste zéro jour, et demain un', () => {
    assertEquals(daysUntil(11, 14, '2026-11-14'), 0)
    assertEquals(daysUntil(11, 15, '2026-11-14'), 1)
  })

  await t.step("un anniversaire déjà passé se compte vers l'année suivante", () => {
    assertEquals(daysUntil(11, 13, '2026-11-14'), 364)
    assertEquals(daysUntil(1, 5, '2026-12-30'), 6)
  })

  await t.step('un 29 février se fête le 28 les années non bissextiles', () => {
    assertEquals(birthdayIn(2, 29, 2027), '2027-02-28')
    assertEquals(birthdayIn(2, 29, 2028), '2028-02-29')
    assertEquals(nextBirthday(2, 29, '2027-01-10'), '2027-02-28')
    assertEquals(nextBirthday(2, 29, '2028-01-10'), '2028-02-29')
    assertEquals(daysUntil(2, 29, '2027-02-20'), 8)
    assertEquals(daysUntil(2, 29, '2028-02-20'), 9)
    // Le 28 février 2027 est passé : le prochain est celui de 2028, bissextile.
    assertEquals(nextBirthday(2, 29, '2027-03-01'), '2028-02-29')
  })
})

Deno.test('Les anniversaires', async (t) => {
  const app = await startApp()

  await t.step('une date impossible donne 400 et le 29 février passe', async () => {
    await status(app.put('Rider', '/me/birthday', { month: 2, day: 30 }), 400)
    await status(app.put('Rider', '/me/birthday', { month: 3, day: null }), 400)
    await status(app.put('Rider', '/me/birthday', { month: 2, day: 29 }), 204)
    const list = await ok(app.get('Rider', '/birthdays'))
    assertEquals(list.length, 1)
    assertEquals(list[0].day, 29)

    // Effacer sa date la retire de la liste.
    await status(app.put('Rider', '/me/birthday', { month: null, day: null }), 204)
    assertEquals(await ok(app.get('Rider', '/birthdays')), [])
  })

  await t.step("la liste va du plus proche au plus lointain d'après l'horloge", async () => {
    app.time.now = new Date('2026-12-20T12:00:00Z')
    await status(app.put('Mammouth', '/me/birthday', { month: 1, day: 2 }), 204)
    await status(app.put('Quent', '/me/birthday', { month: 12, day: 21 }), 204)
    await status(app.put('Kiki', '/me/birthday', { month: 12, day: 20 }), 204)

    const list = await ok(app.get('Masquence', '/birthdays'))
    assertEquals(list.map((b: { daysUntil: number }) => b.daysUntil), [0, 1, 13])
    assertEquals(list.map((b: { memberId: number }) => b.memberId), [app.ids.Kiki, app.ids.Quent, app.ids.Mammouth])
  })

  await app.stop()
})

Deno.test("Les 4 autres sont prévenus une semaine avant puis le jour même, une seule fois chacun", async () => {
  const app = await startApp()
  await subscribeAll(app)
  await ok(app.put('Rider', '/me/birthday', { month: 4, day: 3 }))

  const run = async () => (await app.runReminders()).birthdays
  const sentTo = () => app.pushes.map((p) => p.memberId).sort()
  const others = [app.ids.Masquence, app.ids.Mammouth, app.ids.Quent, app.ids.Kiki].sort()

  // Six jours avant : trop tôt, rien ne part.
  app.time.now = new Date('2027-03-28T17:00:00Z')
  app.pushes.length = 0
  assertEquals(await run(), 0)
  assertEquals(app.pushes, [])

  // Sept jours avant : un rappel, aux quatre autres, une seule fois même si le travail repasse.
  app.time.now = new Date('2027-03-27T17:00:00Z')
  assertEquals(await run(), 1)
  assertEquals(await run(), 0)
  assertEquals(sentTo(), others)
  for (const p of app.pushes) assertEquals(p.message.body, "L'anniversaire de Rider, c'est dans une semaine")

  // Le jour même : un second rappel, une seule fois lui aussi.
  app.pushes.length = 0
  app.time.now = new Date('2027-04-03T17:00:00Z')
  assertEquals(await run(), 1)
  assertEquals(await run(), 0)
  assertEquals(sentTo(), others)
  for (const p of app.pushes) assertEquals(p.message.body, "C'est l'anniversaire de Rider aujourd'hui")

  // L'année suivante, ça repart.
  app.time.now = new Date('2028-03-27T17:00:00Z')
  assertEquals(await run(), 1)

  await app.stop()
})

Deno.test("Les rappels d'anniversaire ne comptent pas dans la relance quotidienne", async () => {
  const app = await startApp()
  await subscribeAll(app)
  await ok(app.put('Kiki', '/me/birthday', { month: 9, day: 10 }))
  app.time.now = new Date('2027-09-10T17:00:00Z')

  assertEquals(await app.runReminders(), { reminded: 0, birthdays: 1 })
  // Aucun membre n'a été marqué comme relancé aujourd'hui.
  const members = await app.sql`select last_reminded_on from fap.members`
  assertEquals(members.map((m) => m.lastRemindedOn), [null, null, null, null, null])

  await app.stop()
})
