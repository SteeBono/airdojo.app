import { readBallImpacts, type NativeBallImpact } from './ballImpactTelemetry'
/** Independent ABI, same scalar layout as ball contacts. Here the ID is
 * the impacting car and the normal ALWAYS points static surface -> car. */
export type NativeCarSurfaceImpact = NativeBallImpact & { nativeCarId: number }
export const CAR_SURFACE_IMPACT_STRIDE = 11
export function readCarSurfaceImpacts(
  heap: Float32Array,
  ptr: number,
  count: number,
  stride: number,
): NativeCarSurfaceImpact[] {
  if (stride !== CAR_SURFACE_IMPACT_STRIDE) throw new Error('Car surface impact ABI mismatch')
  return readBallImpacts(heap, ptr, count, stride).filter(
    (e): e is NativeCarSurfaceImpact => e.nativeCarId !== undefined,
  )
}
