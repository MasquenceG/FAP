import { Link } from './router'

/** Le lien de retour et le grand titre en minuscules des écrans de l'onglet Groupe. */
export function GroupHeader({ title }: { title: string }) {
  return (
    <section className="hello">
      <Link to="/groupe" className="muted">
        ← Le groupe
      </Link>
      <h2 className="headline">{title}</h2>
    </section>
  )
}
