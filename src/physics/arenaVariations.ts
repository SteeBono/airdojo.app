import { flight, expertSave, wideShots } from './arenaAngles'
import type { ArenaSetup, Drill } from './arenaDrills'

export const LEVELS = ['Easy', 'Medium', 'Hard', 'Expert'] as const
export const FILTERS = ['All', ...LEVELS, 'Wide'] as const
export type Difficulty = (typeof FILTERS)[number]
export type ArenaShot = ArenaSetup & {
  number: number
  wide?: boolean
  level: (typeof LEVELS)[number] | 'Classic'
}

// Each pair shares a trajectory reflected across the centre line.
// The order is fixed so a shared shot number always identifies the same feed.
function mirror({
  car: [x, y],
  aim: [ax, ay],
  ball: [bx, by, bz],
  velocity: [vx, vy, vz],
  name,
}: ArenaSetup): ArenaSetup {
  return { name, car: [-x, y], aim: [-ax, ay], ball: [-bx, by, bz], velocity: [-vx, vy, vz] }
}

export function buildPack(drill: Drill): ArenaShot[] {
  const shots: ArenaShot[] = drill.setups.map((s, i) => ({ ...s, number: i + 1, level: 'Classic' }))
  function pair(left: ArenaSetup, level: (typeof LEVELS)[number], wide = false) {
    for (const s of [left, mirror(left)])
      shots.push({
        ...s,
        number: shots.length + 1,
        level,
        wide,
        name: s.name + (s.ball[0] < 0 ? ' · L' : ' · R'),
      })
  }
  LEVELS.forEach((level, rank) => {
    for (let lane = 0; lane < 10; lane++) {
      pair(
        drill.id === 'save' && level === 'Expert'
          ? expertSave(lane)
          : variation(drill.id, rank, lane),
        level,
      )
    }
  })
  // Append after all existing levels. Progress is keyed by shot number.
  for (const { level, setup } of wideShots(drill.id)) pair(setup, level, true)
  return shots
}

// rank controls pace, height or available reaction time. Lanes change the
// approach independently of the feed angle so that the car must re-align.
function variation(id: Drill['id'], rank: number, lane: number): ArenaSetup {
  const wide = lane / 9
  const across = lane % 2 === 1
  const depth = (lane * 3) % 10
  const approach = 120 + lane * 175 + rank * 65
  const y = 1200 + depth * 155
  switch (id) {
    case 'ground': {
      const vx = 510 + rank * 245 + lane * 73
      const vy = across ? -260 - rank * 85 : 150 + depth * 35
      const x = -880 - 215 * lane
      return {
        name: across ? 'Cutback' : 'Square pass',
        car: [-approach, y - 980 - rank * 140 - lane * 65],
        aim: [x + vx * 1.45, y + vy * 1.45],
        ball: [x, y, 94],
        velocity: [vx, vy, 0],
      }
    }
    case 'aerial': {
      const ball: ArenaSetup['ball'] = [
        -980 - 265 * lane,
        across ? 3300 - depth * 65 : 1250 + depth * 80,
        300 + depth * 45,
      ]
      const target: ArenaSetup['ball'] = [
        across ? 420 : -510,
        2200 + lane * 91,
        670 + rank * 210 + depth * 36,
      ]
      return {
        name: across ? 'Diagonal volley' : 'Rising cross',
        car: [-approach, target[1] - 1640 - 110 * depth - rank * 88],
        aim: [target[0], target[1]],
        ball,
        velocity: flight(ball, target, 2.15 - rank * 0.16 + wide * 0.23),
      }
    }
    case 'backboard': {
      const ball: ArenaSetup['ball'] = [-490 - lane * 219, 2920 - depth * 85, 380 + lane * 36]
      const hit: ArenaSetup['ball'] = [
        across ? 200 + lane * 43 : -200 - lane * 96,
        5030,
        870 + depth * 38 + rank * 118,
      ]
      return {
        name: across ? 'Far post' : 'Near post',
        car: [-approach, 380 + depth * 104 + rank * 77],
        aim: [hit[0], 3550],
        ball,
        velocity: flight(ball, hit, 1.7 - rank * 0.21 + wide * 0.12),
      }
    }
    case 'double-tap': {
      const x = -240 - 185 * lane
      const start = -680 + depth * 159
      const vx = across ? 155 + rank * 103 + lane * 32 : -40 - rank * 48
      const vy = 240 + rank * 74 + lane * 31
      return {
        name: across ? 'Inside touch' : 'Outside touch',
        car: [x + (across ? -1 : 1) * (125 + rank * 90), start],
        aim: [x + 1.4 * vx, start + 1080 + vy * 1.4],
        ball: [x, start + 850 + lane * 50, 170 + depth * 27],
        velocity: [vx, vy, 830 + rank * 120 + depth * 24],
      }
    }
    case 'wall-shot':
    case 'air-dribble': {
      if (id === 'air-dribble' && lane % 3 === 0) {
        const x = -330 - lane * 155
        const start = -3280 + lane * 279 + rank * 50
        const vx = 90 + rank * 72 + lane * 18
        return {
          name: 'Ground pop',
          car: [x - 150 - rank * 65, start],
          aim: [x + vx, start + 1260],
          ball: [x, start + 490 + lane * 46, 96],
          velocity: [vx, 425 + lane * 37 + rank * 90, 550 + rank * 135 + lane * 25],
        }
      }
      const shot = id === 'wall-shot'
      const start = (shot ? -720 : -3230) + lane * (shot ? 211 : 234)
      const x = (shot ? -3680 : -3360) + depth * 50
      const vy = (shot ? 590 : 410) + rank * 105 + lane * 32
      return {
        name: shot ? (lane < 5 ? 'Midfield wall' : 'Corner climb') : 'Wall carry',
        car: [x + 340 + rank * 50, start],
        aim: [-4080, start + 620 + vy * 1.35],
        ball: [x, start + 480 + depth * 42, 94],
        velocity: [-920 - rank * 105 - depth * 24, vy, 0],
      }
    }
    case 'backfield': {
      const ball: ArenaSetup['ball'] = [-275 - 291 * lane, -4250 + depth * 90, 230 + depth * 57]
      const target: ArenaSetup['ball'] = [
        across ? 630 : -150 - 100 * lane,
        570 + depth * 113,
        690 + rank * 135 + lane * 37,
      ]
      return {
        name: across ? 'Switch of play' : 'Over the shoulder',
        car: [-approach, -1740 + depth * 112 + rank * 90],
        aim: [target[0], target[1]],
        ball,
        velocity: flight(ball, target, 2.78 - rank * 0.21 - wide * 0.1),
      }
    }
    case 'wall-pass': {
      const start = -1800 + depth * 255
      const ball: ArenaSetup['ball'] = [-3130 + lane * 127, start + 540, 360 + lane * 42]
      const vx = -1400 - lane * 110 - rank * 235
      const vy = across ? 900 + rank * 90 : 480 + depth * 47
      return {
        name: across ? 'Long bank' : 'Short bank',
        car: [-510 - 153 * lane, start - 520 - rank * 86],
        aim: [-2490, start + 450 + vy * 1.65],
        ball,
        velocity: [vx, vy, 650 + rank * 130 + depth * 34],
      }
    }
    case 'save':
    case 'shadow': {
      const shadow = id === 'shadow'
      const ball: ArenaSetup['ball'] = [
        -420 - 245 * lane,
        (shadow ? 490 : -1100) + depth * 93,
        235 + depth * 54,
      ]
      if (!shadow && lane === 0) {
        return {
          name: 'Low drive',
          car: [-75 - rank * 40, -4670 + rank * 70],
          aim: [-490, -1560],
          ball: [-420 - rank * 150, -1100, 94],
          velocity: [110 + rank * 48, -1920 - 350 * rank, 0],
        }
      }
      const targetX = (across ? 1 : -1) * (170 + rank * 64 + lane * 31)
      const height = [170, 395, 260, 455, 325][lane % 5]!
      const seconds = (shadow ? 2.85 : 2.39) - rank * 0.26 - depth * 0.032
      return {
        name:
          (height > 350 ? 'High ' : height < 230 ? 'Low ' : 'Mid ') +
          (across ? 'far post' : 'near post'),
        car: shadow
          ? [-490 - lane * 110, -2270 + depth * 98 - rank * 55]
          : [-60 - 41 * lane, -4660 + depth * 43 + rank * 45],
        aim: shadow ? [targetX, -4960] : [ball[0] * 0.6, -1560],
        ball,
        velocity: flight(ball, [targetX, -5220, height], seconds),
      }
    }
  }
}
