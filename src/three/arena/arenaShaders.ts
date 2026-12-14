/** Procedural material patterns on the render-only arena mesh. */
function insert(source: string, token: string, suffix: string) {
  if (!source.includes(token)) throw new Error(`Arena shader chunk missing: ${token}`)
  return source.replace(token, token + suffix)
}

export type ArenaPatternKind = 'bank' | 'wall' | 'ceiling' | 'net' | 'field'

export function injectArenaPattern(
  vertexShader: string,
  fragmentShader: string,
  kind: ArenaPatternKind,
) {
  const mapped = kind === 'bank' || kind === 'wall'
  const chart = kind === 'wall' || kind === 'net'
  const vertex = insert(
    insert(
      vertexShader,
      '#include <common>',
      `
    varying vec3 adArenaPoint;
    varying vec3 adArenaNormal;
    ${mapped ? 'attribute vec2 adSurfaceUV; varying vec2 adSurface;' : ''}
    ${chart ? 'attribute vec3 adPatternUV; varying vec3 adPattern;' : ''}
  `,
    ),
    '#include <begin_vertex>',
    `
    adArenaPoint=(modelMatrix*vec4(transformed,1.0)).xyz;
    adArenaNormal=normalize(mat3(modelMatrix)*normal);
    ${mapped ? 'adSurface=adSurfaceUV;' : ''}
    ${chart ? 'adPattern=adPatternUV;' : ''}
  `,
  )
  const declarations = `
    varying vec3 adArenaPoint;
    varying vec3 adArenaNormal;
    uniform float adUU;
    ${mapped ? 'varying vec2 adSurface;' : ''}
    ${chart ? 'varying vec3 adPattern;' : ''}
    float adLine(float d, float halfWidth) {
      float aa=max(fwidth(d),0.25);
      return 1.0-smoothstep(max(0.0,halfWidth-aa),halfWidth+aa,abs(d));
    }
  `
  if (kind === 'bank') {
    const fragment = insert(
      insert(
        fragmentShader,
        '#include <common>',
        declarations +
          `
      uniform float adPanel;
      uniform float adRivetRadius;
      uniform float adBankTop;
      // Returns seam, bolt head, lit bevel and dark bevel. Analytic pattern
      // stays independent of triangle density, textures and asset loading.
      vec4 adPanelPattern(vec2 uv) {
        float phase=fract(uv.x/adPanel);
        float seam=adLine(min(phase,1.0-phase)*adPanel,2.0);
        float edge=min(abs(uv.y-4.0),abs(uv.y-adBankTop+4.0));
        seam=max(seam,adLine(edge,1.5));
        vec2 d=vec2((fract(uv.x/adPanel+0.5)-0.5)*adPanel,
          uv.y-(uv.y<adBankTop*0.5?30.0:adBankTop-30.0));
        // Two rivets per panel seam, offset so the seam does not bisect them.
        d.x=abs(d.x)-22.0;
        float radius=length(d);
        float aa=max(fwidth(radius),0.4);
        float head=1.0-smoothstep(adRivetRadius-aa,adRivetRadius+aa,radius);
        float bevel=head*smoothstep(adRivetRadius*0.5,adRivetRadius,radius);
        float light=clamp(dot(d/max(radius,0.01),normalize(vec2(-0.5,1.0))),0.0,1.0);
        float dark=clamp(dot(d/max(radius,0.01),normalize(vec2(0.5,-1.0))),0.0,1.0);
        return vec4(seam,head,bevel*light,bevel*dark);
      }
    `,
      ),
      '#include <color_fragment>',
      `
      vec3 p=adArenaPoint/adUU;
      // One unwrapped perimeter coordinate, no triplanar blending or duplicate seams.
      vec4 detail=adPanelPattern(adSurface);
      float team=smoothstep(-350.0,350.0,p.z);
      vec3 tint=mix(vec3(0.31,0.17,0.09),vec3(0.10,0.23,0.39),team);
      float brushed=0.965+0.035*sin(adSurface.y*0.37)*clamp(1.0-fwidth(adSurface.y)*0.37,0.0,1.0);
      diffuseColor.rgb=mix(diffuseColor.rgb,tint,0.17)*brushed;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.026,0.037,0.047),detail.x*0.76);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.27,0.32,0.37),detail.y);
      diffuseColor.rgb+=detail.z*vec3(0.32,0.34,0.36);
      diffuseColor.rgb*=1.0-detail.w*0.55;
      // Team accent remains thin, leaving the curved bank mostly neutral.
      float trim=adLine(adSurface.y-(adBankTop-8.0),3.5);
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(0.65,0.20,0.035),vec3(0.04,0.30,0.70),team),trim);
    `,
    )
    return { vertexShader: vertex, fragmentShader: fragment }
  }
  if (kind !== 'field') {
    const fragment = insert(
      insert(
        fragmentShader,
        '#include <common>',
        declarations +
          `
      uniform float adCell;
      uniform float adLineWidth;
      uniform float adBaseAlpha;
      uniform float adGridAlpha;
      float adGrid(vec2 p) {
        vec2 d=abs(fract(p/adCell+0.5)-0.5)*adCell;
        return max(adLine(d.x,adLineWidth*0.5),adLine(d.y,adLineWidth*0.5));
      }
      ${
        kind === 'net'
          ? `float adNet(vec2 p) {
        vec2 q=vec2(p.x+p.y,p.y-p.x)*0.70710678;
        vec2 footprint=fwidth(q);
        float coarse=smoothstep(adCell*0.25,adCell*0.75,max(footprint.x,footprint.y));
        float coverage=clamp(adLineWidth/adCell,0.0,1.0);
        return mix(adGrid(q),1.0-(1.0-coverage)*(1.0-coverage),coarse);
      }`
          : ''
      }
      ${kind === 'wall' ? 'uniform float adGlassEndV;' : ''}
    `,
      ),
      '#include <color_fragment>',
      `
      vec3 p=adArenaPoint/adUU;
      ${
        kind === 'wall'
          ? `// Continuous perimeter rail at the ceiling tangent.
      float grid=adGrid(vec2(adSurface.x,adPattern.x));
      grid=max(grid,adLine(adGlassEndV-adPattern.x,8.0));`
          : kind === 'net'
            ? 'float grid=adNet(adPattern.yz);'
            : 'float grid=adGrid(p.xz);'
      }
      diffuseColor.a=mix(adBaseAlpha,adGridAlpha,grid);
      diffuseColor.rgb*=mix(0.55,1.0,grid);
    `,
    )
    return { vertexShader: vertex, fragmentShader: fragment }
  }
  const fragment = insert(
    insert(
      fragmentShader,
      '#include <common>',
      declarations +
        `
    uniform float adHalfLength;
    uniform float adGoalHalfWidth;
    uniform float adCenterRadius;
    uniform float adMarkWidth;
  `,
    ),
    '#include <color_fragment>',
    `
    vec2 p=adArenaPoint.xz/adUU;
    float stripe=step(0.5,fract(p.y/1280.0));
    diffuseColor.rgb*=mix(0.86,1.06,stripe);
    // Subtle procedural mowing detail; attenuate before it aliases.
    float grain=sin(p.x*0.11)*sin(p.y*0.13);
    float grainAA=1.0-smoothstep(0.5,2.0,max(fwidth(p.x)*0.11,fwidth(p.y)*0.13));
    diffuseColor.rgb*=1.0+0.035*grain*grainAA;
    float team=smoothstep(-350.0,350.0,p.y);
    diffuseColor.rgb*=mix(vec3(1.035,0.985,0.96),vec3(0.96,1.015,1.045),team);
    float midfield=adLine(p.y,adMarkWidth*0.5);
    float circle=adLine(length(p)-adCenterRadius,adMarkWidth*0.5);
    float dotMark=1.0-smoothstep(29.0,35.0,length(p));
    float goalLine=adLine(abs(p.y)-(adHalfLength-48.0),adMarkWidth*0.5)*(1.0-smoothstep(adGoalHalfWidth-105.0,adGoalHalfWidth-85.0,abs(p.x)));
    float marking=max(max(midfield,circle),max(dotMark,goalLine));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.9),marking);
  `,
  )
  return { vertexShader: vertex, fragmentShader: fragment }
}
