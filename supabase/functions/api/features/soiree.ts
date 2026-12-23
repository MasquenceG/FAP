// Autour d'une date calée : chez qui, les invités, qui amène quoi, l'historique et les fiches « chez moi ».
import { type Api, checkMember, type Ctx, forbidden, int, invalid, notFound, optInt, type Sql, text } from '../core.ts'
import { attendees, findSoiree, loadPolls, lockedSlot, type Poll, pollDto } from './polls.ts'

const MAX_ITEMS = 50
const MAX_BEDS = 20
const MAX_GUESTS = 9

/**
 * Parmi les présents, celui qui a reçu le moins récemment. Quelqu'un qui n'a jamais reçu passe avant tout
 * le monde ; à égalité, le plus petit identifiant.
 */
export function suggestHost(presentIds: number[], pastHostings: { date: string; hostId: number }[]): number | null {
  const lastHosted = new Map<number, string>()
  for (const { date, hostId } of pastHostings) {
    if (date > (lastHosted.get(hostId) ?? '')) lastHosted.set(hostId, date)
  }
  const last = (id: number) => lastHosted.get(id) ?? ''
  return presentIds.toSorted((a, b) => last(a).localeCompare(last(b)) || a - b)[0] ?? null
}

interface Item {
  id: number
  label: string
  memberId: number | null
  createdById: number
}

/** Ce qui entoure les soirées calées d'une liste de sondages. */
export async function loadSoirees(sql: Sql, pollIds: number[]) {
  const empty = pollIds.length === 0
  const guests = empty ? [] : await sql<{ pollId: number; memberId: number; count: number }[]>`
    select poll_id, member_id, count from fap.event_guests where poll_id = any(${pollIds}::int[]) order by member_id`
  const items = empty ? [] : await sql<(Item & { pollId: number })[]>`
    select id, poll_id, label, member_id, created_by_id from fap.event_items where poll_id = any(${pollIds}::int[]) order by id`
  const hostings = empty ? [] : await sql<{ pollId: number; hostId: number; date: string }[]>`
    select p.id as poll_id, p.host_id, s.date from fap.polls p join fap.poll_slots s on s.id = p.locked_slot_id
    where p.status = 'locked' and p.host_id is not null`

  return {
    guestsOf: (id: number) => guests.filter((g) => g.pollId === id).map(({ memberId, count }) => ({ memberId, count })),
    itemsOf: (id: number): Item[] =>
      items.filter((i) => i.pollId === id).map(({ id, label, memberId, createdById }) => ({ id, label, memberId, createdById })),
    /** Le tour de qui ? Seules les soirées passées des autres sondages comptent. */
    suggestedHost: (poll: Poll, today: string) =>
      poll.status !== 'locked'
        ? null
        : suggestHost(attendees(lockedSlot(poll)), hostings.filter((h) => h.pollId !== poll.id && h.date < today)),
  }
}

async function findItem({ sql, id }: Ctx, pollId: number): Promise<Item> {
  const [item] = await sql<Item[]>`
    select id, label, member_id, created_by_id from fap.event_items where id = ${id('itemId')} and poll_id = ${pollId}`
  if (!item) throw notFound()
  return item
}

export function mapSoiree(api: Api) {
  api.get('/places', ({ sql }) => sql`select member_id, name, address, beds, parking from fap.places order by member_id`)

  api.put('/places/mine', async ({ sql, me, body }) => {
    const [name, address, parking] = [text(body.name), text(body.address), text(body.parking)]
    const beds = optInt(body.beds)
    if (name.length < 1 || name.length > 60) throw invalid('Il faut un nom de 60 caractères au plus.')
    if (address.length > 200 || parking.length > 200) throw invalid('Adresse et parking : 200 caractères au plus.')
    if (beds === null || beds < 0 || beds > MAX_BEDS) throw invalid(`Les couchages vont de 0 à ${MAX_BEDS}.`)

    const [place] = await sql`
      insert into fap.places (member_id, name, address, beds, parking) values (${me.id}, ${name}, ${address}, ${beds}, ${parking})
      on conflict (member_id) do update
        set name = excluded.name, address = excluded.address, beds = excluded.beds, parking = excluded.parking
      returning member_id, name, address, beds, parking`
    return place
  })

  api.delete('/places/mine', async ({ sql, me }) => {
    await sql`delete from fap.places where member_id = ${me.id}`
  })

  api.put('/polls/:id/host', async (ctx) => {
    const poll = await findSoiree(ctx.sql, ctx.id())
    const hostId = optInt(ctx.body.memberId)
    await checkMember(ctx.sql, hostId)
    await ctx.sql`update fap.polls set host_id = ${hostId} where id = ${poll.id}`
    return pollDto(ctx, poll.id)
  })

  api.put('/polls/:id/guests', async (ctx) => {
    const { sql, me, body } = ctx
    const poll = await findSoiree(sql, ctx.id())
    const count = int(body.count)
    if (count < 0 || count > MAX_GUESTS) throw invalid(`Entre 0 et ${MAX_GUESTS} invités.`)

    if (count === 0) {
      await sql`delete from fap.event_guests where poll_id = ${poll.id} and member_id = ${me.id}`
    } else {
      await sql`
        insert into fap.event_guests (poll_id, member_id, count) values (${poll.id}, ${me.id}, ${count})
        on conflict (poll_id, member_id) do update set count = excluded.count`
    }
    return pollDto(ctx, poll.id)
  })

  api.post('/polls/:id/items', async (ctx) => {
    const { sql, me, body } = ctx
    const poll = await findSoiree(sql, ctx.id())
    const label = text(body.label)
    if (label.length < 1 || label.length > 80) throw invalid('Il faut un libellé de 80 caractères au plus.')

    const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from fap.event_items where poll_id = ${poll.id}`
    if (count >= MAX_ITEMS) throw invalid(`${MAX_ITEMS} lignes au plus par soirée.`)

    await sql`insert into fap.event_items (poll_id, label, created_by_id) values (${poll.id}, ${label}, ${me.id})`
    return pollDto(ctx, poll.id)
  })

  api.put('/polls/:id/items/:itemId', async (ctx) => {
    const poll = await findSoiree(ctx.sql, ctx.id())
    const item = await findItem(ctx, poll.id)
    const memberId = optInt(ctx.body.memberId)
    await checkMember(ctx.sql, memberId)
    await ctx.sql`update fap.event_items set member_id = ${memberId} where id = ${item.id}`
    return pollDto(ctx, poll.id)
  })

  api.delete('/polls/:id/items/:itemId', async (ctx) => {
    const poll = await findSoiree(ctx.sql, ctx.id())
    const item = await findItem(ctx, poll.id)
    if (!ctx.me.isAdmin && item.createdById !== ctx.me.id) throw forbidden()
    await ctx.sql`delete from fap.event_items where id = ${item.id}`
    return pollDto(ctx, poll.id)
  })

  /** Les soirées calées dont la date est passée, de la plus récente à la plus ancienne. */
  api.get('/events/history', async ({ sql, today }) => {
    const past = (await loadPolls(sql))
      .filter((p) => p.status === 'locked' && lockedSlot(p).date < today)
      .sort((a, b) => lockedSlot(b).date.localeCompare(lockedSlot(a).date) || b.id - a.id)
    const soirees = await loadSoirees(sql, past.map((p) => p.id))

    return past.map((poll) => {
      const slot = lockedSlot(poll)
      return {
        pollId: poll.id,
        title: poll.title,
        date: slot.date,
        part: slot.part,
        hostId: poll.hostId,
        attendeeIds: attendees(slot),
        guestCount: soirees.guestsOf(poll.id).reduce((sum, g) => sum + g.count, 0),
      }
    })
  })
}
