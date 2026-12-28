import { useEffect, useId, useRef, useState } from 'react'
import { FILTERS, type ArenaShot, type Difficulty } from '@/physics/arenaVariations'
import { move } from '@/ui/navigation/menuFocus'
import { launchSpeed, orderShots } from './shotOrder'
import './shotList.css'

interface Props {
  title: string
  shots: ArenaShot[]
  selected: ArenaShot
  done: ReadonlySet<number>
  level: Difficulty
  onSelect: (shot: ArenaShot, level: Difficulty) => void
  onClose: () => void
}

export function ShotList({ title, shots, selected, done, level, onSelect, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const [filter, setFilter] = useState(level)
  const visible = orderShots(shots, filter, false)
  const filters = FILTERS.filter((item) => item !== 'Wide' || shots.some((shot) => shot.wide))
  useEffect(() => {
    const root = dialog.current!
    root.showModal()
    const current = root.querySelector<HTMLButtonElement>('[aria-current=true]')
    current?.focus()
    current?.scrollIntoView({ block: 'center' })
    return () => root.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      data-pad-dialog
      className="shot-picker"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(event) => {
        const direction = (
          { ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' } as const
        )[event.key as 'ArrowDown' | 'ArrowUp' | 'ArrowLeft' | 'ArrowRight']
        if (direction) {
          event.preventDefault()
          move(event.currentTarget, direction, false)
        }
      }}
    >
      <header>
        <div>
          <p className="game-eyebrow">
            Shot list · {done.size} / {shots.length} complete
          </p>
          <h2 id={heading}>{title}</h2>
        </div>
        <button type="button" data-pad-cancel onClick={onClose}>
          Close
        </button>
      </header>
      <div className="shot-filters" role="group" aria-label="Shot filters">
        {filters.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={item === filter}
            onClick={() => {
              setFilter(item)
              dialog.current?.querySelector('.shot-rows')?.scrollTo(0, 0)
            }}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="shot-rows" data-pad-scroll>
        {visible.map((shot) => (
          <button
            key={shot.number}
            type="button"
            aria-current={shot === selected}
            aria-label={
              'Shot ' +
              shot.number +
              ', ' +
              shot.name +
              ', ' +
              shot.level +
              (done.has(shot.number) ? ', completed' : '')
            }
            onClick={() => onSelect(shot, filter)}
          >
            <span className="shot-number">#{String(shot.number).padStart(2, '0')}</span>
            <span>
              <strong>{shot.name}</strong>
              <small>
                {shot.level}
                {shot === selected ? ' · Current' : ''}
              </small>
            </span>
            <span>{launchSpeed(shot)} km/h</span>
            <span className="shot-check" data-complete={done.has(shot.number)}>
              {done.has(shot.number) ? '✓' : ''}
            </span>
          </button>
        ))}
      </div>
      <p>
        {filter === 'Wide'
          ? 'Wide angles only. Pick a shot to train from the flanks.'
          : 'Pick a shot to train this selection. All includes the original shots.'}
      </p>
    </dialog>
  )
}
