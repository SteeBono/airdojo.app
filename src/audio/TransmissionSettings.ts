export const TRANSMISSION_SETTINGS = {
  gearTopSpeedsKmh: [18, 27, 36, 45, 58],
  rpmSmoothingSeconds: 0.14,
  loadSmoothingSeconds: 0.075,
  gearShiftIntervalsSeconds: [1.52, 2.15, 4.07, 6.05],
  gearRPMRiseRates: [3400, 1140, 480, 260, 220],
  upshiftRPMMultipliers: [0.65, 0.70, 0.75, 0.65],
  upshiftRPMThreshold: 0.97,
  downshiftRPMMultiplier: 1.25,
  gearShift: {
    throttleCutMs: 40,
    rpmDropMs: 110,
    recoveryMs: 150,
    loadMultiplier: 0.05,
    cooldownMs: 500,
  },
  boost: {
    shiftProgressMultiplier: 1.25,
    normalTopSpeedKmh: 50.76,
    maxSpeedKmh: 82.8,
    highSpeedPitchLift: 0.30,
  },
  airborne: {
    riseRPMPerSecond: 18000,
    limiterHoldMs: 1500,
    fadeOutMs: 150,
    fadeInMs: 180,
  },
  dodge: {
    jumpGraceMs: 250,
    recoveryGraceMs: 400,
    maxProtectedAirMs: 1600,
    rpmRiseMultiplier: 1.2,
  },
  landing: {
    shiftDelayMs: 450,
    minSpeedKmh: 15,
    rpmDropMultiplier: 0.75,
    minRevFraction: 0.85,
  },
  virtualGears: {
    activationSpeedKmh: 50,
    deactivationSpeedKmh: 48,
    minThrottle: 0.8,
    initialRiseRPMPerSecond: 220,
    riseDecay: 0.78,
    rpmDropMultiplier: 0.70,
    maxSpeedKmh: 82.8,
  },
} as const

export const GEAR_SHIFT_DURATION_MS =
  TRANSMISSION_SETTINGS.gearShift.throttleCutMs +
  TRANSMISSION_SETTINGS.gearShift.rpmDropMs +
  TRANSMISSION_SETTINGS.gearShift.recoveryMs
