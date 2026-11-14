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

export type WeekStatus = 'possible' | 'impossible' | 'booked'

export interface Week {
  /** Le samedi qui ouvre la semaine. */
  weekStart: string
  /** Un statut par membre, `null` tant qu'il n'a rien dit. */
  statuses: { memberId: number; status: WeekStatus | null }[]
}

export type TripKind = 'summer' | 'ski'
export type TripStatus = 'planning' | 'ready' | 'done' | 'cancelled'
export type TripStage = 'dates' | 'budget' | 'destination' | 'lodging' | 'transport' | 'checklist'
export type SkiLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert'

export interface TripMember {
  memberId: number
  going: boolean
  guestCount: number
  skiLevel: SkiLevel | null
  needsRental: boolean
  needsPass: boolean
}

export interface TripOption {
  id: number
  stage: TripStage
  label: string
  createdById: number
  weekStart: string | null
  amount: number | null
  url: string | null
  note: string | null
  /** Ceux qui partent et qui approuvent. */
  approvedBy: number[]
  /** Pour un logement : prix total divisé par ceux qui partent, invités compris. */
  pricePerPerson: number | null
}

export interface TripCar {
  id: number
  driverId: number
  seats: number
  passengerIds: number[]
  seatsTaken: number
  seatsLeft: number
}

export interface TripTask {
  id: number
  label: string
  assigneeId: number | null
  dueDate: string | null
  done: boolean
}

export interface SuggestedWeek {
  weekStart: string
  holdingIds: number[]
  missingIds: number[]
  bookedCount: number
}

export interface Trip {
  id: number
  title: string
  kind: TripKind
  status: TripStatus
  stage: TripStage
  createdAtUtc: string
  weekStart: string | null
  budgetPerPerson: number | null
  destination: string | null
  chosenLodgingId: number | null
  finalCost: number | null
  albumUrl: string | null
  daysLeft: number | null
  belowMinimum: boolean
  peopleCount: number
  members: TripMember[]
  options: TripOption[]
  suggestedWeeks: SuggestedWeek[]
  cars: TripCar[]
  withoutCarIds: number[]
  tasks: TripTask[]
}

export interface NewTripOption {
  label?: string
  weekStart?: string
  amount?: number
  url?: string
  note?: string
}

export interface TripMeForm {
  going: boolean
  guestCount: number
  skiLevel: SkiLevel | null
  needsRental: boolean
  needsPass: boolean
}

export interface TripTaskForm {
  label: string
  assigneeId: number | null
  dueDate: string | null
  done: boolean
}

export interface Rule {
  id: number
  text: string
  position: number
}

export interface Proposal {
  id: number
  /** La règle que la proposition remplacerait ; `null` pour une nouvelle règle. */
  ruleId: number | null
  text: string
  authorId: number
  createdAtUtc: string
  opinions: { memberId: number; inFavor: boolean }[]
}

export interface Rules {
  rules: Rule[]
  proposals: Proposal[]
}

export interface Birthday {
  memberId: number
  month: number
  day: number
  daysUntil: number
}

export interface Gift {
  id: number
  forMemberId: number
  title: string
  buyerId: number
  amount: number
  /** La part de chacun des trois qui remboursent, en euros. */
  share: number
  createdAtUtc: string
  closed: boolean
  shares: { memberId: number; paid: boolean }[]
}

export interface AwardCategory {
  id: number
  title: string
  proposedById: number
  myVote: number | null
  voterCount: number
  /** Présent seulement une fois l'année close. */
  result: { winnerIds: number[]; tally: { nomineeId: number; votes: number }[] } | null
}

export interface Awards {
  year: number
  closed: boolean
  categories: AwardCategory[]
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

    weeks: (count = 26) => get<Week[]>(`/weeks?count=${count}`),
    setWeeks: (items: { weekStart: string; status: WeekStatus | null }[]) => request<void>(key, 'PUT', '/weeks', { items }),

    trips: () => get<Trip[]>('/trips'),
    trip: (id: number) => get<Trip>(`/trips/${id}`),
    createTrip: (title: string, kind: TripKind) => request<Trip>(key, 'POST', '/trips', { title, kind }),
    setMyTrip: (id: number, form: TripMeForm) => request<Trip>(key, 'PUT', `/trips/${id}/me`, form),
    cancelTrip: (id: number) => request<Trip>(key, 'POST', `/trips/${id}/cancel`, {}),
    archiveTrip: (id: number, finalCost: number | null, albumUrl: string) =>
      request<Trip>(key, 'POST', `/trips/${id}/archive`, { finalCost, albumUrl }),
    addOption: (id: number, option: NewTripOption) => request<Trip>(key, 'POST', `/trips/${id}/options`, option),
    voteOption: (id: number, optionId: number, approve: boolean) =>
      request<Trip>(key, 'PUT', `/trips/${id}/options/${optionId}/vote`, { approve }),
    deleteOption: (id: number, optionId: number) => request<Trip>(key, 'DELETE', `/trips/${id}/options/${optionId}`),
    closeStage: (id: number, optionId?: number) => request<Trip>(key, 'POST', `/trips/${id}/close-stage`, { optionId: optionId ?? null }),
    addCar: (id: number, seats: number) => request<Trip>(key, 'POST', `/trips/${id}/cars`, { seats }),
    deleteCar: (id: number, carId: number) => request<Trip>(key, 'DELETE', `/trips/${id}/cars/${carId}`),
    seat: (id: number, carId: number, isIn: boolean) => request<Trip>(key, 'PUT', `/trips/${id}/cars/${carId}/seat`, { in: isIn }),
    addTask: (id: number, task: TripTaskForm) => request<Trip>(key, 'POST', `/trips/${id}/tasks`, task),
    updateTask: (id: number, taskId: number, task: TripTaskForm) => request<Trip>(key, 'PUT', `/trips/${id}/tasks/${taskId}`, task),
    deleteTask: (id: number, taskId: number) => request<Trip>(key, 'DELETE', `/trips/${id}/tasks/${taskId}`),

    rules: () => get<Rules>('/rules'),
    propose: (text: string, ruleId: number | null) => request<Rules>(key, 'POST', '/rules/proposals', { ruleId, text }),
    giveOpinion: (id: number, inFavor: boolean | null) => request<Rules>(key, 'PUT', `/rules/proposals/${id}/opinion`, { inFavor }),
    acceptProposal: (id: number) => request<Rules>(key, 'POST', `/rules/proposals/${id}/accept`, {}),
    rejectProposal: (id: number) => request<Rules>(key, 'POST', `/rules/proposals/${id}/reject`, {}),
    withdrawProposal: (id: number) => request<Rules>(key, 'DELETE', `/rules/proposals/${id}`),
    deleteRule: (id: number) => request<Rules>(key, 'DELETE', `/rules/${id}`),

    birthdays: () => get<Birthday[]>('/birthdays'),
    setBirthday: (month: number | null, day: number | null) => request<void>(key, 'PUT', '/me/birthday', { month, day }),

    gifts: () => get<Gift[]>('/gifts'),
    createGift: (forMemberId: number, title: string, amount: number) => request<Gift>(key, 'POST', '/gifts', { forMemberId, title, amount }),
    setShare: (id: number, memberId: number, paid: boolean) => request<Gift>(key, 'PUT', `/gifts/${id}/shares/${memberId}`, { paid }),
    closeGift: (id: number) => request<Gift>(key, 'POST', `/gifts/${id}/close`, {}),
    deleteGift: (id: number) => request<void>(key, 'DELETE', `/gifts/${id}`),

    awards: (year?: number) => get<Awards>(year === undefined ? '/awards' : `/awards?year=${year}`),
    awardYears: () => get<number[]>('/awards/years'),
    addCategory: (title: string) => request<Awards>(key, 'POST', '/awards/categories', { title }),
    deleteCategory: (id: number) => request<Awards>(key, 'DELETE', `/awards/categories/${id}`),
    voteCategory: (id: number, nomineeId: number | null) => request<Awards>(key, 'PUT', `/awards/categories/${id}/vote`, { nomineeId }),
    closeAwards: (year: number) => request<Awards>(key, 'POST', '/awards/close', { year }),

    pushKey: () => get<{ publicKey: string }>('/push/key').then((k) => k.publicKey),
    subscribePush: (subscription: PushSubscriptionJSON) => request<void>(key, 'POST', '/push/subscriptions', subscription),
  }
}

export type Api = ReturnType<typeof createApi>
