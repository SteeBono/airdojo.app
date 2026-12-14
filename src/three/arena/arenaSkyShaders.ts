/** View-direction sky: no parallax, no time uniform, no far-plane changes.
 * The sphere is projected with only the camera rotation and drawn at far depth. */
export const ARENA_SKY_VERTEX = /* glsl */ `
  varying vec3 vArenaSkyDirection;
  void main() {
    vArenaSkyDirection = position;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position.z = gl_Position.w;
  }
`

/** A static cloud layer projected on a virtual horizontal plane; its noise
 * is continuous at the zenith, unlike a longitude/latitude texture seam.
 * Minimal quality removes two octaves at compile time. */
export const ARENA_SKY_FRAGMENT = /* glsl */ `
  varying vec3 vArenaSkyDirection;
  uniform vec3 zenithColor;
  uniform vec3 midColor;
  uniform vec3 horizonColor;
  uniform vec3 belowColor;
  uniform vec3 cloudLight;
  uniform vec3 cloudShadow;
  uniform float cloudOpacity;
  uniform float cloudScale;

  #ifdef AD_SKY_CLOUDS
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),
      mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y);
  }
  float fbm(vec2 p) {
    float a = noise2(p);
    vec2 q = mat2(0.8,0.6,-0.6,0.8)*p*2.03+vec2(17.2,9.3);
    float b = noise2(q);
    #ifdef AD_SKY_MINIMAL
      return a*0.68+b*0.32;
    #else
      vec2 r = q*2.07+vec2(8.7,23.1);
      return a*0.53+b*0.27+noise2(r)*0.13+noise2(r*2.11)*0.07;
    #endif
  }
  #endif

  void main() {
    vec3 d = normalize(vArenaSkyDirection);
    float h = max(0.0,d.y);
    vec3 color = mix(horizonColor,midColor,smoothstep(0.0,0.38,h));
    color = mix(color,zenithColor,smoothstep(0.30,1.0,h));
    color = mix(color,belowColor,smoothstep(0.0,0.42,-d.y));
    #ifdef AD_SKY_CLOUDS
      // Avoid stretching the cloud layer infinitely near the horizon.
      vec2 p = d.xz/max(h,0.12)*cloudScale+vec2(5.4,12.7);
      float n = fbm(p);
      float coverage = smoothstep(0.51,0.69,n)*smoothstep(0.10,0.32,h);
      vec3 cloud = mix(cloudShadow,cloudLight,smoothstep(0.52,0.76,n));
      color = mix(color,cloud,coverage*cloudOpacity);
    #endif
    gl_FragColor = vec4(color,1.0);
    #include <colorspace_fragment>
  }
`
