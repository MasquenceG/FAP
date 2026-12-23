import { absoluteUrl } from './base'

const STORAGE_KEY = 'fap.key'

/**
 * Le lien personnel porte la clé dans le fragment (`/#k=...`). On la range dans le stockage
 * local puis on nettoie l'URL, pour qu'elle ne traîne ni dans l'historique ni dans un partage.
 */
export function loadKey(): string | null {
  const fromLink = new URLSearchParams(window.location.hash.slice(1)).get('k')
  if (fromLink) {
    localStorage.setItem(STORAGE_KEY, fromLink)
    history.replaceState(null, '', window.location.pathname + window.location.search)
    return fromLink
  }
  return localStorage.getItem(STORAGE_KEY)
}

export function forgetKey(): void {
  localStorage.removeItem(STORAGE_KEY)
}

/**
 * Enregistre une clé collée à la main : le lien complet ou la clé seule. Sert sur iPhone, où
 * l'appli installée ne partage pas le stockage de Safari et ne peut pas recevoir le lien.
 */
export function saveKeyFromText(text: string): boolean {
  const trimmed = text.trim()
  const key = /#k=([\w-]+)/.exec(trimmed)?.[1] ?? (/^[\w-]{20,}$/.test(trimmed) ? trimmed : null)
  if (!key) return false
  localStorage.setItem(STORAGE_KEY, key)
  return true
}

export const personalLink = (key: string) => absoluteUrl(`/#k=${key}`)
