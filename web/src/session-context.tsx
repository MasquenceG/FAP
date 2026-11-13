import { createContext, useContext } from 'react'
import type { Api, Member } from './api'

export interface Session {
  /** Clé du lien personnel du membre connecté. */
  key: string
  me: Member
  members: Member[]
  api: Api
}

export const SessionContext = createContext<Session | null>(null)

export function useSession(): Session {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession doit être utilisé une fois le membre identifié')
  return session
}
