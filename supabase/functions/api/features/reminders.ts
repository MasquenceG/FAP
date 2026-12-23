// Les envois du soir : relances des retardataires et rappels d'anniversaire. Déclenchés par pg_cron.
import { daysBetween, type Deps, lockWrites, parisDate, parisHour, type PushMessage, sendAll, type Sql } from '../core.ts'
import { nextBirthday } from './birthdays.ts'
import { loadPolls, missingMembers } from './polls.ts'
import { goingIds, hasOptions, loadTrips, type Stage } from './trips.ts'

const REMINDER_HOUR = 18
const WEEK_AHEAD = 7

type Outbox = { memberIds: number[]; message: PushMessage }[]

const STAGE_LABELS: Partial<Record<Stage, string>> = {
  dates: 'les dates',
  budget: 'le budget',
  destination: 'la destination',
  lodging: 'le logement',
}

interface Row {
  id: number
  name: string
  birthMonth: number | null
  birthDay: number | null
  lastRemindedOn: string | null
  birthdayWeekNotifiedFor: string | null
  birthdayDayNotifiedFor: string | null
}

const loadMembers = (sql: Sql) =>
  sql<Row[]>`
    select id, name, birth_month, birth_day, last_reminded_on, birthday_week_notified_for, birthday_day_notified_for
    from fap.members order by id`

/** Relance qui n'a pas répondu à un sondage ou voté à l'étape d'un voyage : une fois par jour et par membre, au plus. */
async function lateMembers(sql: Sql, members: Row[], today: string): Promise<Outbox> {
  // Le jour où un sondage ou une étape s'ouvre, on vient de l'annoncer : on ne relance qu'à partir du lendemain.
  const polls = (await loadPolls(sql)).filter((p) =>
    p.status === 'open' && p.slots.at(-1)!.date >= today && parisDate(p.createdAt) < today
  )
  const trips = (await loadTrips(sql))
    .filter((t) => t.status === 'planning' && hasOptions(t.stage) && parisDate(t.stageOpenedAt) < today)
    .map((trip) => ({ trip, options: trip.options.filter((o) => o.stage === trip.stage) }))
    .filter(({ options }) => options.length > 0)

  const outbox: Outbox = []
  for (const { id, lastRemindedOn } of members) {
    if (lastRemindedOn !== null && lastRemindedOn >= today) continue
    const pending = polls.filter((p) => missingMembers(p, [id]).length > 0)
    const late = trips
      .filter(({ trip, options }) => goingIds(trip).includes(id) && options.every((o) => !o.voterIds.includes(id)))
      .map(({ trip }) => trip)
    const total = pending.length + late.length
    if (total === 0) continue

    const message = total > 1
      ? { body: pending.length === total ? `Tu as ${total} sondages sans réponse.` : `Tu as ${total} choses en attente.`, url: '/' }
      : pending.length === 1
      ? { body: `Tu n'as pas répondu au sondage « ${pending[0].title} ».`, url: `/sondages/${pending[0].id}` }
      : { body: `Tu n'as rien approuvé pour ${STAGE_LABELS[late[0].stage]} de « ${late[0].title} ».`, url: `/voyages/${late[0].id}` }

    await sql`update fap.members set last_reminded_on = ${today} where id = ${id}`
    outbox.push({ memberIds: [id], message: { title: "On t'attend", ...message } })
  }
  return outbox
}

/** Prévient les autres une semaine avant puis le jour même, une fois chacun, hors limite des relances. */
async function birthdays(sql: Sql, members: Row[], today: string): Promise<Outbox> {
  const outbox: Outbox = []
  for (const member of members) {
    if (member.birthMonth === null || member.birthDay === null) continue
    const date = nextBirthday(member.birthMonth, member.birthDay, today)
    const days = daysBetween(today, date)

    let body: string
    if (days === WEEK_AHEAD && member.birthdayWeekNotifiedFor !== date) {
      await sql`update fap.members set birthday_week_notified_for = ${date} where id = ${member.id}`
      body = `L'anniversaire de ${member.name}, c'est dans une semaine`
    } else if (days === 0 && member.birthdayDayNotifiedFor !== date) {
      await sql`update fap.members set birthday_day_notified_for = ${date} where id = ${member.id}`
      body = `C'est l'anniversaire de ${member.name} aujourd'hui`
    } else {
      continue
    }
    outbox.push({
      memberIds: members.map((m) => m.id).filter((id) => id !== member.id),
      message: { title: 'Anniversaire', body, url: '/groupe/anniversaires' },
    })
  }
  return outbox
}

/** Rien avant 18 h à Paris. On note l'envoi avant d'envoyer : mieux vaut une relance perdue que deux. */
export async function runReminders(deps: Deps): Promise<{ reminded: number; birthdays: number }> {
  const now = deps.now()
  if (parisHour(now) < REMINDER_HOUR) return { reminded: 0, birthdays: 0 }

  const today = parisDate(now)
  const [late, parties] = await deps.sql.begin(async (sql) => {
    await lockWrites(sql)
    const members = await loadMembers(sql)
    return [await lateMembers(sql, members, today), await birthdays(sql, members, today)]
  })
  await sendAll(deps, [...late, ...parties])
  return { reminded: late.length, birthdays: parties.length }
}
