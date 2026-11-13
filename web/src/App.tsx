import { useEffect, useState } from 'react'
import { api, UnauthorizedError, type Member, type MemberLink } from './api'
import { MemberIcon } from './MemberIcon'
import { forgetKey, loadKey } from './session'

type State =
  | { status: 'loading' }
  | { status: 'no-key' }
  | { status: 'bad-key' }
  | { status: 'error' }
  | { status: 'ready'; me: Member; members: Member[]; links: MemberLink[] }

async function load(): Promise<State> {
  const key = loadKey()
  if (!key) return { status: 'no-key' }
  try {
    const [me, members] = await Promise.all([api.me(key), api.members(key)])
    const links = me.isAdmin ? await api.links(key) : []
    return { status: 'ready', me, members, links }
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      forgetKey()
      return { status: 'bad-key' }
    }
    return { status: 'error' }
  }
}

export function App() {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    const refresh = () =>
      load().then((next) => {
        if (!cancelled) setState(next)
      })
    refresh()
    // Ouvrir son lien perso alors que l'appli est déjà affichée ne recharge pas la page :
    // seul le fragment change.
    window.addEventListener('hashchange', refresh)
    return () => {
      cancelled = true
      window.removeEventListener('hashchange', refresh)
    }
  }, [])

  return (
    <main className="app">
      <header className="app__header">
        <img src="/logo.svg" alt="" className="app__logo" />
        <h1>FAP</h1>
      </header>
      {state.status === 'loading' && <p className="muted">Ça charge…</p>}
      {state.status === 'no-key' && (
        <Notice title="Il te faut ton lien perso">
          Ici on n'entre pas avec un mot de passe. Demande ton lien à Masquence et ouvre-le sur ce téléphone.
        </Notice>
      )}
      {state.status === 'bad-key' && (
        <Notice title="Ce lien ne marche plus">Demande un nouveau lien à Masquence.</Notice>
      )}
      {state.status === 'error' && (
        <Notice title="Le serveur boude">Réessaie dans un instant.</Notice>
      )}
      {state.status === 'ready' && <Home {...state} />}
    </main>
  )
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      <p className="muted">{children}</p>
    </section>
  )
}

function Home({ me, members, links }: { me: Member; members: Member[]; links: MemberLink[] }) {
  return (
    <>
      <section className="hello">
        <MemberIcon icon={me.icon} name={me.name} size="lg" />
        <div>
          <p className="muted">Salut</p>
          <h2>{me.name}</h2>
        </div>
      </section>

      <section className="card">
        <h3>À toi de jouer</h3>
        <p className="muted">Rien à faire pour l'instant. Les sondages de date arrivent bientôt.</p>
      </section>

      <section className="card">
        <h3>La FAP</h3>
        <ul className="roster">
          {members.map((member) => (
            <li key={member.id}>
              <MemberIcon icon={member.icon} name={member.name} />
              <span>{member.name}</span>
            </li>
          ))}
        </ul>
      </section>

      {links.length > 0 && <Links links={links} />}
    </>
  )
}

function Links({ links }: { links: MemberLink[] }) {
  const [copied, setCopied] = useState<string | null>(null)

  async function copy(link: MemberLink) {
    await navigator.clipboard.writeText(link.link)
    setCopied(link.name)
  }

  return (
    <section className="card">
      <h3>Liens persos</h3>
      <p className="muted">Visible par toi seul. Envoie à chacun le sien, en privé.</p>
      <ul className="links">
        {links.map((link) => (
          <li key={link.name}>
            <MemberIcon icon={link.icon} name={link.name} />
            <span>{link.name}</span>
            <button type="button" onClick={() => copy(link)}>
              {copied === link.name ? 'Copié' : 'Copier'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
