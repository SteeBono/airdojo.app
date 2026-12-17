export const MOVEMENT_SETTINGS = {
  basePath: '/audio/movement',
  volume: 0.75,
  sounds: {
    jump: {
      files: ['jump-1.wav', 'jump-2.wav', 'jump-3.wav'],
      volume: 0.8,
    },
    doubleJump: {
      files: ['double-jump-1.wav', 'double-jump-2.wav', 'double-jump-3.wav'],
      volume: 0.9,
    },

    dodge: {
      files: ['dodge.wav'],
      volume: 1,
    },
  },
} as const
