import * as THREE from 'three';

// Uniforms every surface shares, so the whole world changes light together.
export const U = {
  uTime: { value: 0 },
  uHorizon: { value: new THREE.Color() },
  uZenith: { value: new THREE.Color() },
  uSunCol: { value: new THREE.Color() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uFog: { value: 0.01 },
  uStars: { value: 0 },
  uThread: { value: new THREE.Color('#ff2a10') },
};

export const FOG = /* glsl */`
uniform vec3 uHorizon, uZenith, uSunCol, uSunDir; uniform float uFog;
vec3 airlight(vec3 dir){
  float s = pow(max(dot(dir, uSunDir), 0.), 7.);
  return uHorizon + uSunCol * s * .16;
}
vec3 addFog(vec3 c, vec3 wp){
  vec3 v = wp - cameraPosition; float d = length(v);
  float low = exp(-max(wp.y, 0.) * .028);
  float f = 1. - exp(-pow(d * uFog, 1.7) * mix(.55, 1., low));
  return mix(c, airlight(v / d), clamp(f, 0., 1.));
}`;

// Give a stock three.js material this world's air, plus optional extra code.
export function weather(mat, { uniforms = {}, vertexHead = '', vertex = '', head = '', color = '', normal = '', emissive = '', final = '', noFog = false } = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP;\n${vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n vec4 wp4 = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n wp4 = instanceMatrix * wp4;\n#endif\n vWP = (modelMatrix * wp4).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP; uniform float uTime; uniform vec3 uThread;\n${FOG}\n${head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emissive}`)
      .replace('#include <opaque_fragment>', `${final}\n${noFog ? '' : 'outgoingLight = addFog(outgoingLight, vWP);'}\n#include <opaque_fragment>`);
  };
  // same onBeforeCompile source, different injected code: tell three they differ
  const key = [vertexHead, vertex, head, color, normal, emissive, final].join('|');
  mat.customProgramCacheKey = () => key;
  return mat;
}
