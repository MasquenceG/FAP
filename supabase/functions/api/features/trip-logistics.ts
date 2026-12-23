// Le transport (voitures et places) et la checklist, disponibles à toutes les étapes d'un voyage en cours.
import { type Api, bool, checkMember, conflict, type Ctx, forbidden, int, invalid, notFound, optDate, optInt, text } from '../core.ts'
import { checkActive, checkGoing, findTrip, leaveCars, seatsTaken, tripDto } from './trips.ts'

const MAX_SEATS = 8

async function findCar(ctx: Ctx) {
  const trip = await findTrip(ctx.sql, ctx.id())
  const car = trip.cars.find((c) => c.id === ctx.id('carId'))
  if (!car) throw notFound()
  return { trip, car }
}

async function findTask(ctx: Ctx) {
  const trip = await findTrip(ctx.sql, ctx.id())
  const task = trip.tasks.find((t) => t.id === ctx.id('taskId'))
  if (!task) throw notFound()
  return { trip, task }
}

async function readTask({ sql, body }: Ctx) {
  const label = text(body.label)
  if (label.length < 1 || label.length > 100) throw invalid('Il faut un libellé de 100 caractères au plus.')
  const assigneeId = optInt(body.assigneeId)
  await checkMember(sql, assigneeId)
  return { label, assigneeId, dueDate: optDate(body.dueDate), done: bool(body.done ?? false) }
}

export function mapTripLogistics(api: Api) {
  api.post('/trips/:id/cars', async (ctx) => {
    const { sql, me, body } = ctx
    const trip = await findTrip(sql, ctx.id())
    checkActive(trip)
    const mine = checkGoing(trip, me.id)

    const seats = int(body.seats)
    if (seats < 1 || seats > MAX_SEATS || seats < mine.guestCount) {
      throw invalid(`Entre 1 et ${MAX_SEATS} places, de quoi caser tes invités.`)
    }
    if (trip.cars.some((c) => c.driverId === me.id)) throw conflict('Tu conduis déjà une voiture.')
    if (trip.cars.some((c) => c.passengerIds.includes(me.id))) throw conflict("Tu es déjà passager : descends d'abord.")

    await sql`insert into fap.trip_cars (trip_id, driver_id, seats) values (${trip.id}, ${me.id}, ${seats})`
    return tripDto(ctx, trip.id)
  })

  api.delete('/trips/:id/cars/:carId', async (ctx) => {
    const { trip, car } = await findCar(ctx)
    if (!ctx.me.isAdmin && car.driverId !== ctx.me.id) throw forbidden()
    checkActive(trip)
    await ctx.sql`delete from fap.trip_cars where id = ${car.id}`
    return tripDto(ctx, trip.id)
  })

  /**
   * Je monte ou je descends. Un passager occupe sa place et celles de ses invités. Monter dans une autre
   * voiture fait descendre de la première, mais seulement si la nouvelle a la place.
   */
  api.put('/trips/:id/cars/:carId/seat', async (ctx) => {
    const { sql, me, body } = ctx
    const { trip, car } = await findCar(ctx)
    checkActive(trip)

    if (!bool(body.in)) {
      await sql`delete from fap.trip_seats where car_id = ${car.id} and member_id = ${me.id}`
      return tripDto(ctx, trip.id)
    }

    const mine = checkGoing(trip, me.id)
    if (trip.cars.some((c) => c.driverId === me.id)) throw conflict('Tu conduis : tu ne montes pas dans une autre voiture.')
    if (!car.passengerIds.includes(me.id)) {
      if (car.seats - seatsTaken(car, trip.members) < 1 + mine.guestCount) {
        throw conflict("Il n'y a plus assez de places dans cette voiture.")
      }
      await leaveCars(sql, trip.id, me.id)
      await sql`insert into fap.trip_seats (car_id, member_id) values (${car.id}, ${me.id})`
    }
    return tripDto(ctx, trip.id)
  })

  api.post('/trips/:id/tasks', async (ctx) => {
    const trip = await findTrip(ctx.sql, ctx.id())
    checkActive(trip)
    const { label, assigneeId, dueDate, done } = await readTask(ctx)
    await ctx.sql`
      insert into fap.trip_tasks (trip_id, label, assignee_id, due_date, done)
      values (${trip.id}, ${label}, ${assigneeId}, ${dueDate}, ${done})`
    return tripDto(ctx, trip.id)
  })

  /** Remplace la tâche : libellé, attribution, échéance et état. */
  api.put('/trips/:id/tasks/:taskId', async (ctx) => {
    const { trip, task } = await findTask(ctx)
    checkActive(trip)
    const { label, assigneeId, dueDate, done } = await readTask(ctx)
    await ctx.sql`
      update fap.trip_tasks set label = ${label}, assignee_id = ${assigneeId}, due_date = ${dueDate}, done = ${done}
      where id = ${task.id}`
    return tripDto(ctx, trip.id)
  })

  api.delete('/trips/:id/tasks/:taskId', async (ctx) => {
    const { trip, task } = await findTask(ctx)
    if (!ctx.me.isAdmin && task.assigneeId !== ctx.me.id) throw forbidden()
    checkActive(trip)
    await ctx.sql`delete from fap.trip_tasks where id = ${task.id}`
    return tripDto(ctx, trip.id)
  })
}
