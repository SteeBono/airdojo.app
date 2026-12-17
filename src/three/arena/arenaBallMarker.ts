/** Vertical world-space projection, not a second plane or an inclined decal.
 * The true rendered facets receive the ring; vertical metal above a shorter
 * backboard radius is excluded by the geometric (not smoothed) normal. */
export const ARENA_BALL_MARKER = {
  opacity: 0.85,
  maxHeightScene: 15,
  minInnerScale: 0.1,
  minUpNormal: 0.015,
  ringInnerRadius: 1.08,
  ringOuterRadius: 1.18,
  // RocketSim rests the ball at 93.15 UU, above its 91.25 UU collision radius.
  // Allow the small contact margin (about 0.041 scene units).
  groundToleranceScene: 0.06,
} as const

export function injectArenaBallMarker(vertexShader: string, fragmentShader: string) {
  const insert = (s: string, key: string, addition: string) => {
    if (!s.includes(key)) throw new Error(`Arena marker shader chunk missing: ${key}`)
    return s.replace(key, key + addition)
  }
  const vertex = insert(
    insert(vertexShader, '#include <common>', '\nvarying vec3 adMarkerWorld;\n'),
    '#include <begin_vertex>',
    '\nadMarkerWorld=(modelMatrix*vec4(transformed,1.0)).xyz;\n',
  )
  const fragment = insert(
    fragmentShader,
    '#include <common>',
    `
    varying vec3 adMarkerWorld;
    uniform vec3 adMarkerCenter;
    uniform float adMarkerRadius;
    uniform float adMarkerInnerScale;
    uniform float adMarkerEnabled;
    uniform float adMarkerTop;
    uniform float adMarkerMinUp;
    uniform float adMarkerOpacity;
    float adMarkerBand(float distance, float a, float b, float aa) {
      return smoothstep(a-aa,a+aa,distance)*(1.0-smoothstep(b-aa,b+aa,distance));
    }
  `,
  )
  const token = '#include <tonemapping_fragment>'
  if (!fragment.includes(token)) throw new Error(`Arena marker shader chunk missing: ${token}`)
  return {
    vertexShader: vertex,
    fragmentShader: fragment.replace(
      token,
      `
    // Derivatives of the actual surface prevent projection onto vertical
    // portions even when the vertex normal is smoothed across a seam.
    vec3 adMarkerFace=cross(dFdx(adMarkerWorld),dFdy(adMarkerWorld));
    float adMarkerUp=abs(adMarkerFace.y)/max(length(adMarkerFace),1e-12);
    float adMarkerD=length(adMarkerWorld.xz-adMarkerCenter.xz)/max(adMarkerRadius,0.0001);
    float adMarkerAA=clamp(fwidth(adMarkerD)*0.7,0.001,0.045);
    float adMarkerOuter=adMarkerBand(adMarkerD,${ARENA_BALL_MARKER.ringInnerRadius},${ARENA_BALL_MARKER.ringOuterRadius},adMarkerAA);
    float adMarkerInner=adMarkerBand(adMarkerD,${ARENA_BALL_MARKER.ringInnerRadius}*adMarkerInnerScale,${ARENA_BALL_MARKER.ringOuterRadius}*adMarkerInnerScale,adMarkerAA);
    float adMarkerMask=adMarkerEnabled*adMarkerOpacity*max(adMarkerOuter,adMarkerInner)
      *step(adMarkerMinUp,adMarkerUp)*step(adMarkerWorld.y,adMarkerTop);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(1.0),adMarkerMask);
    ${token}
  `,
    ),
  }
}

/** A missing/non-finite sample never inherits the previous marker. */
export function markerSample(position: readonly number[], radius: number, bankY: number) {
  if (
    position.length !== 3 ||
    !position.every(Number.isFinite) ||
    !Number.isFinite(radius) ||
    radius <= 0 ||
    !Number.isFinite(bankY)
  )
    return null
  return {
    inner: Math.max(
      ARENA_BALL_MARKER.minInnerScale,
      1 -
        Math.max(0, position[1]! - bankY - radius - ARENA_BALL_MARKER.groundToleranceScene) /
          ARENA_BALL_MARKER.maxHeightScene,
    ),
  }
}
