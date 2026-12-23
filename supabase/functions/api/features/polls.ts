// Les sondages de date, et tout ce qu'on affiche d'eux.
import {
  type Api, conflict, type Ctx, date, forbidden, HttpError, inTwoYears, int, invalid, type Member, memberIds, notFound,
  objects, oneOf, optOneOf, type Sql, text,
} from '../core.ts'
import { type DayPart, slotLabel } from '../fr.ts'
import { loadAvailability, PARTS } from './availability.ts'
import { loadSoirees } from './soiree.ts'

export type Answer = 'yes' | 'maybe' | 'no'

export interface PollSlot {
  id: number
  date: string
  part: DayPart
  votes: { memberId: number; answer: Answer }[]
}

export interface Poll {
  id: number
  title: string
  createdById: number
  createdAt: Date
  status: 'open' | 'locked' | 'cancelled'
  lockedSlotId: number | null
  hostId: number | null
  /** Triés par date puis par moment de la journée. */
  slots: PollSlot[]
}

const MAX_SLOTS = 8

// --- Règles ---

/** Une soirée se fait à partir de 3 membres (les invités ne comptent pas). */
export const MIN_ATTENDEES = 3

/** Présents sur un créneau : les « oui » et les « si besoin ». */
export const attendees = (slot: PollSlot) => slot.votes.filter((v) => v.answer !== 'no').map((v) => v.memberId)

export const canLock = (slot: PollSlot) => attendees(slot).length >= MIN_ATTENDEES

const count = (slot: PollSlot, answer: Answer) => slot.votes.filter((v) => v.answer === answer).length

/** Le meilleur créneau : le plus de « oui », puis le plus de « si besoin », puis le plus proche. */
export const bestSlot = (slots: PollSlot[]) =>
  slots.toSorted((a, b) =>
    count(b, 'yes') - count(a, 'yes') ||
    count(b, 'maybe') - count(a, 'maybe') ||
    a.date.localeCompare(b.date) ||
    a.part.localeCompare(b.part)
  )[0]

/** Membres qui n'ont pas encore répondu à tous les créneaux. */
export const missingMembers = (poll: Pick<Poll, 'slots'>, ids: number[]) =>
  ids.filter((id) => poll.slots.some((s) => s.votes.every((v) => v.memberId !== id)))

export const canManage = (poll: Poll, member: Member) => member.isAdmin || poll.createdById === member.id

export const lockedSlot = (poll: Poll) => poll.slots.find((s) => s.id === poll.lockedSlotId)!

// --- Lecture ---

export async function loadPolls(sql: Sql, ids?: number[]): Promise<Poll[]> {
  return await sql<Poll[]>`
    select p.id, p.title, p.created_by_id, p.created_at, p.status, p.locked_slot_id, p.host_id, (
      select json_agg(json_build_object('id', s.id, 'date', s.date, 'part', s.part, 'votes', (
        select coalesce(json_agg(json_build_object('memberId', v.member_id, 'answer', v.answer) order by v.member_id), '[]')
        from fap.votes v where v.slot_id = s.id
      )) order by s.date, s.part)
      from fap.poll_slots s where s.poll_id = p.id
    ) as slots
    from fap.polls p
    where p.status <> 'cancelled' and ${ids === undefined} or p.id = any(${ids ?? []}::int[])
    order by p.id`
}

export async function findPoll(sql: Sql, id: number): Promise<Poll> {
  const [poll] = await loadPolls(sql, [id])
  if (!poll) throw notFound()
  return poll
}

export async function toDtos({ sql, me, today }: Ctx, polls: Poll[]) {
  if (polls.length === 0) return []
  const ids = await memberIds(sql)
  const dates = polls.flatMap((p) => p.slots.map((s) => s.date)).sort()
  const statusOf = await loadAvailability(sql, dates[0], dates.at(-1)!)
  const soirees = await loadSoirees(sql, polls.filter((p) => p.status === 'locked').map((p) => p.id))

  return polls.map((poll) => ({
    id: poll.id,
    title: poll.title,
    status: poll.status,
    createdById: poll.createdById,
    lockedSlotId: poll.lockedSlotId,
    slots: poll.slots.map((s) => ({ ...s, myAvailability: statusOf(me.id, s.date, s.part) })),
    missingMemberIds: missingMembers(poll, ids),
    canManage: canManage(poll, me),
    createdAtUtc: poll.createdAt,
    hostId: poll.hostId,
    suggestedHostId: soirees.suggestedHost(poll, today),
    guests: soirees.guestsOf(poll.id),
    items: soirees.itemsOf(poll.id),
  }))
}

/** Le sondage tel qu'il est maintenant en base. */
export const pollDto = async (ctx: Ctx, id: number) => (await toDtos(ctx, [await findPoll(ctx.sql, id)]))[0]

// --- Écriture ---

/** Cale la date et prévient tout le monde sauf celui qui vient d'agir. */
async function lock({ sql, me, notify }: Ctx, poll: Poll, slot: PollSlot, ids: number[]) {
  await sql`update fap.polls set status = 'locked', locked_slot_id = ${slot.id} where id = ${poll.id}`
  notify(ids.filter((id) => id !== me.id), {
    title: `C'est calé : ${poll.title}`,
    body: slotLabel(slot.date, slot.part),
    url: `/sondages/${poll.id}`,
  })
}

const closed = () => conflict('Ce sondage est clos.')

export function mapPolls(api: Api) {
  /** Les sondages en cours et les dates calées à venir, du plus proche au plus lointain. */
  api.get('/polls', async (ctx) => {
    const when = (p: Poll) => p.status === 'locked' ? lockedSlot(p).date : p.slots[0].date
    const upcoming = (await loadPolls(ctx.sql))
      .filter((p) => p.status === 'locked' ? lockedSlot(p).date >= ctx.today : p.slots.at(-1)!.date >= ctx.today)
      .sort((a, b) => when(a).localeCompare(when(b)))
    return toDtos(ctx, upcoming)
  })

  api.get('/polls/:id', (ctx) => pollDto(ctx, ctx.id()))

  api.post('/polls', async (ctx) => {
    const { sql, me, now, today, body } = ctx
    const title = text(body.title)
    if (title.length < 1 || title.length > 60) throw invalid('Il faut un titre de 60 caractères au plus.')

    const wanted = new Map(objects(body.slots).map((s) => {
      const slot = { date: date(s.date), part: oneOf(s.part, PARTS) }
      return [`${slot.date} ${slot.part}`, slot]
    }))
    const slots = [...wanted.values()]
    if (slots.length < 1 || slots.length > MAX_SLOTS || slots.some((s) => s.date < today || s.date > inTwoYears(today))) {
      throw invalid(`Il faut entre 1 et ${MAX_SLOTS} créneaux à venir.`)
    }

    const [{ id }] = await sql<{ id: number }[]>`
      insert into fap.polls (title, created_by_id, created_at) values (${title}, ${me.id}, ${now}) returning id`
    for (const slot of slots) {
      await sql`insert into fap.poll_slots (poll_id, date, part) values (${id}, ${slot.date}, ${slot.part})`
    }

    ctx.notify((await memberIds(sql)).filter((m) => m !== me.id), {
      title: `Nouveau sondage : ${title}`,
      body: `${me.name} propose ${slots.length} créneau${slots.length > 1 ? 'x' : ''}. À toi de voter.`,
      url: `/sondages/${id}`,
    })
    return pollDto(ctx, id)
  }, { status: 201 })

  api.put('/polls/:id/votes', async (ctx) => {
    const { sql, me, body } = ctx
    const before = await findPoll(sql, ctx.id())
    if (before.status !== 'open') throw closed()

    const votes = objects(body.votes).map((v) => ({
      slotId: int(v.slotId),
      answer: optOneOf(v.answer, ['yes', 'maybe', 'no'] as const),
    }))
    if (votes.length === 0 || votes.some((v) => before.slots.every((s) => s.id !== v.slotId))) {
      throw invalid('Créneaux inconnus dans ce sondage.')
    }

    for (const { slotId, answer } of votes) {
      if (answer === null) {
        await sql`delete from fap.votes where slot_id = ${slotId} and member_id = ${me.id}`
      } else {
        await sql`
          insert into fap.votes (slot_id, member_id, answer) values (${slotId}, ${me.id}, ${answer})
          on conflict (slot_id, member_id) do update set answer = excluded.answer`
      }
    }

    // Dès que tout le monde a répondu, le meilleur créneau est retenu s'il réunit assez de monde.
    const poll = await findPoll(sql, before.id)
    const ids = await memberIds(sql)
    const best = bestSlot(poll.slots)
    if (missingMembers(poll, ids).length === 0 && canLock(best)) await lock(ctx, poll, best, ids)
    return pollDto(ctx, poll.id)
  })

  /** Le créateur ou l'admin peut caler une date sans attendre les retardataires. */
  api.post('/polls/:id/lock', async (ctx) => {
    const poll = await findPoll(ctx.sql, ctx.id())
    if (!canManage(poll, ctx.me)) throw forbidden()
    if (poll.status !== 'open') throw closed()

    const slotId = int(ctx.body.slotId)
    const slot = poll.slots.find((s) => s.id === slotId)
    if (!slot || !canLock(slot)) throw invalid(`Il faut au moins ${MIN_ATTENDEES} présents sur ce créneau.`)

    await lock(ctx, poll, slot, await memberIds(ctx.sql))
    return pollDto(ctx, poll.id)
  })

  api.delete('/polls/:id', async (ctx) => {
    const poll = await findPoll(ctx.sql, ctx.id())
    if (!canManage(poll, ctx.me)) throw forbidden()
    await ctx.sql`update fap.polls set status = 'cancelled' where id = ${poll.id}`
  })
}

/** Une soirée est un sondage calé : 404 s'il n'existe pas, 409 s'il n'est pas calé. */
export async function findSoiree(sql: Sql, id: number): Promise<Poll> {
  const poll = await findPoll(sql, id)
  if (poll.status !== 'locked') throw new HttpError(409, "La date n'est pas encore calée.")
  return poll
}
