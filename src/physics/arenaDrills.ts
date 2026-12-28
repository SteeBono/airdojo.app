// Keep the menu data independent of Three and the native engine.
// RocketSim units. Blue defends -Y and attacks +Y. Aim is a point on the pitch.
type Point = [number, number]
type Vector = [number, number, number]
export interface ArenaSetup {
  name: string
  car: Point
  aim: Point
  ball: Vector
  velocity: Vector
}
export interface Drill {
  id:
    | 'ground'
    | 'aerial'
    | 'backboard'
    | 'double-tap'
    | 'wall-shot'
    | 'air-dribble'
    | 'backfield'
    | 'wall-pass'
    | 'save'
    | 'shadow'
  group: 'Finishing' | 'Wall play & passing' | 'Defence'
  title: string
  description: string
  setups: ArenaSetup[]
}

function setup(name: string, car: Point, aim: Point, ball: Vector, velocity: Vector): ArenaSetup {
  return { name, car, aim, ball, velocity }
}
function wings(car: Point, aim: Point, ball: Vector, v: Vector): ArenaSetup[] {
  return [
    setup('Left', car, aim, ball, v),
    setup(
      'Right',
      [-car[0], car[1]],
      [-aim[0], aim[1]],
      [-ball[0], ball[1], ball[2]],
      [-v[0], v[1], v[2]],
    ),
  ]
}

export const ARENA_DRILLS: Drill[] = [
  {
    id: 'ground',
    group: 'Finishing',
    title: 'Ground shots',
    description: 'Meet a rolling pass and shoot across goal.',
    setups: [
      ...wings([-1450, 650], [-630, 2550], [-2450, 2300, 94], [1050, 160, 0]),
      setup('Straight finish', [0, -850], [0, 2100], [0, 3050, 94], [0, -520, 0]),
    ],
  },
  {
    id: 'aerial',
    group: 'Finishing',
    title: 'Aerial shots',
    description: 'Read the flight and strike before the ball lands.',
    setups: [
      ...wings([-1250, 250], [-350, 2500], [-2400, 2700, 450], [990, -130, 900]),
      setup('High centre', [0, -400], [0, 2200], [0, 3250, 720], [0, -540, 1020]),
    ],
  },
  {
    id: 'backboard',
    group: 'Finishing',
    title: 'Backboard rebounds',
    description: 'Read the bounce above the orange goal and finish.',
    setups: [
      ...wings([-1370, 380], [-450, 3400], [-1150, 2650, 565], [340, 1730, 835]),
      setup('High rebound', [0, 600], [0, 3560], [0, 2840, 820], [0, 1810, 1030]),
    ],
  },
  {
    id: 'double-tap',
    group: 'Finishing',
    title: 'Double taps',
    description: 'Hit the backboard yourself and follow up in the air.',
    setups: [
      ...wings([-1280, 0], [-740, 1690], [-970, 1120, 190], [130, 360, 870]),
      setup('Central pop', [0, 210], [0, 2090], [0, 1370, 160], [0, 390, 1020]),
    ],
  },
  {
    id: 'wall-shot',
    group: 'Wall play & passing',
    title: 'Wall shots',
    description: 'Climb the side wall and shoot towards the far post.',
    setups: [
      ...wings([-3320, 120], [-4080, 1510], [-3650, 970, 94], [-1050, 770, 0]),
      setup('Deep corner', [3240, 1560], [4080, 2560], [3580, 2150, 94], [995, 620, 0]),
    ],
  },
  {
    id: 'air-dribble',
    group: 'Wall play & passing',
    title: 'Air dribbles',
    description: 'Follow the ball up the wall or carry a ground pop.',
    setups: [
      ...wings([-2470, -2400], [-4060, -590], [-3070, -1700, 94], [-1120, 690, 0]),
      setup('Ground pop', [0, -2650], [0, 0], [0, -2060, 96], [0, 570, 590]),
    ],
  },
  {
    id: 'backfield',
    group: 'Wall play & passing',
    title: 'Backfield passes',
    description: 'Receive a long pass from your own half and redirect it.',
    setups: [
      ...wings([-1920, -1350], [-360, 1100], [-2380, -3760, 420], [790, 1820, 1010]),
      setup('Overhead', [0, -1420], [0, 2300], [0, -3990, 490], [0, 1990, 1050]),
    ],
  },
  {
    id: 'wall-pass',
    group: 'Wall play & passing',
    title: 'Wall passes',
    description: 'Intercept a pass rebounding off the side wall.',
    setups: [
      ...wings([-830, -1220], [-2100, 950], [-2860, -520, 540], [-1640, 740, 740]),
      setup('High cross', [800, 70], [1950, 2150], [3100, 1050, 800], [1940, 510, 865]),
    ],
  },
  {
    id: 'save',
    group: 'Defence',
    title: 'Saves',
    description: 'Cover the blue goal and clear the shot wide.',
    setups: [
      ...wings([-110, -4640], [-950, -1900], [-2100, -1430, 450], [790, -2030, 475]),
      setup('High centre', [0, -4580], [0, -1400], [0, -820, 590], [0, -2360, 560]),
    ],
  },
  {
    id: 'shadow',
    group: 'Defence',
    title: 'Shadow defence',
    description: 'Retreat towards blue and save a shot from behind.',
    setups: [
      ...wings([-1000, -2040], [-390, -4940], [-1450, -170, 475], [370, -2170, 700]),
      setup('Across goal', [850, -1810], [-490, -4550], [1730, 120, 530], [-910, -2240, 670]),
    ],
  },
]
