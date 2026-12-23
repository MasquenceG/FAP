// L'appli est servie sous un sous-dossier par GitHub Pages (`/FAP/`), à la racine en dev ou derrière un domaine
// perso. Partout ailleurs dans le code, un chemin commence par `/` et ignore ce préfixe.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

/** Le chemin à mettre dans une adresse, préfixe compris. */
export const withBase = (path: string) => BASE + path

/** L'adresse complète d'un chemin, à donner à quelqu'un. */
export const absoluteUrl = (path: string) => window.location.origin + withBase(path)

/** Le chemin affiché, sans le préfixe. */
export function currentPath(): string {
  const { pathname } = window.location
  return pathname.startsWith(`${BASE}/`) ? pathname.slice(BASE.length) : '/'
}
