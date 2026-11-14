import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { createApi, UnauthorizedError } from './api'
import { MemberIcon } from './MemberIcon'
import { AnniversairesPage } from './pages/Anniversaires'
import { AwardsPage } from './pages/Awards'
import { CagnottesPage } from './pages/Cagnottes'
import { ChezMoiPage } from './pages/ChezMoi'
import { CommandementsPage } from './pages/Commandements'
import { DisposPage } from './pages/Dispos'
import { GroupePage } from './pages/Groupe'
import { HomePage } from './pages/Home'
import { NewPollPage } from './pages/NewPoll'
import { PastEventsPage } from './pages/PastEvents'
import { PollPage } from './pages/PollPage'
import { RouePage } from './pages/Roue'
import { SemainesPage } from './pages/Semaines'
import { TripPage } from './pages/TripPage'
import { VoyagesPage } from './pages/Voyages'
import { Link, usePath } from './router'
import { forgetKey, loadKey, saveKeyFromText } from './session'
import { SessionContext, type Session } from './session-context'

type State =
  | { status: 'loading' }
  | { status: 'no-key' }
  | { status: 'bad-key' }
  | { status: 'error' }
  | { status: 'ready'; session: Session }

async function load(): Promise<State> {
  const key = loadKey()
  if (!key) return { status: 'no-key' }
  const api = createApi(key)
  try {
    const [me, members] = await Promise.all([api.me(), api.members()])
    return { status: 'ready', session: { key, me, members, api } }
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
  // Incrémenté quand une clé vient d'être collée à la main, pour relancer l'identification.
  const [attempt, setAttempt] = useState(0)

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
  }, [attempt])

  return (
    <div className="app">
      <header className="app__header">
        <h1 className="wordmark">fap.</h1>
        {state.status === 'ready' && (
          <MemberIcon icon={state.session.me.icon} name={state.session.me.name} size="lg" />
        )}
      </header>
      {state.status === 'loading' && <p className="muted">Ça charge…</p>}
      {state.status === 'no-key' && (
        <>
          <Notice title="il te faut ton lien perso.">
            Ici on n'entre pas avec un mot de passe. Demande ton lien à Masquence et ouvre-le sur ce téléphone.
          </Notice>
          <PasteLink onSaved={() => setAttempt((n) => n + 1)} />
        </>
      )}
      {state.status === 'bad-key' && (
        <>
          <Notice title="ce lien ne marche plus.">Demande un nouveau lien à Masquence.</Notice>
          <PasteLink onSaved={() => setAttempt((n) => n + 1)} />
        </>
      )}
      {state.status === 'error' && <Notice title="le serveur boude.">Réessaie dans un instant.</Notice>}
      {state.status === 'ready' && (
        <SessionContext.Provider value={state.session}>
          <Screens />
        </SessionContext.Provider>
      )}
    </div>
  )
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="hello">
      <h2 className="headline">{title}</h2>
      <p className="muted">{children}</p>
    </section>
  )
}

/** Pour l'appli installée sur iPhone, qui ne peut pas recevoir le lien : on le colle. */
function PasteLink({ onSaved }: { onSaved: () => void }) {
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (saveKeyFromText(text)) onSaved()
    else setInvalid(true)
  }

  return (
    <form className="card" onSubmit={submit}>
      <label className="field">
        <span>Tu as déjà ton lien ? Colle-le ici.</span>
        <input
          value={text}
          placeholder="https://…/#k=…"
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(event) => {
            setText(event.target.value)
            setInvalid(false)
          }}
        />
      </label>
      {invalid && <p className="error">Ça ne ressemble pas à un lien perso.</p>}
      <button type="submit" className="button button--primary" disabled={text.trim() === ''}>
        Entrer
      </button>
    </form>
  )
}

function Screens() {
  const path = usePath()
  const pollId = /^\/sondages\/(\d+)$/.exec(path)?.[1]
  const tripId = /^\/voyages\/(\d+)$/.exec(path)?.[1]

  return (
    <>
      <main className="screen">
        {path === '/dispos' ? (
          <DisposPage />
        ) : path === '/voyages' ? (
          <VoyagesPage />
        ) : path === '/voyages/semaines' ? (
          <SemainesPage />
        ) : tripId ? (
          <TripPage key={tripId} id={Number(tripId)} />
        ) : path === '/groupe' ? (
          <GroupePage />
        ) : path === '/groupe/commandements' ? (
          <CommandementsPage />
        ) : path === '/groupe/anniversaires' ? (
          <AnniversairesPage />
        ) : path === '/groupe/cagnottes' ? (
          <CagnottesPage />
        ) : path === '/groupe/roue' ? (
          <RouePage />
        ) : path === '/groupe/awards' ? (
          <AwardsPage />
        ) : path === '/groupe/chez-moi' ? (
          <ChezMoiPage />
        ) : path === '/groupe/soirees' ? (
          <PastEventsPage />
        ) : path === '/sondages/nouveau' ? (
          <NewPollPage />
        ) : pollId ? (
          <PollPage key={pollId} id={Number(pollId)} />
        ) : (
          <HomePage />
        )}
      </main>
      <nav className="tabs">
        <Tab to="/" active={path === '/' || path === '/sondages/nouveau' || Boolean(pollId)} label="Accueil">
          <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z" />
        </Tab>
        <Tab to="/dispos" active={path === '/dispos'} label="Dispos">
          <path d="M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4" />
        </Tab>
        <Tab to="/voyages" active={path.startsWith('/voyages')} label="Voyages">
          <path d="M3 17l18-6-6 9-3-4-4 2-2-4z" />
        </Tab>
        <Tab to="/groupe" active={path.startsWith('/groupe')} label="Groupe">
          <path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19a6 6 0 0 1 12 0M16 6a3 3 0 0 1 0 5.5M18 14a6 6 0 0 1 3 5" />
        </Tab>
      </nav>
    </>
  )
}

function Tab({ to, active, label, children }: { to: string; active: boolean; label: string; children: ReactNode }) {
  return (
    <Link to={to} className={active ? 'tab tab--active' : 'tab'} label={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {children}
      </svg>
      {active && <span>{label}</span>}
    </Link>
  )
}
