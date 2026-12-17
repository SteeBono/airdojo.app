export const OVERLAY_CARD = 'pointer-events-auto game-training-card game-dark-controls'

/** Ball Cam remains shared between Arena and Kickoff while the Practice route is mounted. */
export interface SessionEntryProps {
  ballCamera: boolean
  toggleBallCamera: () => void
}
