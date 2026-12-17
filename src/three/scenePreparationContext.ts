import { createContext } from 'react'

export interface ScenePreparationRequest {
  token: object
  onPrepared: (token: object) => void
}

export const ScenePreparationContext = createContext<ScenePreparationRequest | undefined>(undefined)
