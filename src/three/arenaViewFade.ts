/** Visual-only cutaway. Radius/feather in RocketSim uu, converted by the caller.
 * The constants are AirDojo design values, not recovered third-party constants. */
export const ARENA_VIEW_FADE = {
  carRadiusUU: 135,
  ballRadiusUU: 110,
  feather: 0.55,
} as const

type Vec3 = { x: number; y: number; z: number }

/** CPU reference for the GLSL mask; not called per fragment or per frame. */
export function viewFadeMask(point: Vec3, eye: Vec3, target: Vec3, radius: number): number {
  const x = target.x - eye.x,
    y = target.y - eye.y,
    z = target.z - eye.z
  const px = point.x - eye.x,
    py = point.y - eye.y,
    pz = point.z - eye.z
  const lengthSq = x * x + y * y + z * z
  if (lengthSq <= 1e-8 || radius <= 0) return 0
  const t = (px * x + py * y + pz * z) / lengthSq
  if (t <= 0 || t >= 1) return 0
  const distance = Math.hypot(px - t * x, py - t * y, pz - t * z)
  const q = Math.max(
    0,
    Math.min(1, (distance / radius - ARENA_VIEW_FADE.feather) / (1 - ARENA_VIEW_FADE.feather)),
  )
  return 1 - q * q * (3 - 2 * q)
}

const vertexDeclarations = '\nvarying vec3 airdojoFadeWorld;\n'
const fragmentDeclarations = `
varying vec3 airdojoFadeWorld;
uniform vec3 airdojoFadeEye;
uniform vec3 airdojoFadeCar;
uniform vec3 airdojoFadeBall;
uniform float airdojoFadeCarRadius;
uniform float airdojoFadeBallRadius;
float airdojoViewMask(vec3 target, float radius) {
  vec3 ray = target - airdojoFadeEye;
  vec3 p = airdojoFadeWorld - airdojoFadeEye;
  float lenSq = dot(ray, ray);
  if (lenSq <= 1e-8 || radius <= 0.0) return 0.0;
  float t = dot(p, ray) / lenSq;
  if (t <= 0.0 || t >= 1.0) return 0.0;
  return 1.0 - smoothstep(${ARENA_VIEW_FADE.feather}, 1.0, length(p - ray * t) / radius);
}
`
const fragmentMask = `
  float airdojoMask = max(airdojoViewMask(airdojoFadeCar, airdojoFadeCarRadius),
    airdojoViewMask(airdojoFadeBall, airdojoFadeBallRadius));
  // Opaque dither avoids transparent sorting/depth problems in a single arena mesh.
  float airdojoNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (airdojoMask > airdojoNoise) discard;
`

/** Static arena mesh only: no skinning, instancing or displacement. */
export function injectArenaViewFade(vertexShader: string, fragmentShader: string) {
  return {
    vertexShader: vertexShader
      .replace('#include <common>', '#include <common>' + vertexDeclarations)
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n airdojoFadeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      ),
    fragmentShader: fragmentShader
      .replace('#include <common>', '#include <common>' + fragmentDeclarations)
      .replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>' + fragmentMask,
      ),
  }
}
