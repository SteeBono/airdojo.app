/** Chromium's optional installation prompt is captured before startup finishes. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let promptEvent: InstallPromptEvent | null = null
const listeners = new Set<() => void>()

function publish(next: InstallPromptEvent | null) {
  promptEvent = next
  listeners.forEach((listener) => listener())
}

if (typeof window !== 'undefined' && import.meta.env.PROD) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    publish(event as InstallPromptEvent)
  })
  window.addEventListener('appinstalled', () => publish(null))
}

export function subscribeInstallPrompt(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function canPromptInstall() {
  return promptEvent !== null
}

export async function promptInstall() {
  const event = promptEvent
  if (!event) return
  // The prompt must be invoked synchronously in the user activation handler.
  publish(null)
  await event.prompt()
  await event.userChoice
}
