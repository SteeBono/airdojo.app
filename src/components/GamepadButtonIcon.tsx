import { getControllerType } from '@/input/controllerType'

type FaceButton = 'south' | 'east' | 'west' | 'north'

interface GamepadButtonIconProps {
  controllerId: string | null
  button?: FaceButton
  className?: string
}

const BUTTON_STYLES = {
  playstation: {
    south: { label: 'cross', color: '#8baeff' },
    east: { label: 'circle', color: '#f37882' },
    west: { label: 'square', color: '#dba0cb' },
    north: { label: 'triangle', color: '#75d6b3' },
  },
  xbox: {
    south: { label: 'A', color: '#75cc46' },
    east: { label: 'B', color: '#f05b60' },
    west: { label: 'X', color: '#58a8ff' },
    north: { label: 'Y', color: '#f4ce42' },
  },
  nintendo: {
    south: { label: 'B', color: '#f5f5f5' },
    east: { label: 'A', color: '#f5f5f5' },
    west: { label: 'Y', color: '#f5f5f5' },
    north: { label: 'X', color: '#f5f5f5' },
  },
  generic: {
    south: { label: '1', color: '#e5e7eb' },
    east: { label: '2', color: '#e5e7eb' },
    west: { label: '3', color: '#e5e7eb' },
    north: { label: '4', color: '#e5e7eb' },
  },
} as const

export function GamepadButtonIcon({
  controllerId,
  button = 'south',
  className = '',
}: GamepadButtonIconProps) {
  const controller = getControllerType(controllerId)
  const { label, color } = BUTTON_STYLES[controller][button]

  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={`inline-block h-7 w-7 shrink-0 align-middle ${className}`}
    >
      {/* Button depth */}
      <circle
        cx="16"
        cy="17"
        r="14.5"
        fill="#111216"
      />

      {/* Button surface */}
      <circle
        cx="16"
        cy="15.5"
        r="13.5"
        fill="#292c33"
        stroke="#646975"
        strokeWidth="1"
      />

      {/* Top highlight */}
      <path
        d="M5 11 A12 12 0 0 1 27 11"
        fill="none"
        stroke="#ffffff"
        strokeOpacity=".13"
      />

      {/* Button symbol */}
      {label === 'cross' ? (
        <path
          d="M11 10.5 L21 20.5 M21 10.5 L11 20.5"
          fill="none"
          stroke={color}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      ) : label === 'circle' ? (
        <circle
          cx="16"
          cy="15.5"
          r="6.5"
          fill="none"
          stroke={color}
          strokeWidth="2"
        />
      ) : label === 'square' ? (
        <rect
          x="10"
          y="9.5"
          width="12"
          height="12"
          rx=".7"
          fill="none"
          stroke={color}
          strokeWidth="2"
        />
      ) : label === 'triangle' ? (
        <path
          d="M16 8 L23 21 H9 Z"
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : (
        <text
          x="16"
          y="21"
          fontSize="16"
          fontWeight="700"
          fontFamily="Arial, sans-serif"
          textAnchor="middle"
          fill={color}
        >
          {label}
        </text>
      )}
    </svg>
  )
}