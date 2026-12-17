import { Suspense, useCallback, useLayoutEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { requestGameplayRelease } from '@/input/gameplayInput'
import { readPracticeMode } from './practiceModes'
import { LoadingScreen } from '@/startup/LoadingScreen'
import { PRACTICE_SESSIONS } from './session/sessionRegistry'

/** The URL is the single source of truth. A mode change owns a new session lifecycle. */
export function PracticePage() {
  const [searchParams] = useSearchParams()
  const mode = readPracticeMode(searchParams)
  const ActiveSession = PRACTICE_SESSIONS[mode]
  const [ballCamera, setBallCamera] = useState(false)
  const toggleBallCamera = useCallback(() => setBallCamera((value) => !value), [])

  useLayoutEffect(() => {
    requestGameplayRelease()
  }, [mode])

  return (
    <Suspense
      key={mode}
      fallback={<LoadingScreen title="Loading training" detail="Loading the selected exercise." />}
    >
      <ActiveSession ballCamera={ballCamera} toggleBallCamera={toggleBallCamera} />
    </Suspense>
  )
}
