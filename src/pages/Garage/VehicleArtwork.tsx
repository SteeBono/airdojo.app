import type { VehicleModelId } from '@/state/settingsStore'

/** An offline, schematic silhouette, not a render of the GLB asset. */
export function VehicleArtwork({
  model,
  colors,
}: {
  model: VehicleModelId
  colors: readonly string[]
}) {
  const compact = model === 'brixen'
  const placeholder = model === 'procedural'
  const primary = colors[0] ?? '#8193aa'
  const secondary = colors[1] ?? primary
  const accent = colors[2] ?? '#d9f3ff'
  const body = placeholder
    ? 'M185 46H315V315H185Z'
    : compact
      ? 'M205 34Q250 20 295 34L318 86 323 272 300 318H200L177 272 182 86Z'
      : 'M211 30Q250 17 289 30L328 105 324 278 302 321H198L176 278 172 105Z'
  return (
    <svg className="game-vehicle-art" viewBox="0 0 500 350" aria-hidden="true">
      <g fill="none" stroke="#33506d" opacity=".6">
        <ellipse cx="250" cy="175" rx="217" ry="145" strokeDasharray="5 10" />
        <ellipse cx="250" cy="175" rx="187" ry="119" />
        <path d="M250 0V350M0 175H500" strokeDasharray="3 9" />
        <path d="M26 55V24H70M430 24H474V55M26 295V326H70M430 326H474V295" />
      </g>
      <g transform="rotate(30 250 175)">
        <path
          d="M185 40H315L338 305 162 305Z"
          fill="#050912"
          opacity=".6"
          transform="translate(10 8)"
        />
        {[70, 237].flatMap((y) =>
          [158, 310].map((x) => (
            <g key={`${x}:${y}`}>
              <rect
                x={x}
                y={y}
                width="32"
                height="65"
                rx="8"
                fill="#080e17"
                stroke="#51657a"
                strokeWidth="2"
              />
              <path
                d={`M${x + 4} ${y + 10}h24m-24 12h24m-24 12h24m-24 12h24`}
                stroke="#344052"
                strokeWidth="2"
              />
            </g>
          )),
        )}
        <path d={body} fill={primary} stroke="#c3d8e9" strokeWidth="1.7" />
        <path
          d="M203 42L213 95H287L297 42M202 310L216 256H284L298 310"
          fill={secondary}
          stroke="#0e1a27"
          strokeOpacity=".45"
        />
        <path
          d={
            compact
              ? 'M212 100L288 100 300 154 283 225H217L200 154Z'
              : 'M207 112L293 112 302 158 282 230H218L198 158Z'
          }
          fill="#101e30"
          stroke="#8ea6bc"
          strokeWidth="2"
        />
        <path d="M215 107L285 107 292 148H208Z" fill="#44617b" />
        <path d="M220 171H280V218H220Z" fill={secondary} stroke="#879bad" strokeOpacity=".5" />
        <path
          d="M190 65L204 49M310 65L296 49M190 290H208M292 290H310"
          stroke={accent}
          strokeWidth="5"
          strokeLinecap="round"
        />
        {compact && (
          <rect x="186" y="301" width="128" height="13" rx="3" fill={secondary} stroke="#a0b5c8" />
        )}
      </g>
      <text x="18" y="340" fontSize="10" fontFamily="monospace" fill="#9fb3ca">
        LOADOUT / {model.toUpperCase()}
      </text>
    </svg>
  )
}
