import type { SkiLevel, Trip, TripKind, TripOption, TripStage } from './api'

/** Les étapes d'un voyage, dans l'ordre. */
export const STAGES: { stage: TripStage; label: string }[] = [
  { stage: 'dates', label: 'Dates' },
  { stage: 'budget', label: 'Budget' },
  { stage: 'destination', label: 'Destination' },
  { stage: 'lodging', label: 'Logement' },
  { stage: 'transport', label: 'Transport' },
  { stage: 'checklist', label: 'Checklist' },
]

export const stageIndex = (stage: TripStage) => STAGES.findIndex((s) => s.stage === stage)

/** Les quatre premières étapes passent par des options et un vote d'approbation. */
export const hasOptions = (stage: TripStage) => stageIndex(stage) <= stageIndex('lodging')

/** Un voyage se fait à partir de 4 membres. */
export const MIN_GOERS = 4

export const KIND_LABEL: Record<TripKind, string> = { summer: 'Été', ski: 'Ski' }

export const SKI_LEVELS: { level: SkiLevel; label: string }[] = [
  { level: 'beginner', label: 'Débutant' },
  { level: 'intermediate', label: 'Moyen' },
  { level: 'advanced', label: 'Confirmé' },
  { level: 'expert', label: 'Expert' },
]

/** Les options de l'étape en cours. */
export const currentOptions = (trip: Trip): TripOption[] => trip.options.filter((o) => o.stage === trip.stage)

/** Un voyage en cours qui attend mon vote : je pars, il y a de quoi voter, et je n'ai rien approuvé. */
export function needsMyVote(trip: Trip, meId: number): boolean {
  if (trip.status !== 'planning' || !hasOptions(trip.stage)) return false
  if (!trip.members.some((m) => m.memberId === meId && m.going)) return false
  const options = currentOptions(trip)
  return options.length > 0 && options.every((o) => !o.approvedBy.includes(meId))
}

/** « dans 12 jours », « demain », « c'est parti » : le compte à rebours dit comme à l'oral. */
export function countdown(daysLeft: number): string {
  if (daysLeft > 1) return `dans ${daysLeft} jours`
  if (daysLeft === 1) return 'demain'
  if (daysLeft === 0) return "aujourd'hui"
  return 'en cours ou passé'
}

/** Passe une action de l'API : le voyage à jour revient, ou l'erreur s'affiche. */
export type TripUpdate = (action: Promise<Trip>) => Promise<void>
