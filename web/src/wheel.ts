// Géométrie et tirage de la roue de décision. Les angles sont en degrés, mesurés dans le sens des aiguilles
// d'une montre à partir du haut : la flèche est fixe en haut, c'est la roue qui tourne.

export const MAX_CHOICES = 12
export const MIN_CHOICES = 2
export const MAX_LABEL = 40

/** Un entier tiré au hasard dans [0, count), sans biais : on rejette les tirages de la queue qui fausseraient le modulo. */
export function drawIndex(count: number): number {
  const range = 0x1_0000_0000
  const limit = range - (range % count)
  const buffer = new Uint32Array(1)
  do {
    crypto.getRandomValues(buffer)
  } while (buffer[0] >= limit)
  return buffer[0] % count
}

/** Un réel dans [0, 1), tiré de la même source. */
export function drawUnit(): number {
  const buffer = new Uint32Array(1)
  crypto.getRandomValues(buffer)
  return buffer[0] / 0x1_0000_0000
}

/** L'angle du milieu de la part `index`, sur la roue au repos. */
export const sliceCenter = (index: number, count: number) => ((index + 0.5) * 360) / count

/**
 * La rotation finale de la roue pour que la part `index` s'arrête sous la flèche, après `turns` tours complets
 * au moins en plus de la rotation actuelle. `spread` (de -1 à 1) décale le point d'arrêt dans la part, sans jamais
 * atteindre son bord, pour que la roue ne s'arrête pas toujours au milieu.
 */
export function finalRotation(current: number, index: number, count: number, turns: number, spread: number): number {
  const half = 180 / count
  const target = sliceCenter(index, count) + spread * half * 0.8
  const base = current - (((current % 360) + 360) % 360)
  // Sous la flèche on lit l'angle -rotation de la roue : pour y amener `target`, il faut tourner de -target.
  const landing = (((-target % 360) + 360) % 360)
  return base + turns * 360 + landing
}

const point = (cx: number, cy: number, radius: number, angle: number) => {
  const radians = (angle * Math.PI) / 180
  return { x: cx + radius * Math.sin(radians), y: cy - radius * Math.cos(radians) }
}

/** Le tracé SVG d'une part : un secteur de cercle. */
export function slicePath(cx: number, cy: number, radius: number, index: number, count: number): string {
  const from = point(cx, cy, radius, (index * 360) / count)
  const to = point(cx, cy, radius, ((index + 1) * 360) / count)
  const large = 360 / count > 180 ? 1 : 0
  const f = (n: number) => n.toFixed(2)
  return `M${f(cx)} ${f(cy)} L${f(from.x)} ${f(from.y)} A${f(radius)} ${f(radius)} 0 ${large} 1 ${f(to.x)} ${f(to.y)} Z`
}

/** Où poser le libellé d'une part, sur son rayon médian. */
export const labelPoint = (cx: number, cy: number, radius: number, index: number, count: number) =>
  point(cx, cy, radius, sliceCenter(index, count))

/**
 * La couleur d'une part (0 à 3) : quatre teintes en alternance. Avec un nombre de parts qui laisse la dernière
 * à côté de la première de même teinte, on la change.
 */
export function sliceTone(index: number, count: number): number {
  const tone = index % 4
  return index === count - 1 && tone === 0 && count > 1 ? 2 : tone
}
