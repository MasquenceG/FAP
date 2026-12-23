import { assert, assertEquals } from 'jsr:@std/assert@1'
import { type App, futureFriday, startApp } from './harness.ts'
import { evening, EVERYONE, ok, openPoll, status } from './helpers.ts'

const vote = (app: App, member: (typeof EVERYONE)[number], poll: { id: number; slots: { id: number }[] }, answer: string) =>
  ok(app.put(member, `/polls/${poll.id}/votes`, { votes: [{ slotId: poll.slots[0].id, answer }] }))

Deno.test('Les notifications', async (t) => {
  const app = await startApp()
  const { Kiki: kiki, Rider: rider, Quent: quent } = app.ids

  await t.step("l'API expose sa clé publique et refuse un abonnement douteux", async () => {
    assert((await ok(app.get('Kiki', '/push/key'))).publicKey.length > 0)
    await status(app.subscribe('Kiki', 'http://push.test/kiki'), 400)
  })

  await t.step('un nouveau sondage prévient les autres, et la date calée aussi', async () => {
    await status(app.subscribe('Kiki'), 204)
    await status(app.subscribe('Rider'), 204)
    app.pushes.length = 0

    const poll = await openPoll(app, 'Rider', 1, 'Raclette')

    const created = app.pushes.filter((p) => p.memberId === kiki)
    assertEquals(created.length, 1)
    assertEquals(created[0].message.title, 'Nouveau sondage : Raclette')
    assert(created[0].message.body.includes('Rider'))
    assertEquals(created[0].message.url, `/sondages/${poll.id}`)
    assert(app.pushes.every((p) => p.memberId !== rider))

    // Tout le monde répond, Kiki en dernier : c'est Rider qu'on prévient que c'est calé.
    app.pushes.length = 0
    for (const member of EVERYONE) await vote(app, member, poll, 'yes')

    const locked = app.pushes.filter((p) => p.memberId === rider)
    assertEquals(locked.length, 1)
    assertEquals(locked[0].message.title, "C'est calé : Raclette")
    assert(locked[0].message.body.includes('· soir'))
    assert(app.pushes.every((p) => p.memberId !== kiki))
  })

  await t.step('un abonnement révoqué est oublié', async () => {
    await ok(app.subscribe('Quent'))
    app.gone.add('https://push.test/Quent')
    await openPoll(app, 'Mammouth', 2)

    // Le navigateur l'accepte à nouveau, mais l'API l'a supprimé entre-temps.
    app.gone.clear()
    app.pushes.length = 0
    await openPoll(app, 'Mammouth', 3)
    assert(app.pushes.every((p) => p.memberId !== quent))
  })

  await app.stop()
})

Deno.test('Les retardataires sont relancés une fois par jour, dès le lendemain', async () => {
  const app = await startApp()
  const mammouth = app.ids.Mammouth
  await ok(app.subscribe('Mammouth'))
  app.time.now = evening()
  const poll = await ok(app.post('Masquence', '/polls', { title: 'Barbecue', slots: [{ date: futureFriday(4), part: 'evening' }] }))
  const reminders = () => app.pushes.filter((p) => p.memberId === mammouth && p.message.title === "On t'attend")

  // Le jour même, le sondage vient d'être annoncé : pas de relance.
  app.pushes.length = 0
  await app.runReminders()
  assert(app.pushes.every((p) => p.message.url !== `/sondages/${poll.id}` && !p.message.body.includes('Barbecue')))

  // Le lendemain : une relance, et une seule même si la tâche repasse.
  app.time.now = evening(1)
  app.pushes.length = 0
  assert((await app.runReminders()).reminded > 0)
  assertEquals(reminders().length, 1)
  assertEquals(await app.runReminders(), { reminded: 0, birthdays: 0 })
  assertEquals(reminders().length, 1)

  // Une fois qu'il a répondu partout, on le laisse tranquille.
  for (const open of await ok(app.get('Mammouth', '/polls'))) {
    if (open.status === 'open') await vote(app, 'Mammouth', open, 'no')
  }
  app.time.now = evening(2)
  app.pushes.length = 0
  await app.runReminders()
  assertEquals(reminders(), [])

  await app.stop()
})

Deno.test('Le cron exige son secret', async () => {
  const app = await startApp()
  const call = (headers?: Record<string, string>) => app.raw('/api/cron/reminders', { method: 'POST', headers })
  assertEquals((await call()).status, 401)
  assertEquals((await call({ 'X-Fap-Cron': 'mauvais' })).status, 401)
  assertEquals((await call({ 'X-Fap-Key': app.keys.Masquence })).status, 401)
  await app.stop()
})

Deno.test('Aucune relance avant 18 h à Paris, hiver comme été', async () => {
  const app = await startApp()
  await ok(app.subscribe('Mammouth'))
  app.time.now = new Date('2027-01-04T12:00:00Z')
  await ok(app.post('Masquence', '/polls', { title: 'Galette', slots: [{ date: '2027-12-03', part: 'evening' }] }))
  app.pushes.length = 0

  // 17 h 59 à Paris : rien, et rien n'est noté comme envoyé.
  app.time.now = new Date('2027-01-05T16:59:00Z')
  assertEquals(await app.runReminders(), { reminded: 0, birthdays: 0 })
  assertEquals(app.pushes, [])
  app.time.now = new Date('2027-01-05T17:00:00Z')
  assertEquals((await app.runReminders()).reminded, 5)
  assertEquals(app.pushes.length, 1)

  // En été, Paris a deux heures d'avance sur UTC.
  app.time.now = new Date('2027-07-05T15:59:00Z')
  assertEquals((await app.runReminders()).reminded, 0)
  app.time.now = new Date('2027-07-05T16:00:00Z')
  assertEquals((await app.runReminders()).reminded, 5)

  await app.stop()
})
