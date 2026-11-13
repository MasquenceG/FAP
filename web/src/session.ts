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
