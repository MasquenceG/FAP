// Les étapes d'un voyage : options, votes d'approbation et clôture.
import { type Api, bool, conflict, type Ctx, forbidden, invalid, notFound, optDate, optInt, text, weekday } from '../core.ts'
import { weekLabel } from '../fr.ts'
import {
  checkGoing, findTrip, goingIds, hasOptions, isHttpsUrl, MAX_AMOUNT, mostApproved, STAGES, type Trip, tripClosed, tripDto,
  type TripOption,
} from './trips.ts'

const MAX_OPTIONS = 20

type NewOption = Pick<TripOption, 'label' | 'weekStart' | 'amount' | 'url' | 'note'>

/**
 * L'option de l'étape en cours. Chaque étape lit ce qui la concerne et ignore le reste : une semaine (dates), des
 * euros par personne (budget), un libellé (destination, logement) ; le lien ne sert qu'au logement.
 */
function readOption({ stage }: Trip, { body, today }: Ctx): NewOption {
  const label = text(body.label)
  const note = text(body.note) || null
  if (label.length > 80 || (note?.length ?? 0) > 200) throw invalid('Libellé : 80 caractères au plus, note : 200.')
  const option: NewOption = { label, note, weekStart: null, amount: null, url: null }

  if (stage === 'dates') {
    const week = optDate(body.weekStart)
    if (week === null || weekday(week) !== 6 || week < today) throw invalid('Une semaine à venir, qui commence un samedi.')
    return { ...option, weekStart: week, label: label || weekLabel(week) }
  }

  const amount = optInt(body.amount)
  if (stage === 'budget') {
    if (amount === null || amount <= 0 || amount > MAX_AMOUNT) throw invalid('Un budget en euros par personne.')
    return { ...option, amount, label: label || `${amount} € par personne` }
  }

  if (label === '') throw invalid('Il faut un nom.')
  if (amount !== null && (amount < 0 || amount > MAX_AMOUNT)) throw invalid('Un montant en euros.')
  const url = stage === 'lodging' ? text(body.url) || null : null
  if (url !== null && !isHttpsUrl(url)) throw invalid('Un lien en https, de 300 caractères au plus.')
  return { ...option, amount, url }
}

async function findOption(ctx: Ctx) {
  const trip = await findTrip(ctx.sql, ctx.id())
  const option = trip.options.find((o) => o.id === ctx.id('optionId'))
  if (!option) throw notFound()
  return { trip, option }
}

/** On ne touche qu'aux options de l'étape en cours. */
function checkCurrent(trip: Trip, option: TripOption) {
  if (trip.status !== 'planning' || option.stage !== trip.stage) throw tripClosed()
}

/** Écrit la décision de l'étape sur le voyage et la dit en une phrase. */
async function decide({ sql }: Ctx, trip: Trip, option: TripOption): Promise<string> {
  switch (option.stage) {
    case 'dates':
      await sql`update fap.trips set week_start = ${option.weekStart} where id = ${trip.id}`
      return `Dates : ${weekLabel(option.weekStart!)}.`
    case 'budget':
      await sql`update fap.trips set budget_per_person = ${option.amount} where id = ${trip.id}`
      return `Budget : ${option.amount} € par personne.`
    case 'destination':
      await sql`update fap.trips set destination = ${option.label} where id = ${trip.id}`
      return `Destination : ${option.label}.`
    default:
      await sql`update fap.trips set chosen_lodging_id = ${option.id} where id = ${trip.id}`
      return `Logement : ${option.label}.`
  }
}

export function mapTripStages(api: Api) {
  api.post('/trips/:id/options', async (ctx) => {
    const { sql, me } = ctx
    const trip = await findTrip(sql, ctx.id())
    if (trip.status !== 'planning') throw tripClosed()
    if (!hasOptions(trip.stage)) throw conflict("Cette étape n'a pas d'options.")
    checkGoing(trip, me.id)

    const { label, weekStart, amount, url, note } = readOption(trip, ctx)
    const inStage = trip.options.filter((o) => o.stage === trip.stage)
    if (inStage.length >= MAX_OPTIONS) throw invalid(`${MAX_OPTIONS} options au plus par étape.`)
    if (weekStart !== null && inStage.some((o) => o.weekStart === weekStart)) throw conflict('Cette semaine est déjà proposée.')

    await sql`
      insert into fap.trip_options (trip_id, stage, label, created_by_id, week_start, amount, url, note)
      values (${trip.id}, ${trip.stage}, ${label}, ${me.id}, ${weekStart}, ${amount}, ${url}, ${note})`
    return tripDto(ctx, trip.id)
  })

  api.put('/trips/:id/options/:optionId/vote', async (ctx) => {
    const { sql, me, body } = ctx
    const { trip, option } = await findOption(ctx)
    checkCurrent(trip, option)
    checkGoing(trip, me.id)

    if (bool(body.approve)) {
      await sql`insert into fap.trip_votes (option_id, member_id) values (${option.id}, ${me.id}) on conflict do nothing`
    } else {
      await sql`delete from fap.trip_votes where option_id = ${option.id} and member_id = ${me.id}`
    }
    return tripDto(ctx, trip.id)
  })

  api.delete('/trips/:id/options/:optionId', async (ctx) => {
    const { trip, option } = await findOption(ctx)
    if (!ctx.me.isAdmin && option.createdById !== ctx.me.id) throw forbidden()
    checkCurrent(trip, option)
    await ctx.sql`delete from fap.trip_options where id = ${option.id}`
    return tripDto(ctx, trip.id)
  })

  /** Retient une option (à défaut, la plus approuvée) et ouvre l'étape suivante. */
  api.post('/trips/:id/close-stage', async (ctx) => {
    const { sql, me, now, body } = ctx
    const trip = await findTrip(sql, ctx.id())
    if (trip.status !== 'planning') throw tripClosed()

    let decision: string
    if (hasOptions(trip.stage)) {
      const inStage = trip.options.filter((o) => o.stage === trip.stage)
      const optionId = optInt(body.optionId)
      const chosen = optionId === null ? mostApproved(inStage, goingIds(trip)) : inStage.find((o) => o.id === optionId)
      if (!chosen) throw invalid(optionId === null ? 'Aucune option à retenir.' : "Cette option n'est pas de l'étape en cours.")
      decision = await decide(ctx, trip, chosen)
    } else {
      decision = trip.stage === 'transport' ? 'Le transport est réglé.' : 'Tout est prêt, bon voyage !'
    }

    if (trip.stage === 'checklist') {
      await sql`update fap.trips set status = 'ready' where id = ${trip.id}`
    } else {
      const next = STAGES[STAGES.indexOf(trip.stage) + 1]
      await sql`update fap.trips set stage = ${next}, stage_opened_at = ${now} where id = ${trip.id}`
    }

    ctx.notify(goingIds(trip).filter((id) => id !== me.id), {
      title: `${trip.title} : c'est décidé`,
      body: decision,
      url: `/voyages/${trip.id}`,
    })
    return tripDto(ctx, trip.id)
  }, { admin: true })
}
