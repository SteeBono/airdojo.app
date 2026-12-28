import { useSettingsStore } from '@/state/settingsStore'
import { peekVehicleAudioContext } from './VehicleAudioContext'

const buffers = new WeakMap<AudioContext, AudioBuffer>()

// A short pitched thump with a low-pass noise tail. Reuse a single mono buffer.
function explosionBuffer(ctx: AudioContext) {
  const cached = buffers.get(ctx)
  if (cached) return cached
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.85), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let rumble = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / ctx.sampleRate
    const noise = Math.random() * 2 - 1
    rumble += 0.08 * (noise - rumble)
    const phase = 2 * Math.PI * (46 * t + 4.8 * (1 - Math.exp(-26 * t)))
    const attack = Math.min(1, t * 500)
    const tail = Math.min(1, (0.85 - t) * 30)
    data[i] =
      attack *
      tail *
      (0.42 * Math.sin(phase) * Math.exp(-8 * t) +
        0.29 * noise * Math.exp(-32 * t) +
        0.85 * rumble * Math.exp(-5 * t))
  }
  buffers.set(ctx, buffer)
  return buffer
}

export function playGoalExplosion() {
  const ctx = peekVehicleAudioContext()
  const { masterVolume, movementVolume } = useSettingsStore.getState().audioSettings
  if (!ctx || ctx.state !== 'running' || !masterVolume || !movementVolume) return
  const source = ctx.createBufferSource()
  const gain = ctx.createGain()
  source.buffer = explosionBuffer(ctx)
  gain.gain.value = masterVolume * movementVolume * 0.55
  source.connect(gain).connect(ctx.destination)
  const disconnect = () => {
    source.onended = null
    source.disconnect()
    gain.disconnect()
  }
  source.onended = disconnect
  source.start()
  return () => {
    if (source.onended) {
      source.stop()
      disconnect()
    }
  }
}
