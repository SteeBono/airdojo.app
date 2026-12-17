import { GameplayWarmup } from '@/startup/GameplayWarmup'
import { MultiVehiclePlaygroundPage } from './MultiVehiclePlaygroundPage'

export function DevRoute() {
  return (
    <GameplayWarmup>
      <MultiVehiclePlaygroundPage />
    </GameplayWarmup>
  )
}
