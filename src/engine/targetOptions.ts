import type { TargetDirection } from '@/engine/types'

export interface TargetOption {
  label: string
  target: TargetDirection
}

/** Shared cardinal targets for Learn and the Air Roll trainer. */
export const TARGET_OPTIONS: TargetOption[] = [
  {
    label: 'Up',
    target: {
      kind: 'world-space',
      vector: [0, 1, 0],
    },
  },
  {
    label: 'Down',
    target: {
      kind: 'world-space',
      vector: [0, -1, 0],
    },
  },
  {
    label: 'Left',
    target: {
      kind: 'world-space',
      vector: [-1, 0, 0],
    },
  },
  {
    label: 'Right',
    target: {
      kind: 'world-space',
      vector: [1, 0, 0],
    },
  },
]
