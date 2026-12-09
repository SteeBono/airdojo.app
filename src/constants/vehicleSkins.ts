export const VEHICLE_COLORS = {
  orange: '#f07819',
  blue: '#2468e8',
  red: '#d92d39',
  green: '#249b54',
  purple: '#8745d9',
  pink: '#e94b9a',
  yellow: '#efc51c',
  cyan: '#1dbacb',
  lime: '#9bd332',
  white: '#e9eaec',
  black: '#292c32',
  silver: '#9da4b0',
} as const

export const VEHICLE_SPECIAL_SKINS = {
  stealth: {
    label: 'Stealth',
    colors: ['#24282f', '#454951'],
  },
  'retro-rally': {
    label: 'Retro Rally',
    colors: ['#e2d6b2', '#b12d23', '#185957'],
  },
  'black-gold': {
    label: 'Black & Gold',
    colors: ['#161616', '#d4af37', '#303030'],
  },
  cyberpunk: {
    label: 'Cyberpunk',
    colors: ['#f5ed19', '#191923', '#ed159e'],
  },
  'ice-storm': {
    label: 'Ice Storm',
    colors: ['#c4eaff', '#287cae', '#edfaff'],
  },
  inferno: {
    label: 'Inferno',
    colors: ['#b71918', '#ff7800', '#242424'],
  },
  toxic: {
    label: 'Toxic',
    colors: ['#83e51a', '#171b19', '#3c5930'],
  },
  midnight: {
    label: 'Midnight',
    colors: ['#171d40', '#7543bc', '#111322'],
  },
  military: {
    label: 'Military',
    colors: ['#596044', '#292d24', '#929177'],
  },
  desert: {
    label: 'Desert',
    colors: ['#c8af85', '#796449', '#39362e'],
  },
  police: {
    label: 'Police',
    colors: ['#eeeeee', '#182b52', '#101010'],
  },
  sakura: {
    label: 'Sakura',
    colors: ['#f4a8c4', '#fff0f5', '#a83f69'],
  },
  ocean: {
    label: 'Ocean',
    colors: ['#126d9c', '#28c6bb', '#15334e'],
  },
  vampire: {
    label: 'Vampire',
    colors: ['#35101e', '#97152b', '#101010'],
  },
  carbon: {
    label: 'Carbon',
    colors: ['#30343a', '#16181c', '#555961'],
  },
  royal: {
    label: 'Royal',
    colors: ['#59229c', '#d6ac43', '#26153c'],
  },
  sunset: {
    label: 'Sunset',
    colors: ['#ed7132', '#ad275e', '#50254a'],
  },
  arctic: {
    label: 'Arctic',
    colors: ['#ededee', '#b6c8d6', '#303b49'],
  },
  wasabi: {
    label: 'Wasabi',
    colors: ['#b8d95b', '#e9ead8', '#324c37'],
  },
  bubblegum: {
    label: 'Bubblegum',
    colors: ['#f14c9a', '#41d3ed', '#793cc0'],
  },
  'classic-racing': {
    label: 'Classic Racing',
    colors: ['#b22028', '#e8e4d7', '#242424'],
  },
  bumblebee: {
    label: 'Bumblebee',
    colors: ['#ffc400', '#202020', '#343434'],
  },
} as const

export type VehicleColor = keyof typeof VEHICLE_COLORS
export type VehicleSpecialSkin = keyof typeof VEHICLE_SPECIAL_SKINS

export type VehicleSkin = VehicleColor | VehicleSpecialSkin

export const DEFAULT_VEHICLE_SKIN: VehicleSkin = 'orange'

export const STANDARD_SKIN_IDS = Object.keys(
  VEHICLE_COLORS,
) as VehicleColor[]

export const SPECIAL_SKIN_IDS = Object.keys(
  VEHICLE_SPECIAL_SKINS,
) as VehicleSpecialSkin[]

export const VEHICLE_AVAILABLE_SKINS = {
  brixen: [...STANDARD_SKIN_IDS, ...SPECIAL_SKIN_IDS],
  ryvex: [...STANDARD_SKIN_IDS, ...SPECIAL_SKIN_IDS],
  procedural: [],
} as const satisfies Record<string, readonly VehicleSkin[]>