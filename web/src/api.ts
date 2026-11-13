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
  overridden: boolean
}

export interface CalendarSlot extends SlotRef {
  statuses: SlotStatus[]
}

export interface Weekend {
  friday: string
  slots: CalendarSlot[]
}

/** Habitudes d'un membre ; `null` = pas encore renseigné. */
export interface Recurring {
  friEvening: boolean | null
  satDay: boolean | null
  satEvening: boolean | null
}

export interface PollSlot extends SlotRef {
  id: number
  votes: { memberId: number; answer: Answer }[]
  myAvailability: Availability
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
    recurring: () => get<Recurring>('/recurring'),
    setRecurring: (recurring: Recurring) => request<Recurring>(key, 'PUT', '/recurring', recurring),
    setAvailability: (items: (SlotRef & { status: Availability })[]) =>
      request<void>(key, 'PUT', '/availability', { items }),

    polls: () => get<Poll[]>('/polls'),
    poll: (id: number) => get<Poll>(`/polls/${id}`),
    createPoll: (title: string, slots: SlotRef[]) => request<Poll>(key, 'POST', '/polls', { title, slots }),
    vote: (pollId: number, slotId: number, answer: Answer) =>
      request<Poll>(key, 'PUT', `/polls/${pollId}/votes`, { votes: [{ slotId, answer }] }),
    lockPoll: (pollId: number, slotId: number) => request<Poll>(key, 'POST', `/polls/${pollId}/lock`, { slotId }),
    cancelPoll: (pollId: number) => request<void>(key, 'DELETE', `/polls/${pollId}`),

    pushKey: () => get<{ publicKey: string }>('/push/key').then((k) => k.publicKey),
    subscribePush: (subscription: PushSubscriptionJSON) => request<void>(key, 'POST', '/push/subscriptions', subscription),
  }
}

export type Api = ReturnType<typeof createApi>
