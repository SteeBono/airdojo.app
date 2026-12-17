import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { GameButton } from '@/ui/components/GameButton'
import { canPromptInstall, promptInstall, subscribeInstallPrompt } from './installPrompt'

type UpdateReply = { ok: boolean; error?: string }

function requestUpdate(worker: ServiceWorker): Promise<UpdateReply> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel()
    const timeout = window.setTimeout(() => {
      channel.port1.close()
      reject(new Error('Update did not respond. Close other AirDojo windows and reopen the game.'))
    }, 10_000)
    channel.port1.onmessage = (event: MessageEvent<UpdateReply>) => {
      window.clearTimeout(timeout)
      channel.port1.close()
      resolve(event.data)
    }
    try {
      worker.postMessage(
        {
          type: 'AIRDOJO_ACTIVATE_UPDATE',
          route: window.location.pathname.replace(/\/+$/, '') || '/',
        },
        [channel.port2],
      )
    } catch (error) {
      window.clearTimeout(timeout)
      channel.port1.close()
      reject(error)
    }
  })
}

/** Update only from the main menu, never while a training session is active. */
export function GameUpdates() {
  const installAvailable = useSyncExternalStore(
    subscribeInstallPrompt,
    canPromptInstall,
    () => false,
  )
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)
  const [message, setMessage] = useState('')
  const [updating, setUpdating] = useState(false)
  const activationRequested = useRef(false)
  const updateDialog = useRef<HTMLDialogElement>(null)
  const supported = import.meta.env.PROD && 'serviceWorker' in navigator

  useEffect(() => {
    if (!supported) return
    let alive = true
    let registration: ServiceWorkerRegistration | undefined
    let observed: ServiceWorker | null = null
    const serviceWorker = navigator.serviceWorker
    const refresh = () => {
      if (!alive || !registration) return
      setWaiting(serviceWorker.controller ? registration.waiting : null)
      const installing = registration.installing
      if (observed !== installing) {
        observed?.removeEventListener('statechange', refresh)
        observed = installing
        observed?.addEventListener('statechange', refresh)
      }
    }
    const controllerChanged = () => {
      if (activationRequested.current) window.location.reload()
      else refresh()
    }
    const check = () => {
      if (document.visibilityState === 'visible') void registration?.update().catch(() => undefined)
    }
    serviceWorker.addEventListener('controllerchange', controllerChanged)
    document.addEventListener('visibilitychange', check)
    const interval = window.setInterval(check, 60_000)
    void serviceWorker
      .getRegistration('/')
      .then((current) => {
        if (!alive || !current) return
        registration = current
        registration.addEventListener('updatefound', refresh)
        refresh()
        check()
      })
      .catch(() => undefined)
    return () => {
      alive = false
      registration?.removeEventListener('updatefound', refresh)
      observed?.removeEventListener('statechange', refresh)
      serviceWorker.removeEventListener('controllerchange', controllerChanged)
      document.removeEventListener('visibilitychange', check)
      window.clearInterval(interval)
    }
  }, [supported])

  const apply = async () => {
    if (!waiting || activationRequested.current) return
    try {
      updateDialog.current?.showModal()
      activationRequested.current = true
      setUpdating(true)
      setMessage('Installing update…')
      const reply = await requestUpdate(waiting)
      if (!reply.ok) throw new Error(reply.error ?? 'Could not activate update.')
      // controllerchange will reload. A slow activation is not a reason to clear data.
      setMessage('Update accepted. AirDojo will restart when it is active.')
    } catch (error) {
      activationRequested.current = false
      setUpdating(false)
      updateDialog.current?.close()
      setMessage(error instanceof Error ? error.message : 'Could not activate update.')
    }
  }

  if (!supported && !installAvailable) return null
  return (
    <>
      {installAvailable && (
        <GameButton
          onClick={() => {
            void promptInstall().catch(() =>
              setMessage('Use the browser install option to install AirDojo.'),
            )
          }}
        >
          Install AirDojo
        </GameButton>
      )}
      {waiting && (
        <div className="game-platform-update">
          <p className="game-eyebrow">Update available</p>
          <GameButton variant="primary" disabled={updating} onClick={() => void apply()}>
            {updating ? 'Updating…' : 'Update & restart'}
          </GameButton>
        </div>
      )}
      {message && !updating && (
        <p role="status" className="game-platform-message">
          {message}
        </p>
      )}
      <dialog
        ref={updateDialog}
        className="game-platform-dialog"
        aria-labelledby="platform-update-title"
        onCancel={(event) => event.preventDefault()}
      >
        <p className="game-eyebrow">AirDojo / Update</p>
        <h2 id="platform-update-title">Updating AirDojo</h2>
        <p role="status">{message}</p>
        <p className="game-platform-message">
          If the game does not restart, close this window and open AirDojo again.
        </p>
      </dialog>
    </>
  )
}
