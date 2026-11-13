import { useEffect, useState } from 'react'
import { enablePush, getInstallPrompt, isInstalled, isIos, syncPush, type PushState } from '../device'
import { personalLink } from '../session'
import { useSession } from '../session-context'

/** Invite à installer l'appli tant qu'elle tourne dans un onglet. */
export function InstallCard() {
  const { key } = useSession()
  const [copied, setCopied] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  if (isInstalled() || dismissed) return null

  if (isIos()) {
    // Sur iPhone, l'appli installée repart de zéro : il faut emporter son lien avec soi.
    return (
      <section className="card">
        <h3>Installe l'appli sur ton iPhone</h3>
        <p className="muted">C'est ce qui permet de recevoir les notifications.</p>
        <ol className="steps">
          <li>
            Copie ton lien perso.
            <button
              type="button"
              className="button button--small"
              onClick={async () => {
                await navigator.clipboard.writeText(personalLink(key))
                setCopied(true)
              }}
            >
              {copied ? 'Copié' : 'Copier mon lien'}
            </button>
          </li>
          <li>Dans Safari, touche le bouton Partager, puis « Sur l'écran d'accueil ».</li>
          <li>Ouvre FAP depuis l'écran d'accueil et colle ton lien.</li>
        </ol>
      </section>
    )
  }

  const prompt = getInstallPrompt()
  if (!prompt) return null

  return (
    <section className="card">
      <h3>Installe l'appli</h3>
      <p className="muted">Elle s'ouvre comme une vraie appli, depuis ton écran d'accueil.</p>
      <button
        type="button"
        className="button button--primary"
        onClick={async () => {
          await prompt.prompt()
          setDismissed(true)
        }}
      >
        Installer
      </button>
    </section>
  )
}

/** Propose d'activer les notifications sur cet appareil. */
export function NotificationsCard() {
  const { api } = useSession()
  const [state, setState] = useState<PushState>('unavailable')

  useEffect(() => {
    let cancelled = false
    syncPush(api).then(
      (next) => {
        if (!cancelled) setState(next)
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [api])

  if (state === 'unavailable' || state === 'on') return null

  return (
    <section className="card">
      <h3>Notifications</h3>
      {state === 'blocked' ? (
        <p className="muted">Elles sont bloquées pour ce site. Réautorise-les dans les réglages de ton navigateur.</p>
      ) : (
        <>
          <p className="muted">Un nouveau sondage, une date calée, une relance si tu traînes. Rien d'autre.</p>
          <button
            type="button"
            className="button button--primary"
            onClick={() => enablePush(api).then(setState, () => setState('off'))}
          >
            Activer les notifications
          </button>
        </>
      )}
    </section>
  )
}
