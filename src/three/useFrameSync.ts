import { combineInput } from '@/input/combinedInput'
import { filterGameplayInput } from '@/input/gameplayInput'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { gamepadManager, type GamepadSnapshot } from '@/input/gamepad'
import { keyboardManager } from '@/input/keyboardFallback'
import type { Bindings } from '@/input/bindings'

export function useFrameSync(
  bindings: Bindings,
  deadzone: number,
  onFrame: (snapshot: GamepadSnapshot, elapsedMs: number, inputReady: boolean) => void,

  priority = 0,
): RefObject<GamepadSnapshot> {
  const snapshotRef = useRef<GamepadSnapshot>(gamepadManager.getSnapshot())
  const onFrameRef = useRef(onFrame)
  useLayoutEffect(() => {
    onFrameRef.current = onFrame
  }, [onFrame])

  useEffect(() => {
    gamepadManager.configure(bindings, deadzone)
    keyboardManager.configure(bindings)
  }, [bindings, deadzone])

  useEffect(() => {
    gamepadManager.start()
    keyboardManager.start()
    return () => {
      gamepadManager.stop()
      keyboardManager.stop()
    }
  }, [])

  useFrame((state) => {
    const gamepad = gamepadManager.getSnapshot()
    const raw = combineInput(gamepad, keyboardManager.getSnapshot())
    const { snapshot, ready } = filterGameplayInput(raw)
    snapshotRef.current = snapshot
    onFrameRef.current(snapshot, state.clock.elapsedTime * 1000, ready)
  }, priority)

  return snapshotRef
}
