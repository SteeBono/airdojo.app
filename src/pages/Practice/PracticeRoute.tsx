import { GameplayWarmup } from '@/startup/GameplayWarmup'
import { PracticePage } from './PracticePage'

export function PracticeRoute() {
  return (
    <GameplayWarmup>
      <PracticePage />
    </GameplayWarmup>
  )
}
