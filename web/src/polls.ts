import type { Answer, Member, Poll, PollSlot } from './api'
import type { IconState } from './MemberIcon'

/** Une soirée se fait à partir de 3 membres présents. */
export const MIN_ATTENDEES = 3

const count = (slot: PollSlot, answer: Answer) => slot.votes.filter((v) => v.answer === answer).length

/** Présents : les « oui » et les « si besoin ». */
export const attendees = (slot: PollSlot) => count(slot, 'yes') + count(slot, 'maybe')

/** Même règle que l'API : le plus de « oui », puis de « si besoin », puis le plus proche. */
export function bestSlot(poll: Poll): PollSlot | undefined {
  return [...poll.slots].sort(
    (a, b) =>
      count(b, 'yes') - count(a, 'yes') ||
      count(b, 'maybe') - count(a, 'maybe') ||
      a.date.localeCompare(b.date) ||
      a.part.localeCompare(b.part),
  )[0]
}

export const lockedSlot = (poll: Poll) => poll.slots.find((slot) => slot.id === poll.lockedSlotId)

const ANSWER_STATE: Record<Answer, IconState> = { yes: 'on', maybe: 'maybe', no: 'off' }

export function voteState(slot: PollSlot, member: Member): IconState {
  const answer = slot.votes.find((v) => v.memberId === member.id)?.answer
  return answer ? ANSWER_STATE[answer] : 'unknown'
}
