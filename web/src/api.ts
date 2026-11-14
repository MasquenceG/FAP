export interface Member {
  id: number
  name: string
  icon: string
  isAdmin: boolean
}

export interface MemberLink {
  name: string
  icon: string
  link: string
}

export type Availability = 'unknown' | 'free' | 'busy'
export type DayPart = 'day' | 'evening'
export type Answer = 'yes' | 'maybe' | 'no'

export interface SlotRef {
  date: string
  part: DayPart
}

export interface SlotStatus {
  memberId: number
  status: Availability
}

export interface CalendarSlot extends SlotRef {
  statuses: SlotStatus[]
}

export interface Weekend {
  friday: string
  slots: CalendarSlot[]
}

export interface PollSlot extends SlotRef {
  id: number
  votes: { memberId: number; answer: Answer }[]
  myAvailability: Availability
}

/** La fiche « chez moi » d'un membre. */
export interface Place {
  memberId: number
  name: string
  address: string
  /** Couchages en plus du lit de l'hôte. */
  beds: number
  parking: string
  notes: string
}

export type PlaceForm = Omit<Place, 'memberId'>

export interface EventItem {
  id: number
  label: string
  memberId: number | null
  createdById: number
}

export interface HistoryEvent {
  pollId: number
  title: string
  date: string
  part: DayPart
  hostId: number | null
  attendeeIds: number[]
  guestCount: number
}

export interface Poll {
  id: number
  title: string
  status: 'open' | 'locked' | 'cancelled'
  createdById: number
  lockedSlotId: number | null
  slots: PollSlot[]
  missingMemberIds: number[]
  canManage: boolean
  createdAtUtc: string
  /** Lien public à partager : Messenger en tire un aperçu, puis il renvoie vers l'appli. */
  shareUrl: string
  /** Chez qui ça se passe, une fois la date calée. */
  hostId: number | null
  /** Celui qui a reçu le moins récemment parmi les présents. */
  suggestedHostId: number | null
  guests: { memberId: number; count: number }[]
  items: EventItem[]
}

export class UnauthorizedError extends Error {}

// Vide en dev (le serveur Vite relaie /api), URL de l'API en production.
const BASE_URL = import.meta.env.VITE_API_URL ?? ''

async function request<T>(key: string, method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${BASE_URL}/api${path}`, {
    method,
    headers: { 'X-Fap-Key': key, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (response.status === 401) throw new UnauthorizedError()
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as { error?: string } | null
    throw new Error(problem?.error ?? `L'API a répondu ${response.status}`)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}

export function createApi(key: string) {
  const get = <T>(path: string) => request<T>(key, 'GET', path)
  return {
    me: () => get<Member>('/me'),
    members: () => get<Member[]>('/members'),
    links: () => get<MemberLink[]>('/admin/links'),

    calendar: (weeks: number) => get<{ weekends: Weekend[] }>(`/calendar?weeks=${weeks}`).then((c) => c.weekends),
    setAvailability: (items: (SlotRef & { status: Availability })[]) =>
      request<void>(key, 'PUT', '/availability', { items }),

    polls: () => get<Poll[]>('/polls'),
    poll: (id: number) => get<Poll>(`/polls/${id}`),
    createPoll: (title: string, slots: SlotRef[]) => request<Poll>(key, 'POST', '/polls', { title, slots }),
    vote: (pollId: number, slotId: number, answer: Answer) =>
      request<Poll>(key, 'PUT', `/polls/${pollId}/votes`, { votes: [{ slotId, answer }] }),
    lockPoll: (pollId: number, slotId: number) => request<Poll>(key, 'POST', `/polls/${pollId}/lock`, { slotId }),
    cancelPoll: (pollId: number) => request<void>(key, 'DELETE', `/polls/${pollId}`),

    setHost: (pollId: number, memberId: number | null) => request<Poll>(key, 'PUT', `/polls/${pollId}/host`, { memberId }),
    setGuests: (pollId: number, count: number) => request<Poll>(key, 'PUT', `/polls/${pollId}/guests`, { count }),
    addItem: (pollId: number, label: string) => request<Poll>(key, 'POST', `/polls/${pollId}/items`, { label }),
    assignItem: (pollId: number, itemId: number, memberId: number | null) =>
      request<Poll>(key, 'PUT', `/polls/${pollId}/items/${itemId}`, { memberId }),
    deleteItem: (pollId: number, itemId: number) => request<Poll>(key, 'DELETE', `/polls/${pollId}/items/${itemId}`),

    places: () => get<Place[]>('/places'),
    savePlace: (place: PlaceForm) => request<Place>(key, 'PUT', '/places/mine', place),
    deletePlace: () => request<void>(key, 'DELETE', '/places/mine'),
    history: () => get<HistoryEvent[]>('/events/history'),

    pushKey: () => get<{ publicKey: string }>('/push/key').then((k) => k.publicKey),
    subscribePush: (subscription: PushSubscriptionJSON) => request<void>(key, 'POST', '/push/subscriptions', subscription),
  }
}

export type Api = ReturnType<typeof createApi>
