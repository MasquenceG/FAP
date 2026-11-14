import { Arrow } from '../Arrow'
import { Link } from '../router'

/** L'onglet Groupe : la porte d'entrée de ce qui n'est pas une date. */
export function GroupePage() {
  return (
    <>
      <section className="hello">
        <h2 className="headline">la bande, quoi.</h2>
        <p className="muted">Ton chez-toi et les souvenirs de soirées.</p>
      </section>

      <Link to="/groupe/chez-moi" className="todo">
        <span className="todo__label">Mon chez-moi</span>
        <Arrow />
      </Link>
      <Link to="/groupe/soirees" className="todo">
        <span className="todo__label">Les soirées passées</span>
        <Arrow />
      </Link>
    </>
  )
}
