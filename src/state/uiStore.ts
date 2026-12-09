import { create } from 'zustand'

interface UIState {
  isPauseMenuOpen: boolean

  openPauseMenu: () => void
  closePauseMenu: () => void
  togglePauseMenu: () => void

  initAutoPause: () => () => void
}

export const useUIStore = create<UIState>((set, get) => ({
  isPauseMenuOpen: false,

  openPauseMenu: () => {
    set({ isPauseMenuOpen: true })
  },

  closePauseMenu: () => {
    set({ isPauseMenuOpen: false })
  },

  togglePauseMenu: () => {
    set((state) => ({
      isPauseMenuOpen: !state.isPauseMenuOpen,
    }))
  },

  initAutoPause: () => {
    const handleBlur = () => {
      get().openPauseMenu()
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        get().openPauseMenu()
      }
    }

    window.addEventListener('blur', handleBlur)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.removeEventListener('blur', handleBlur)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  },
}))
