import { Arrow } from '../Arrow'
import { Link } from '../router'

const ENTRIES = [
  { to: '/groupe/commandements', label: 'Les commandements' },
  { to: '/groupe/anniversaires', label: 'Les anniversaires' },
  { to: '/groupe/cagnottes', label: 'Les cagnottes' },
  { to: '/groupe/roue', label: 'La roue' },
  { to: '/groupe/awards', label: 'Les FAP Awards' },
  { to: '/groupe/chez-moi', label: 'Mon chez-moi' },
  { to: '/groupe/soirees', label: 'Les soirées passées' },
]

/** L'onglet Groupe : la porte d'entrée de ce qui n'est pas une date. */
export function GroupePage() {
  return (
    <>
      <section className="hello">
        <h2 className="headline">la bande, quoi.</h2>
        <p className="muted">Les règles, les fêtes, les cadeaux, et les souvenirs de soirées.</p>
      </section>

      {ENTRIES.map((entry) => (
        <Link key={entry.to} to={entry.to} className="todo">
          <span className="todo__label">{entry.label}</span>
          <Arrow />
        </Link>
      ))}
    </>
  )
}
