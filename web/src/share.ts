import type { Poll } from './api'
import { absoluteUrl, withBase } from './base'
import { slotLabel } from './dates'
import { lockedSlot } from './polls'

const PARAM = 'sondage'

/**
 * Le lien à partager pointe sur l'accueil, la seule page que GitHub Pages sert sans code 404 : Messenger ignore
 * les autres et n'en ferait pas d'aperçu. `openSharedPoll` rejoint ensuite le sondage.
 */
export const shareUrl = (pollId: number) => absoluteUrl(`/?${PARAM}=${pollId}`)

/** Ce que l'aperçu ne peut pas dire : de quel sondage il s'agit. */
export function shareText(poll: Poll): string {
  const locked = lockedSlot(poll)
  if (poll.status === 'cancelled') return `${poll.title} : sondage annulé.`
  return locked ? `${poll.title} : c'est calé, ${slotLabel(locked)}.` : `${poll.title} : on vote.`
}

/** À appeler au démarrage, avant le premier rendu. */
export function openSharedPoll() {
  const id = new URLSearchParams(window.location.search).get(PARAM)
  if (id && /^\d+$/.test(id)) history.replaceState(null, '', withBase(`/sondages/${id}`) + window.location.hash)
}
