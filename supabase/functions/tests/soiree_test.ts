import { assert, assertEquals } from 'jsr:@std/assert@1'
import { suggestHost } from '../api/features/soiree.ts'
import { futureFriday, type Name, startApp } from './harness.ts'
import { lockedPoll, ok, openPoll, status } from './helpers.ts'

const TRIO: Name[] = ['Mammouth', 'Rider', 'Quent']
const D1 = '2026-01-01'
const D2 = '2026-02-01'
const host = (date: string, hostId: number) => ({ date, hostId })

Deno.test("Les règles de l'hôte suggéré", async (t) => {
  await t.step("celui qui n'a jamais reçu passe avant les autres", () => {
    assertEquals(suggestHost([2, 3, 4], [host(D1, 2), host(D2, 3)]), 4)
  })
  await t.step('entre hôtes, celui qui a reçu le moins récemment', () => {
    assertEquals(suggestHost([2, 3, 4], [host(D1, 3), host(D2, 2), host(D2, 4)]), 3)
  })
  await t.step('seule la dernière fois compte', () => {
    assertEquals(suggestHost([2, 3], [host(D1, 2), host('2026-01-15', 3), host(D2, 2)]), 3)
  })
  await t.step('à égalité, le plus petit identifiant', () => {
    assertEquals(suggestHost([4, 3, 2], []), 2)
    assertEquals(suggestHost([4, 3, 2], [host(D1, 2), host(D1, 3), host(D1, 4)]), 2)
  })
  await t.step('les absents ne sont jamais suggérés', () => {
    assertEquals(suggestHost([3], [host(D1, 3), host(D2, 1)]), 3)
    assertEquals(suggestHost([], [host(D1, 3)]), null)
  })
})

Deno.test('Les fiches « chez moi »', async (t) => {
  const app = await startApp()
  const valid = (name = 'Chez Rider') => ({ name, address: '12 rue des Lilas', beds: 2, parking: 'Dans la rue' })
  // deno-lint-ignore no-explicit-any
  const places = async (who: Name): Promise<any[]> => await ok(app.get(who, '/places'))
  const rider = app.ids.Rider

  await t.step('ma fiche se crée, se remplace et se supprime', async () => {
    assertEquals(await ok(app.put('Rider', '/places/mine', valid())), { memberId: rider, ...valid() })

    await ok(app.put('Rider', '/places/mine', { name: '  Chez Rider 2 ', address: '', beds: 0, parking: null }))
    assertEquals((await places('Kiki')).find((p) => p.memberId === rider), {
      memberId: rider,
      name: 'Chez Rider 2',
      address: '',
      beds: 0,
      parking: '',
    })

    await status(app.del('Rider', '/places/mine'), 204)
    assert((await places('Kiki')).every((p) => p.memberId !== rider))
    await status(app.del('Rider', '/places/mine'), 204)
  })

  await t.step('chaque membre a sa propre fiche', async () => {
    await ok(app.put('Quent', '/places/mine', valid('Chez Quent')))
    await ok(app.put('Kiki', '/places/mine', valid('Chez Kiki')))
    const names = (await places('Mammouth')).map((p) => p.name)
    assert(names.includes('Chez Quent') && names.includes('Chez Kiki'))
  })

  await t.step('une fiche invalide est refusée', async () => {
    const cases: [string, number | null][] = [['', 1], ['   ', 1], ['nom', -1], ['nom', 21], ['nom', null]]
    for (const [name, beds] of cases) {
      await status(app.put('Masquence', '/places/mine', { name, address: 'a', beds, parking: 'p' }), 400)
    }
  })

  await t.step('les textes trop longs sont refusés', async () => {
    const put = (name: string, address: string, beds: number, parking: string) =>
      app.put('Masquence', '/places/mine', { name, address, beds, parking })
    await status(app.put('Masquence', '/places/mine', valid('a'.repeat(61))), 400)
    await status(put('n', 'a'.repeat(201), 1, ''), 400)
    await status(put('n', '', 1, 'a'.repeat(201)), 400)
    await status(put('a'.repeat(60), 'a'.repeat(200), 20, 'a'.repeat(200)), 200)
  })

  await app.stop()
})

Deno.test('Les soirées', async (t) => {
  const app = await startApp()
  const { Mammouth: mammouth, Rider: rider, Quent: quent, Kiki: kiki } = app.ids

  await t.step('tout ce qui touche une soirée exige une date calée', async () => {
    const open = await openPoll(app, 'Rider', 1)
    await status(app.put('Rider', `/polls/${open.id}/host`, { memberId: rider }), 409)
    await status(app.put('Rider', `/polls/${open.id}/guests`, { count: 1 }), 409)
    await status(app.post('Rider', `/polls/${open.id}/items`, { label: 'Chips' }), 409)
    await status(app.put('Rider', '/polls/99999/host', { memberId: rider }), 404)

    assertEquals(open.hostId, null)
    assertEquals(open.suggestedHostId, null)
    assertEquals(open.guests, [])
    assertEquals(open.items, [])
  })

  await t.step("n'importe quel membre désigne ou retire l'hôte", async () => {
    const poll = await lockedPoll(app, 'Mammouth', 2, TRIO)
    // Personne n'a encore reçu : le plus petit identifiant des présents est suggéré.
    assertEquals(poll.hostId, null)
    assertEquals(poll.suggestedHostId, mammouth)

    assertEquals((await ok(app.put('Kiki', `/polls/${poll.id}/host`, { memberId: quent }))).hostId, quent)
    assertEquals((await ok(app.get('Rider', `/polls/${poll.id}`))).hostId, quent)
    assertEquals((await ok(app.put('Rider', `/polls/${poll.id}/host`, { memberId: null }))).hostId, null)
    await status(app.put('Rider', `/polls/${poll.id}/host`, { memberId: 9999 }), 400)
  })

  await t.step('les invités se déclarent par membre sans toucher au seuil', async () => {
    const poll = await lockedPoll(app, 'Rider', 3, TRIO)
    const guests = (who: Name, count: number) => app.put(who, `/polls/${poll.id}/guests`, { count })

    await ok(guests('Rider', 2))
    const result = await ok(guests('Kiki', 1))
    assertEquals(result.guests, [{ memberId: rider, count: 2 }, { memberId: kiki, count: 1 }])

    // Remplacer ne cumule pas.
    const mine = (p: { guests: { memberId: number; count: number }[] }) => p.guests.filter((g) => g.memberId === rider)
    assertEquals(mine(await ok(guests('Rider', 4))), [{ memberId: rider, count: 4 }])
    // 0 supprime la ligne.
    assertEquals(mine(await ok(guests('Rider', 0))), [])

    await status(guests('Rider', 10), 400)
    await status(guests('Rider', -1), 400)
    await status(guests('Rider', 9), 200)

    // Les invités ne comptent pas parmi les présents.
    const final = await ok(app.get('Rider', `/polls/${poll.id}`))
    assertEquals(final.status, 'locked')
    assertEquals(final.slots[0].votes.filter((v: { answer: string }) => v.answer !== 'no').length, 3)
  })

  await t.step("qui amène quoi s'attribue et se désiste", async () => {
    const poll = await lockedPoll(app, 'Rider', 4, TRIO)
    const added = await ok(app.post('Quent', `/polls/${poll.id}/items`, { label: '  Chips ' }))
    assertEquals(added.items.length, 1)
    const item = added.items[0]
    assertEquals(item.label, 'Chips')
    assertEquals(item.memberId, null)
    assertEquals(item.createdById, quent)

    const url = `/polls/${poll.id}/items/${item.id}`
    assertEquals((await ok(app.put('Rider', url, { memberId: kiki }))).items[0].memberId, kiki)
    assertEquals((await ok(app.put('Kiki', url, { memberId: null }))).items[0].memberId, null)
    await status(app.put('Kiki', url, { memberId: 9999 }), 400)
    await status(app.put('Kiki', `/polls/${poll.id}/items/99999`, { memberId: kiki }), 404)
  })

  await t.step("seuls le créateur de la ligne et l'admin la suppriment", async () => {
    const poll = await lockedPoll(app, 'Rider', 5, TRIO)
    const add = async (label: string) => {
      const { items } = await ok(app.post('Quent', `/polls/${poll.id}/items`, { label }))
      assertEquals(items.length, 1)
      return items[0]
    }
    const first = await add('Bières')
    await status(app.del('Rider', `/polls/${poll.id}/items/${first.id}`), 403)
    assertEquals((await ok(app.del('Quent', `/polls/${poll.id}/items/${first.id}`))).items, [])

    const second = await add('Pizzas')
    assertEquals((await ok(app.del('Masquence', `/polls/${poll.id}/items/${second.id}`))).items, [])
    await status(app.del('Quent', `/polls/${poll.id}/items/${second.id}`), 404)
  })

  await t.step('une ligne est limitée en longueur et en nombre', async () => {
    const poll = await lockedPoll(app, 'Rider', 6, TRIO)
    const add = (label: string) => app.post('Rider', `/polls/${poll.id}/items`, { label })
    await status(add('  '), 400)
    await status(add('a'.repeat(81)), 400)
    for (let i = 0; i < 50; i++) await ok(add(`Ligne ${i}`))
    await status(add('De trop'), 400)
  })

  await app.stop()
})

Deno.test("L'historique ne garde que les soirées calées et passées", async () => {
  const app = await startApp()
  const { Mammouth: mammouth, Rider: rider, Quent: quent } = app.ids
  app.time.now = new Date()

  const older = await lockedPoll(app, 'Rider', 1, TRIO)
  const recent = await lockedPoll(app, 'Rider', 2, ['Masquence', 'Kiki', 'Quent'])
  const future = await lockedPoll(app, 'Rider', 10, TRIO)
  const open = await openPoll(app, 'Rider', 1)
  const cancelled = await lockedPoll(app, 'Rider', 1, TRIO)
  await ok(app.del('Rider', `/polls/${cancelled.id}`))

  await ok(app.put('Rider', `/polls/${older.id}/host`, { memberId: rider }))
  await ok(app.put('Rider', `/polls/${older.id}/guests`, { count: 2 }))
  await ok(app.put('Mammouth', `/polls/${older.id}/guests`, { count: 1 }))

  // Avant la date, rien n'est passé.
  assertEquals(await ok(app.get('Rider', '/events/history')), [])

  app.time.now = new Date(Date.now() + 100 * 86_400_000)
  const history = await ok(app.get('Kiki', '/events/history'))

  assertEquals(history.map((h: { pollId: number }) => h.pollId), [recent.id, older.id])
  assert(history.every((h: { pollId: number }) => ![future.id, open.id, cancelled.id].includes(h.pollId)))
  assertEquals(history[1], {
    pollId: older.id,
    title: 'Soirée',
    date: futureFriday(1),
    part: 'evening',
    hostId: rider,
    attendeeIds: [mammouth, rider, quent],
    guestCount: 3,
  })
  assertEquals(history[0].hostId, null)
  assertEquals(history[0].guestCount, 0)

  await app.stop()
})

Deno.test("L'hôte suggéré tourne selon les soirées passées", async () => {
  const app = await startApp()
  app.time.now = new Date()

  // Rider a reçu en premier, puis Mammouth, puis Quent : le tour revient à Rider.
  for (const [name, weeks] of [['Rider', 1], ['Mammouth', 2], ['Quent', 3]] as const) {
    const past = await lockedPoll(app, 'Kiki', weeks, ['Kiki', 'Masquence', name])
    await ok(app.put('Kiki', `/polls/${past.id}/host`, { memberId: app.ids[name] }))
  }
  const upcoming = await lockedPoll(app, 'Kiki', 10, TRIO)

  // Les soirées ne sont pas encore passées : personne n'a « déjà reçu », Mammouth a le plus petit identifiant.
  const get = () => ok(app.get('Kiki', `/polls/${upcoming.id}`))
  assertEquals((await get()).suggestedHostId, app.ids.Mammouth)

  app.time.now = new Date(Date.now() + 100 * 86_400_000)
  assertEquals((await get()).suggestedHostId, app.ids.Rider)

  // Valider la suggestion ne la déplace pas tant que la soirée n'est pas passée.
  await ok(app.put('Kiki', `/polls/${upcoming.id}/host`, { memberId: app.ids.Rider }))
  const chosen = await get()
  assertEquals(chosen.hostId, app.ids.Rider)
  assertEquals(chosen.suggestedHostId, app.ids.Rider)

  await app.stop()
})
