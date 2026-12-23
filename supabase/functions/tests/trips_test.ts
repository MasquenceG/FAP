import { assert, assertEquals } from 'jsr:@std/assert@1'
import { daysBetween, parisDate } from '../api/core.ts'
import {
  approvedBy,
  isHttpsUrl,
  mostApproved,
  peopleCount,
  pricePerPerson,
  seatsTaken,
  type TripMember,
  type TripOption,
} from '../api/features/trips.ts'
import { type App, futureFriday, type Name, startApp } from './harness.ts'
import { addDaysTo, evening, ok, status } from './helpers.ts'

// Les réponses sont lues telles quelles.
// deno-lint-ignore no-explicit-any
type Trip = any

const saturday = (weeks: number) => addDaysTo(futureFriday(weeks), 1)

async function create(app: App, kind = 'summer', title = 'Croatie'): Promise<Trip> {
  const reply = await app.post('Masquence', '/trips', { title, kind })
  assertEquals(reply.status, 201)
  return reply.body
}

const get = (app: App, id: number): Promise<Trip> => ok(app.get('Kiki', `/trips/${id}`))

interface NewOption {
  label?: string
  weekStart?: string
  amount?: number
  url?: string
  note?: string
}

const propose = (app: App, who: Name, trip: Trip, option: NewOption): Promise<Trip> =>
  ok(app.post(who, `/trips/${trip.id}/options`, option))

const approve = (app: App, who: Name, trip: Trip, optionId: number) =>
  ok(app.put(who, `/trips/${trip.id}/options/${optionId}/vote`, { approve: true }))

const close = (app: App, trip: Trip, optionId: number | null = null): Promise<Trip> =>
  ok(app.post('Masquence', `/trips/${trip.id}/close-stage`, { optionId }))

const going = (app: App, who: Name, tripId: number, isGoing: boolean, guests = 0) =>
  app.put(who, `/trips/${tripId}/me`, { going: isGoing, guestCount: guests, skiLevel: null, needsRental: false, needsPass: false })

const inStage = (trip: Trip, stage: string) => trip.options.filter((o: { stage: string }) => o.stage === stage)

Deno.test('Les règles de voyage', async (t) => {
  const member = (memberId: number, isGoing: boolean, guestCount: number): TripMember => ({
    memberId,
    going: isGoing,
    guestCount,
    skiLevel: null,
    needsRental: false,
    needsPass: false,
  })
  const option = (id: number, voterIds: number[]): TripOption => ({
    id,
    stage: 'dates',
    label: '',
    createdById: 1,
    weekStart: null,
    amount: null,
    url: null,
    note: null,
    voterIds,
  })

  await t.step('le prix par personne compte les membres qui partent et leurs invités', () => {
    const members = [member(1, true, 1), member(2, true, 0), member(3, true, 0), member(4, true, 0), member(5, false, 3)]
    // 4 membres + 1 invité : les 3 invités de celui qui ne part pas ne comptent pas.
    assertEquals(peopleCount(members), 5)
    assertEquals(pricePerPerson(1000, 5), 200)
    assertEquals(pricePerPerson(1000, 6), 167)
    assertEquals(pricePerPerson(null, 5), null)
    assertEquals(pricePerPerson(1000, 0), null)
  })

  await t.step("l'option la plus approuvée par ceux qui partent, à égalité la plus ancienne", () => {
    assertEquals(approvedBy(option(1, [1, 2, 5]), [1, 2, 3]), [1, 2])
    assertEquals(mostApproved([option(2, [1]), option(1, [2])], [1, 2])?.id, 1)
    assertEquals(mostApproved([option(1, [3, 4, 5]), option(2, [1])], [1, 2])?.id, 2)
    assertEquals(mostApproved([], [1, 2]), undefined)
  })

  await t.step('les places prises comptent les invités du conducteur et des passagers', () => {
    const members = [member(1, true, 1), member(2, true, 2), member(3, true, 0)]
    assertEquals(seatsTaken({ id: 1, driverId: 1, seats: 4, passengerIds: [2, 3] }, members), 5)
  })

  await t.step('un lien est en https, de 300 caractères au plus', () => {
    assert(isHttpsUrl('https://www.airbnb.fr/rooms/1'))
    assert(!isHttpsUrl('http://pas-https.test'))
    assert(!isHttpsUrl('javascript:alert(1)'))
    assert(!isHttpsUrl('pas un lien'))
    assert(isHttpsUrl(`https://a.fr/${'x'.repeat(287)}`))
    assert(!isHttpsUrl(`https://a.fr/${'x'.repeat(288)}`))
  })
})

Deno.test('Les voyages', async (t) => {
  const app = await startApp()
  const { Rider: rider, Quent: quent, Kiki: kiki } = app.ids

  await t.step("seul l'admin crée un voyage, avec les 5 membres", async () => {
    await status(app.post('Kiki', '/trips', { title: 'Interdit', kind: 'ski' }), 403)
    await status(app.post('Masquence', '/trips', { title: '  ', kind: 'ski' }), 400)
    await status(app.post('Masquence', '/trips', { title: 'a'.repeat(61), kind: 'ski' }), 400)

    const trip = await create(app, 'ski', 'Les Arcs')
    assertEquals(trip.stage, 'dates')
    assertEquals(trip.status, 'planning')
    assertEquals(trip.members.length, 5)
    assert(trip.members.every((m: TripMember) => m.going))
    assertEquals(trip.belowMinimum, false)
    assertEquals(trip.peopleCount, 5)
  })

  await t.step("un voyage d'été va des dates jusqu'à prêt, puis archivé", async () => {
    let trip = await create(app)
    const week = saturday(4)

    // Les semaines que le groupe a déclarées sont suggérées, avec celui qui manque.
    const suggested = saturday(6)
    for (const name of ['Masquence', 'Mammouth', 'Rider', 'Quent'] as const) {
      await ok(app.put(name, '/weeks', { items: [{ weekStart: suggested, status: 'possible' }] }))
    }
    trip = await get(app, trip.id)
    const suggestions = trip.suggestedWeeks.filter((w: { weekStart: string }) => w.weekStart === suggested)
    assertEquals(suggestions.length, 1)
    assertEquals(suggestions[0].missingIds, [kiki])

    // Dates : Rider propose une semaine, deux approuvent, l'admin clôt sans choisir.
    trip = await propose(app, 'Rider', trip, { weekStart: week })
    assertEquals(trip.options.length, 1)
    const dates = trip.options[0]
    assertEquals(dates.stage, 'dates')
    await approve(app, 'Rider', trip, dates.id)
    await approve(app, 'Quent', trip, dates.id)
    trip = await close(app, trip)
    assertEquals(trip.weekStart, week)
    assertEquals(trip.stage, 'budget')
    assertEquals(trip.daysLeft, daysBetween(parisDate(app.time.now), week))

    trip = await propose(app, 'Mammouth', trip, { amount: 600 })
    trip = await close(app, trip, inStage(trip, 'budget')[0].id)
    assertEquals(trip.budgetPerPerson, 600)
    assertEquals(trip.stage, 'destination')

    trip = await propose(app, 'Kiki', trip, { label: 'Croatie', note: 'Plages et criques' })
    trip = await close(app, trip)
    assertEquals(trip.destination, 'Croatie')
    assertEquals(trip.stage, 'lodging')

    trip = await propose(app, 'Quent', trip, { label: 'Villa à Split', amount: 1500, url: 'https://www.airbnb.fr/rooms/1' })
    trip = await close(app, trip)
    const villa = inStage(trip, 'lodging')[0]
    assertEquals(trip.chosenLodgingId, villa.id)
    assertEquals(villa.pricePerPerson, 300)
    assertEquals(trip.stage, 'transport')

    // Transport puis checklist se closent sans option.
    trip = await close(app, trip)
    assertEquals(trip.stage, 'checklist')
    assertEquals(trip.status, 'planning')
    trip = await close(app, trip)
    assertEquals(trip.status, 'ready')

    // Archive : admin seulement, coût et album.
    const archive = { finalCost: 7200, albumUrl: 'https://photos.google.com/share/abc' }
    await status(app.post('Kiki', `/trips/${trip.id}/archive`, archive), 403)
    await status(app.post('Masquence', `/trips/${trip.id}/archive`, { finalCost: 10, albumUrl: 'http://pas-https.test' }), 400)
    const done = await ok(app.post('Masquence', `/trips/${trip.id}/archive`, archive))
    assertEquals(done.status, 'done')
    assertEquals(done.finalCost, 7200)

    const list = await ok(app.get('Kiki', '/trips'))
    assertEquals(list.find((x: Trip) => x.id === trip.id).status, 'done')
    await status(app.post('Masquence', `/trips/${trip.id}/cancel`), 409)
  })

  await t.step('sans option choisie, la plus approuvée gagne, à égalité la plus ancienne', async () => {
    let trip = await create(app)
    await status(app.post('Masquence', `/trips/${trip.id}/close-stage`, { optionId: null }), 400)
    await status(app.post('Kiki', `/trips/${trip.id}/close-stage`, { optionId: null }), 403)

    const [first, second] = [saturday(8), saturday(9)]
    trip = await propose(app, 'Rider', trip, { weekStart: first })
    trip = await propose(app, 'Rider', trip, { weekStart: second })
    const [a, b] = trip.options

    // Doublon de semaine et date qui n'est pas un samedi : refusés.
    await status(app.post('Kiki', `/trips/${trip.id}/options`, { weekStart: first }), 409)
    await status(app.post('Kiki', `/trips/${trip.id}/options`, { weekStart: addDaysTo(first, 1) }), 400)

    // Égalité 1 – 1 : la plus ancienne. Puis la seconde prend l'avantage.
    await approve(app, 'Kiki', trip, a.id)
    await approve(app, 'Quent', trip, b.id)
    assertEquals((await close(app, await get(app, trip.id))).weekStart, first)

    trip = await create(app)
    trip = await propose(app, 'Rider', trip, { weekStart: first })
    trip = await propose(app, 'Rider', trip, { weekStart: second })
    await approve(app, 'Kiki', trip, trip.options[1].id)
    await approve(app, 'Quent', trip, trip.options[1].id)
    await approve(app, 'Rider', trip, trip.options[0].id)
    assertEquals((await close(app, trip)).weekStart, second)
  })

  await t.step("le prix d'un logement se partage entre les membres et leurs invités", async () => {
    let trip = await create(app)
    for (const option of [{ weekStart: saturday(10) }, { amount: 500 }, { label: 'Lisbonne' }]) {
      trip = await close(app, await propose(app, 'Rider', trip, option))
    }

    trip = await propose(app, 'Quent', trip, { label: 'Loft', amount: 1200, url: 'https://www.booking.com/h/1', note: 'Vue mer' })
    assertEquals(inStage(trip, 'lodging')[0].pricePerPerson, 240)

    await ok(going(app, 'Mammouth', trip.id, true, 1))
    await ok(going(app, 'Kiki', trip.id, true, 1))
    trip = await get(app, trip.id)
    assertEquals(trip.peopleCount, 7)
    assertEquals(inStage(trip, 'lodging')[0].pricePerPerson, 172)

    // Le lien doit être en https.
    const bad = { label: 'Gîte', amount: 900, url: 'http://pas-https.test' }
    await status(app.post('Quent', `/trips/${trip.id}/options`, bad), 400)
  })

  await t.step('au ski, chacun dit son niveau et ses besoins', async () => {
    const trip = await create(app, 'ski', 'Tignes')
    const update = { going: true, guestCount: 0, skiLevel: 'advanced', needsRental: true, needsPass: true }
    const updated = await ok(app.put('Rider', `/trips/${trip.id}/me`, update))
    const mine = updated.members.find((m: TripMember) => m.memberId === rider)
    assertEquals(mine.skiLevel, 'advanced')
    assertEquals(mine.needsRental, true)
    assertEquals(mine.needsPass, true)
    await status(app.put('Rider', `/trips/${trip.id}/me`, { ...update, guestCount: 10 }), 400)

    // En été, ces champs n'ont pas de sens : ils ne sont pas gardés.
    const summer = await create(app)
    const kept = await ok(app.put('Rider', `/trips/${summer.id}/me`, update))
    assertEquals(kept.members.find((m: TripMember) => m.memberId === rider).skiLevel, null)
  })

  await t.step('le transport compte les places, les invités et une seule voiture par membre', async () => {
    let trip = await create(app)
    await ok(going(app, 'Rider', trip.id, true, 1))
    await ok(going(app, 'Quent', trip.id, true, 1))
    const cars = `/trips/${trip.id}/cars`

    await status(app.post('Rider', cars, { seats: 0 }), 400)
    trip = await ok(app.post('Rider', cars, { seats: 3 }))
    assertEquals(trip.cars.length, 1)
    let car = trip.cars[0]
    const seat = (who: Name, carId: number, isIn = true) => app.put(who, `${cars}/${carId}/seat`, { in: isIn })
    const carOf = (x: Trip, id: number) => x.cars.find((c: { id: number }) => c.id === id)

    // Une voiture par conducteur ; l'invité de Rider prend déjà 1 place sur 3.
    await status(app.post('Rider', cars, { seats: 2 }), 409)
    assertEquals([car.seatsTaken, car.seatsLeft], [1, 2])

    // Quent + son invité = 2 places : il reste juste ce qu'il faut.
    trip = await ok(seat('Quent', car.id))
    car = trip.cars[0]
    assertEquals(car.passengerIds, [quent])
    assertEquals(car.seatsLeft, 0)
    assert(!trip.withoutCarIds.includes(quent))
    assert(!trip.withoutCarIds.includes(rider))
    assert(trip.withoutCarIds.includes(kiki))

    // Plein : Kiki est refusé. Un conducteur ne monte pas ailleurs.
    await status(seat('Kiki', car.id), 409)
    trip = await ok(app.post('Kiki', cars, { seats: 4 }))
    const other = trip.cars.find((c: { driverId: number }) => c.driverId === kiki)
    await status(seat('Kiki', car.id), 409)

    // Quent change de voiture : il n'est plus que dans une.
    trip = await ok(seat('Quent', other.id))
    assertEquals(carOf(trip, car.id).passengerIds, [])
    assertEquals(carOf(trip, other.id).passengerIds, [quent])

    // Il descend ; seuls son conducteur ou l'admin retirent une voiture.
    trip = await ok(seat('Quent', other.id, false))
    assert(trip.withoutCarIds.includes(quent))
    await status(app.del('Quent', `${cars}/${car.id}`), 403)
    trip = await ok(app.del('Masquence', `${cars}/${car.id}`))
    assertEquals(trip.cars.length, 1)
  })

  await t.step("les tâches se créent, s'attribuent, se cochent et se suppriment", async () => {
    let trip = await create(app)
    const due = saturday(5)
    const tasks = `/trips/${trip.id}/tasks`
    const body = (label: string, assigneeId: number | null, dueDate: string | null, done: boolean) => ({
      label,
      assigneeId,
      dueDate,
      done,
    })

    await status(app.post('Kiki', tasks, body(' ', null, null, false)), 400)
    await status(app.post('Kiki', tasks, body('x'.repeat(101), null, null, false)), 400)

    trip = await ok(app.post('Kiki', tasks, body('Réserver les billets', quent, due, false)))
    assertEquals(trip.tasks.length, 1)
    const task = trip.tasks[0]
    assertEquals([task.assigneeId, task.dueDate, task.done], [quent, due, false])

    trip = await ok(app.put('Quent', `${tasks}/${task.id}`, body('Réserver les billets', quent, due, true)))
    assertEquals(trip.tasks[0].done, true)

    await status(app.del('Rider', `${tasks}/${task.id}`), 403)
    assertEquals((await ok(app.del('Quent', `${tasks}/${task.id}`))).tasks, [])
  })

  await t.step("un voyage annulé n'évolue plus et disparaît de la liste", async () => {
    const trip = await create(app, 'summer', 'Annulé')
    await status(app.post('Kiki', `/trips/${trip.id}/cancel`), 403)
    await ok(app.post('Masquence', `/trips/${trip.id}/cancel`))
    await status(app.post('Rider', `/trips/${trip.id}/options`, { weekStart: saturday(7) }), 409)
    assert((await ok(app.get('Kiki', '/trips'))).every((x: Trip) => x.id !== trip.id))
    await status(app.get('Kiki', '/trips/99999'), 404)
  })

  await app.stop()
})

Deno.test('Un nouveau voyage et une étape close préviennent ceux qui partent', async () => {
  const app = await startApp()
  const { Kiki: kiki, Masquence: masquence } = app.ids
  await ok(app.subscribe('Kiki'))
  await ok(app.subscribe('Masquence'))
  app.pushes.length = 0

  let trip = await create(app, 'summer', 'Sardaigne')
  const created = app.pushes.filter((p) => p.memberId === kiki)
  assertEquals(created.length, 1)
  assertEquals(created[0].message.title, 'Nouveau voyage : Sardaigne')
  assert(app.pushes.every((p) => p.memberId !== masquence))

  trip = await propose(app, 'Rider', trip, { weekStart: saturday(14) })
  app.pushes.length = 0
  await close(app, trip)
  const closed = app.pushes.filter((p) => p.memberId === kiki)
  assertEquals(closed.length, 1)
  assert(closed[0].message.body.startsWith('Dates : '))
  assertEquals(closed[0].message.url, `/voyages/${trip.id}`)

  await app.stop()
})

Deno.test("Un membre qui se retire ne vote plus, n'est plus relancé, et le voyage le signale", async () => {
  const app = await startApp()
  const { Rider: rider, Kiki: kiki } = app.ids
  app.time.now = evening()
  let trip = await create(app)
  trip = await propose(app, 'Masquence', trip, { weekStart: saturday(11) })
  const optionId = trip.options[0].id

  await ok(going(app, 'Kiki', trip.id, false))
  trip = await get(app, trip.id)
  assertEquals(trip.belowMinimum, false)
  assertEquals(trip.peopleCount, 4)

  // Kiki garde la lecture mais ne propose ni ne vote.
  await status(app.put('Kiki', `/trips/${trip.id}/options/${optionId}/vote`, { approve: true }), 409)
  await status(app.post('Kiki', `/trips/${trip.id}/options`, { weekStart: saturday(12) }), 409)
  assertEquals((await get(app, trip.id)).id, trip.id)

  // Relances : le lendemain, Rider (qui part, sans vote) est relancé ; Kiki jamais pour ce voyage.
  await ok(app.subscribe('Rider'))
  await ok(app.subscribe('Kiki'))
  app.time.now = evening(1)
  app.pushes.length = 0
  await app.runReminders()
  const forTrip = app.pushes.filter((p) => p.message.url === `/voyages/${trip.id}`)
  assert(forTrip.some((p) => p.memberId === rider))
  assert(forTrip.every((p) => p.memberId !== kiki))

  // Un 2e retrait : sous le minimum, signalé sans rien bloquer.
  await ok(going(app, 'Quent', trip.id, false))
  assertEquals((await get(app, trip.id)).belowMinimum, true)
  await status(app.post('Masquence', `/trips/${trip.id}/close-stage`, { optionId: null }), 200)

  await app.stop()
})

Deno.test("Les relances de voyage attendent le lendemain de l'étape et s'arrêtent au vote", async () => {
  const app = await startApp()
  const mammouth = app.ids.Mammouth
  app.time.now = evening()
  let trip = await create(app)
  await ok(app.subscribe('Mammouth'))
  const reminders = () => app.pushes.filter((p) => p.memberId === mammouth && p.message.url === `/voyages/${trip.id}`)

  // Sans option, il n'y a rien à voter : pas de relance, même le lendemain.
  app.time.now = evening(1)
  app.pushes.length = 0
  await app.runReminders()
  assertEquals(reminders(), [])

  // Une option arrive : l'étape s'est ouverte la veille, une seule relance par jour.
  trip = await propose(app, 'Rider', trip, { weekStart: saturday(13) })
  app.pushes.length = 0
  await app.runReminders()
  assertEquals(reminders().length, 1)
  await app.runReminders()
  assertEquals(reminders().length, 1)

  // Il approuve : plus relancé le jour suivant.
  await approve(app, 'Mammouth', trip, trip.options[0].id)
  app.time.now = evening(2)
  app.pushes.length = 0
  await app.runReminders()
  assertEquals(reminders(), [])

  await app.stop()
})

Deno.test('Deux membres montent en même temps dans une voiture à une place : un seul y arrive', async () => {
  const app = await startApp()
  const trip = await create(app)
  // Plusieurs tours : un croisement d'écritures ne se montre pas à chaque fois.
  for (let round = 0; round < 5; round++) {
    const { cars } = await ok(app.post('Rider', `/trips/${trip.id}/cars`, { seats: 1 }))
    const url = `/trips/${trip.id}/cars/${cars[0].id}`

    const replies = await Promise.all([app.put('Quent', `${url}/seat`, { in: true }), app.put('Kiki', `${url}/seat`, { in: true })])
    assertEquals(replies.map((r) => r.status).sort(), [200, 409])

    const car = (await get(app, trip.id)).cars[0]
    assertEquals(car.passengerIds.length, 1)
    assertEquals(car.seatsLeft, 0)
    await ok(app.del('Rider', url))
  }
  await app.stop()
})
