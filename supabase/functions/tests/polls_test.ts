import { assert, assertEquals } from 'jsr:@std/assert@1'
import { bestSlot, canLock, missingMembers, type PollSlot } from '../api/features/polls.ts'
import { type App, futureFriday, type Name, startApp } from './harness.ts'
import { addDaysTo, dayFromNow, EVERYONE, ok, status, subscribeAll } from './helpers.ts'

/** Un sondage à deux créneaux : vendredi soir (A) et samedi soir (B). */
async function create(app: App, creator: Name, weeks: number, title = 'Soirée') {
  const friday = futureFriday(weeks)
  const reply = await app.post(creator, '/polls', {
    title,
    slots: [{ date: friday, part: 'evening' }, { date: addDaysTo(friday, 1), part: 'evening' }],
  })
  assertEquals(reply.status, 201)
  return reply.body
}

const vote = (app: App, member: Name, poll: { id: number; slots: { id: number }[] }, a: string, b: string) =>
  app.put(member, `/polls/${poll.id}/votes`, {
    votes: [{ slotId: poll.slots[0].id, answer: a }, { slotId: poll.slots[1].id, answer: b }],
  })

Deno.test('Les règles de sondage', async (t) => {
  const slot = (id: number, date: string, yes: number, maybe = 0, no = 0, part: 'day' | 'evening' = 'evening'): PollSlot => ({
    id,
    date,
    part,
    votes: [...Array(yes).fill('yes'), ...Array(maybe).fill('maybe'), ...Array(no).fill('no')]
      .map((answer, i) => ({ memberId: i + 1, answer })),
  })

  await t.step('le meilleur créneau : les « oui », puis les « si besoin », puis le plus proche', () => {
    assertEquals(bestSlot([slot(1, '2027-01-01', 2, 3), slot(2, '2027-01-08', 3)]).id, 2)
    assertEquals(bestSlot([slot(1, '2027-01-01', 3), slot(2, '2027-01-08', 3, 1)]).id, 2)
    assertEquals(bestSlot([slot(1, '2027-01-08', 3), slot(2, '2027-01-01', 3)]).id, 2)
    assertEquals(bestSlot([slot(1, '2027-01-02', 3), slot(2, '2027-01-02', 3, 0, 0, 'day')]).id, 2)
  })

  await t.step('présents = « oui » + « si besoin », à partir de 3', () => {
    assert(canLock(slot(1, '2027-01-01', 2, 1)))
    assert(!canLock(slot(1, '2027-01-01', 2, 0, 3)))
  })

  await t.step('manque qui n\'a pas répondu à tous les créneaux', () => {
    const poll = { slots: [slot(1, '2027-01-01', 3), slot(2, '2027-01-08', 2)] }
    assertEquals(missingMembers(poll, [1, 2, 3, 4]), [3, 4])
  })
})

Deno.test('Les sondages', async (t) => {
  const app = await startApp()

  await t.step('un sondage sans créneau, dans le passé ou sans titre est refusé', async () => {
    await status(app.post('Rider', '/polls', { title: 'Soirée', slots: [] }), 400)
    await status(app.post('Rider', '/polls', { title: 'Soirée', slots: [{ date: dayFromNow(-3), part: 'evening' }] }), 400)
    await status(app.post('Rider', '/polls', { title: ' ', slots: [{ date: futureFriday(), part: 'evening' }] }), 400)
  })

  await t.step('la date se verrouille quand tout le monde a répondu', async () => {
    const poll = await create(app, 'Rider', 1)
    assertEquals(poll.missingMemberIds.length, 5)

    // A : 2 oui. B : 3 oui + 1 si besoin. B doit gagner.
    await ok(vote(app, 'Masquence', poll, 'yes', 'yes'))
    await ok(vote(app, 'Mammouth', poll, 'yes', 'yes'))
    await ok(vote(app, 'Rider', poll, 'no', 'yes'))
    const beforeLast = await ok(vote(app, 'Quent', poll, 'no', 'maybe'))
    assertEquals(beforeLast.status, 'open')
    assertEquals(beforeLast.missingMemberIds.length, 1)

    const final = await ok(vote(app, 'Kiki', poll, 'no', 'no'))
    assertEquals(final.status, 'locked')
    assertEquals(final.lockedSlotId, poll.slots[1].id)
    assertEquals(final.missingMemberIds, [])

    // Une fois calé, on ne vote plus.
    await status(vote(app, 'Kiki', poll, 'yes', 'yes'), 409)
  })

  await t.step('sans 3 présents, le sondage reste ouvert', async () => {
    const poll = await create(app, 'Quent', 2)
    for (const member of EVERYONE) {
      await vote(app, member, poll, member === 'Masquence' || member === 'Kiki' ? 'yes' : 'no', 'no')
    }
    const result = await ok(app.get('Quent', `/polls/${poll.id}`))
    assertEquals(result.status, 'open')
    assertEquals(result.missingMemberIds, [])
  })

  await t.step("le créateur ou l'admin peut caler sans attendre", async () => {
    const poll = await create(app, 'Mammouth', 3)
    const lockA = { slotId: poll.slots[0].id }
    await ok(vote(app, 'Mammouth', poll, 'yes', 'no'))
    await ok(vote(app, 'Rider', poll, 'yes', 'no'))

    // 2 présents : pas assez.
    await status(app.post('Mammouth', `/polls/${poll.id}/lock`, lockA), 400)
    await ok(vote(app, 'Quent', poll, 'maybe', 'no'))
    // Ni créateur ni admin : interdit.
    await status(app.post('Rider', `/polls/${poll.id}/lock`, lockA), 403)

    const locked = await ok(app.post('Mammouth', `/polls/${poll.id}/lock`, lockA))
    assertEquals(locked.status, 'locked')
    assertEquals(locked.lockedSlotId, poll.slots[0].id)
    assertEquals(locked.canManage, true)
    assertEquals((await ok(app.get('Rider', `/polls/${poll.id}`))).canManage, false)
    assertEquals((await ok(app.get('Masquence', `/polls/${poll.id}`))).canManage, true)
  })

  await t.step('un sondage annulé disparaît de la liste', async () => {
    const poll = await create(app, 'Kiki', 4)
    const listed = async () => (await ok(app.get('Rider', '/polls'))).some((p: { id: number }) => p.id === poll.id)
    assert(await listed())
    await status(app.del('Rider', `/polls/${poll.id}`), 403)
    await status(app.del('Kiki', `/polls/${poll.id}`), 204)
    assert(!(await listed()))
  })

  await t.step('le sondage rappelle ma dispo sur chaque créneau', async () => {
    const friday = futureFriday(5)
    await ok(app.put('Kiki', '/availability', {
      items: [
        { date: friday, part: 'evening', status: 'free' },
        { date: addDaysTo(friday, 1), part: 'evening', status: 'busy' },
      ],
    }))
    const poll = await create(app, 'Rider', 5)
    const mine = async (name: Name) =>
      (await ok(app.get(name, `/polls/${poll.id}`))).slots.map((s: { myAvailability: string }) => s.myAvailability)
    assertEquals(await mine('Kiki'), ['free', 'busy'])
    assertEquals(await mine('Rider'), ['unknown', 'unknown'])
  })

  await app.stop()
})

Deno.test('Les 5 votent en même temps : la date se cale, et on ne l\'annonce qu\'une fois', async () => {
  const app = await startApp()
  await subscribeAll(app)
  // Plusieurs tours : un croisement d'écritures ne se montre pas à chaque fois.
  for (let round = 1; round <= 5; round++) {
    const poll = await create(app, 'Rider', round, `Tour ${round}`)
    app.pushes.length = 0

    const replies = await Promise.all(EVERYONE.map((name) => vote(app, name, poll, 'yes', 'no')))
    assertEquals(replies.map((r) => r.status), [200, 200, 200, 200, 200])

    const result = await ok(app.get('Rider', `/polls/${poll.id}`))
    assertEquals(result.status, 'locked')
    assertEquals(result.lockedSlotId, poll.slots[0].id)
    assertEquals(result.slots[0].votes.length, 5)

    // Une seule série : les 4 autres que le dernier votant, une fois chacun.
    assertEquals(app.pushes.map((p) => p.message.title), Array(4).fill(`C'est calé : Tour ${round}`))
    assertEquals(new Set(app.pushes.map((p) => p.memberId)).size, 4)
  }
  await app.stop()
})
