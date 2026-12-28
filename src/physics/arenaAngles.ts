import type { ArenaSetup, Drill } from './arenaDrills'

// Approximate the flight time in air with RocketSim drag and gravity. The
// engine takes over from the launch velocity, including all bounces and hits.
export function flight(
  ball: ArenaSetup['ball'],
  target: ArenaSetup['ball'],
  seconds: number,
): ArenaSetup['velocity'] {
  const drag = 0.0305
  const effectiveTime = (1 - Math.exp(-drag * seconds)) / drag
  const fall = (650 * (seconds - effectiveTime)) / drag
  return [
    Math.round((target[0] - ball[0]) / effectiveTime),
    Math.round((target[1] - ball[1]) / effectiveTime),
    Math.round((target[2] - ball[2] + fall) / effectiveTime),
  ]
}

type Point = ArenaSetup['car']
type Vec = ArenaSetup['ball']
type Delivery = [
  name: string,
  ball: Vec,
  targetXZ: Point,
  seconds: number,
  keeper: Point,
  heading: number,
]

// Heading is measured from upfield towards +X. Beyond 90 degrees the car is
// partly facing its own goal. Ball Cam remains independent of the car yaw.
function defend([name, ball, [x, z], seconds, car, heading]: Delivery): ArenaSetup {
  const angle = (heading * Math.PI) / 180
  const aim: Point = [car[0] + 1000 * Math.sin(angle), car[1] + 1000 * Math.cos(angle)]
  return { name, ball, car, aim, velocity: flight(ball, [x, -5220, z], seconds) }
}

// Slots 64–83. Keep a low finish but force a recovery across the goal.
const expert: Delivery[] = [
  ['Low switch', [-2890, -1580, 94], [625, 94], 1.32, [310, -3950], -138],
  ['Steep drive', [-1320, -580, 1740], [480, 385], 1.25, [-510, -4430], 96],
  ['Upper near post', [-3000, -1490, 760], [-510, 444], 1.3, [-85, -4470], -105],
  ['Late dip', [-560, -240, 1395], [-650, 222], 1.42, [580, -4280], -135],
  ['Short angle', [-3120, -2960, 1270], [320, 245], 1.07, [-705, -4680], 128],
  ['Crossbar drive', [-1950, -750, 470], [625, 461], 1.29, [-365, -4370], 78],
  ['Near-post dive', [-2480, -1730, 1570], [-440, 326], 1.16, [165, -4680], -116],
  ['Across the box', [-3580, -2140, 640], [550, 315], 1.27, [-740, -4270], 128],
  ['High drop', [-760, -970, 1810], [-600, 405], 1.2, [-10, -4460], -126],
  ['Rising far post', [-2190, -880, 195], [645, 430], 1.17, [-435, -4500], 51],
]
export function expertSave(lane: number) {
  const setup = defend(expert[lane]!)
  // Rolling friction changes both the launch pace and the time of arrival.
  if (lane === 0) setup.velocity = [3150, -3260, 0]
  return setup
}

// Incoming ball, goal-plane target, flight time, car position and facing.
// Target heights leave clearance for the ball at the crossbar.
const wideDefence: Delivery[] = [
  ['High cross', [-3300, -1370, 1270], [215, 350], 2.24, [185, -4190], -151],
  ['Near-post drop', [-2890, -2010, 1480], [-340, 275], 2.05, [180, -4490], -112],
  ['Back-post float', [-3600, -1660, 1030], [500, 410], 2.32, [-505, -4470], 134],
  ['High cutback', [-3400, -2730, 1130], [280, 215], 1.93, [-715, -4330], 119],
  ['Roof drop', [-3120, -880, 1710], [-400, 306], 1.69, [585, -4270], -99],
  ['Sharp cross', [-3760, -2180, 945], [580, 360], 1.61, [-445, -4390], 86],
  ['Blind side', [-3440, -1580, 1550], [430, 390], 1.76, [-595, -4290], 161],
  ['Front post', [-3250, -2680, 665], [-365, 335], 1.43, [150, -4245], -127],
  ['High diagonal', [-2750, -320, 1780], [575, 275], 1.74, [-470, -4620], 93],
  ['Falling cross', [-3680, -2480, 1350], [180, 183], 1.5, [-725, -4180], 128],
  ['Top corner', [-3540, -1540, 1540], [610, 426], 1.3, [-410, -4480], 138],
  ['Turn and dive', [-3050, -2360, 1650], [-375, 309], 1.23, [475, -4480], -125],
  ['Long diagonal', [-3700, -680, 1090], [655, 395], 1.39, [-615, -4235], 101],
  ['Steep descent', [-2840, -2020, 1820], [360, 285], 1.13, [-650, -4550], 123],
  ['Near-post rush', [-3410, -2970, 780], [-290, 245], 1.07, [-40, -4470], -112],
  ['High reverse', [-3210, -1010, 1620], [-595, 402], 1.31, [-185, -4300], -128],
  ['Skimming cross', [-3770, -2430, 250], [640, 156], 1.11, [-635, -4395], 91],
  ['Late far post', [-3640, -1260, 1430], [585, 360], 1.26, [-460, -4230], 147],
  ['Line recovery', [-3260, -3130, 1210], [220, 201], 1.08, [-770, -4510], 108],
  ['Bar down', [-2710, -455, 1690], [-590, 430], 1.24, [35, -4490], -132],
]

function shadowDelivery([name, [x, y, z], [tx, tz], seconds]: Delivery, i: number): Delivery {
  // The ball starts behind the car. Vary the recovery lane and the amount
  // of steering needed to get between the incoming ball and the blue net.
  const side = i % 3 === 0 ? 1 : -1
  const car: Point = [tx - 270 + side * (520 + ((i * 137) % 510)), -2990 - ((i * 157) % 745)]
  const heading = -side * (137 + ((i * 17) % 37))
  return [
    name,
    [x, y + 1720 + (i % 4) * 330, z],
    [tx, tz],
    seconds + 0.56 + (i % 3) * 0.075,
    car,
    heading,
  ]
}

interface ExtraShot {
  level: 'Medium' | 'Hard' | 'Expert'
  setup: ArenaSetup
}
export function wideShots(id: Drill['id']): ExtraShot[] {
  if (id === 'save' || id === 'shadow')
    return wideDefence.map((row, i) => ({
      level: i < 4 ? 'Medium' : i < 10 ? 'Hard' : 'Expert',
      setup: defend(id === 'shadow' ? shadowDelivery(row, i) : row),
    }))
  if (id === 'wall-pass' || id === 'backfield' || id === 'air-dribble') return []
  return Array.from({ length: 12 }, (_, i) => ({
    level: i < 2 ? 'Medium' : i < 6 ? 'Hard' : 'Expert',
    setup: attack(id, i),
  }))
}

// Different ingress angles and approach lanes for each mirrored pair.
// Some feeds travel outwards first so the player must read a real wall bounce.
function attack(
  id: 'ground' | 'aerial' | 'backboard' | 'double-tap' | 'wall-shot',
  i: number,
): ArenaSetup {
  const band = i < 2 ? 0 : i < 6 ? 1 : 2
  const lane = (i * 7) % 12
  const opposite = i % 2 === 1
  const bank = i % 3 === 2
  const step = lane * 79
  const x = -3510 - lane * 31
  const carX = opposite ? 1460 + step : -1780 - step
  switch (id) {
    case 'ground': {
      const through = i % 3 === 2
      const y = through ? -530 + lane * 46 : opposite ? 3120 + lane * 25 : 730 + step
      const speed = 1430 + band * 226 + lane * 33
      return {
        name: through ? 'Through ball' : opposite ? 'Byline cutback' : 'Driven square',
        car: [carX, through ? 520 + step : opposite ? 660 + step : -950 + step],
        aim: [opposite ? 370 : -670, through ? 1940 : opposite ? 1710 : 2280],
        ball: [-3470 - lane * 28, y, 94],
        velocity: [
          through ? speed * 0.82 : speed,
          through ? 1040 + band * 171 + lane * 11 : opposite ? -780 - lane * 44 : 570 + lane * 28,
          0,
        ],
      }
    }
    case 'aerial': {
      const ball: Vec = [
        x,
        opposite ? 2950 - lane * 33 : 450 + step,
        bank ? 620 + lane * 24 : 1420 - lane * 48,
      ]
      const target: Vec = [
        opposite ? 540 : -370,
        opposite ? 1790 : 2760,
        780 + band * 135 + lane * 37,
      ]
      return {
        name: bank ? 'Bank volley' : opposite ? 'Dropping cross' : 'Raking diagonal',
        car: [carX, target[1] - 1850 - lane * 66],
        aim: [target[0], target[1]],
        ball,
        velocity: bank
          ? [-2430 - 380 * band - lane * 58, opposite ? -510 : 870, 760 + step * 0.45]
          : flight(ball, target, 2.31 - band * 0.29 - lane * 0.018),
      }
    }
    case 'backboard': {
      const ball: Vec = [x, 1120 + lane * 122, 560 + step * 0.77]
      const hit: Vec = [
        opposite ? 620 + step * 0.6 : -460 - step * 0.7,
        5030,
        890 + lane * 47 + band * 102,
      ]
      return {
        name: opposite ? 'Cross-goal rebound' : 'Angled rebound',
        car: [carX, 530 + step * 1.6],
        aim: [hit[0], 3520],
        ball,
        velocity: flight(ball, hit, 2.13 - band * 0.38 - lane * 0.018),
      }
    }
    case 'double-tap': {
      const ball: Vec = [x, 510 + step, 420 + lane * 47]
      const target: Vec = [-1560 + step, 2010 + step, 800 + band * 130 + lane * 28]
      return {
        name: opposite ? 'Inside redirect' : 'Wide first touch',
        car: [opposite ? -490 - step : -3000 + step * 0.35, -640 + step],
        aim: [target[0], target[1]],
        ball,
        velocity: flight(ball, target, 2.08 - band * 0.22 - lane * 0.022),
      }
    }
    case 'wall-shot': {
      const y = opposite ? 1740 + step : -1580 + step
      const dir = opposite ? -1 : 1
      return {
        name: opposite ? 'Reverse wall' : 'Fast wall run',
        car: [-2720 - step * 0.8, y - dir * (550 + lane * 24)],
        aim: [-4050, y + dir * 1420],
        ball: [-3290 - step * 0.42, y, 94],
        velocity: [-1100 - 170 * band - lane * 24, dir * (1040 + 260 * band + lane * 53), 0],
      }
    }
  }
}
