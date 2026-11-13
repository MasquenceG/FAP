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

export class UnauthorizedError extends Error {}

// Vide en dev (le serveur Vite relaie /api), URL de l'API en production.
const BASE_URL = import.meta.env.VITE_API_URL ?? ''

async function get<T>(path: string, key: string): Promise<T> {
  const response = await fetch(`${BASE_URL}/api${path}`, { headers: { 'X-Fap-Key': key } })
  if (response.status === 401) throw new UnauthorizedError()
  if (!response.ok) throw new Error(`L'API a répondu ${response.status}`)
  return response.json() as Promise<T>
}

export const api = {
  me: (key: string) => get<Member>('/me', key),
  members: (key: string) => get<Member[]>('/members', key),
  links: (key: string) => get<MemberLink[]>('/admin/links', key),
}
