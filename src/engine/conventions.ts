import { Vector3 } from 'three'

/**
 * Single source of truth for axis/sign conventions used throughout the app
 * (3D scene, 2D SVG educational components, exercise generator, validator).
 * Every other module imports these — never redefines a sign.
 *
 * Vehicle-local axes, expressed in the vehicle's own unrotated frame:
 *   forward = -Z  (matches Three.js/glTF "objects face -Z" convention)
 *   up      = +Y
 *   right   = forward × up = +X
 */
export const LOCAL_FORWARD = new Vector3(0, 0, -1)
export const LOCAL_UP = new Vector3(0, 1, 0)
export const LOCAL_RIGHT = new Vector3().crossVectors(LOCAL_FORWARD, LOCAL_UP)

/** Rotation axes for pitch/yaw/roll, in the vehicle's local frame. */
export const PITCH_AXIS = LOCAL_RIGHT
export const YAW_AXIS = LOCAL_UP
export const ROLL_AXIS = LOCAL_FORWARD

/**
 * Deadzone below which a stick axis reading is treated as neutral/no input.
 * Overridable per-user via Settings; this is the engine-level default.
 */
export { DEFAULT_DEADZONE } from '@/constants/inputDefaults'

/** Default angular tolerance (degrees) for the easiest difficulty tier. */
export const DEFAULT_ANGULAR_TOLERANCE_DEG = 22.5
