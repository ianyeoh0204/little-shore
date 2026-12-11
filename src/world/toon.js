// A gentle anime-style "soft cel" look for the outdoor materials: the sun's diffuse falloff becomes a soft
// ramp (light → shade in a narrow band, so forms read as clean painted shapes), plus a rim of sun-coloured
// light on silhouettes — strongest when you look toward the sun (backlit leaves, glowing palm edges at
// golden hour). Applied to an explicit list of exterior materials; the interior keeps its own lighting.
// Chains any existing onBeforeCompile and extends its program cache key, so stacked patches stay distinct.
import * as THREE from 'three';

export const TOON = {
  uToon: { value: 0.85 },                     // 0 = physical Lambert … 1 = full soft ramp
  uRimColor: { value: new THREE.Color(0, 0, 0) }, // linear HDR, set per frame from the sun (world.js)
  uRimDir: { value: new THREE.Vector3(0, 1, 0) }, // world direction toward the key light
};

const LIGHTS = THREE.ShaderChunk.lights_physical_pars_fragment;
// only the diffuse term gets the ramp (the specular keeps physical N·L, so grazing glints don't flare)
const NL = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
if (!LIGHTS.includes(NL)) console.warn('toon: three.js lighting chunk changed; ramp disabled');
const LIGHTS_RAMP = (ramp) => LIGHTS.replace(NL, `float lsNL = dot( geometryNormal, directLight.direction );
	float lsRamp = smoothstep( -0.04, 0.3, lsNL ) * 0.88 + dotNL * 0.12;
	reflectedLight.directDiffuse += mix( dotNL, lsRamp, uToon * ${ramp.toFixed(2)} ) * directLight.color * BRDF_Lambert( material.diffuseColor );`);

function must(src, find, repl, what) {
  if (!src.includes(find)) { console.warn('toon: no', what); return src; }
  return src.replace(find, repl);
}

function patch(sh, { ramp, rim }) {
  sh.uniforms.uToon = TOON.uToon;
  sh.uniforms.uRimColor = TOON.uRimColor;
  sh.uniforms.uRimDir = TOON.uRimDir;
  let f = sh.fragmentShader;
  f = must(f, '#include <common>', '#include <common>\nuniform float uToon;\nuniform vec3 uRimColor, uRimDir;', 'common');
  if (ramp > 0) f = must(f, '#include <lights_physical_pars_fragment>', LIGHTS_RAMP(ramp), 'lights chunk');
  if (rim > 0) {
    f = must(f, '#include <opaque_fragment>', `{
  vec3 lsV = normalize( vViewPosition );
  float lsF = 1.0 - saturate( dot( normal, lsV ) );
  vec3 lsSun = normalize( ( viewMatrix * vec4( uRimDir, 0.0 ) ).xyz );
  float lsBack = 0.25 + 0.75 * saturate( dot( -lsV, lsSun ) * 0.6 + 0.4 );
  vec3 lsWP = cameraPosition + transpose( mat3( viewMatrix ) ) * ( -vViewPosition );
  float lsRim = smoothstep( 0.52, 0.9, lsF ) * lsBack * smoothstep( -0.12, 0.08, lsWP.y );
  outgoingLight += uRimColor * lsRim * ${rim.toFixed(2)} * ( 0.35 + 0.65 * diffuseColor.rgb );
}
#include <opaque_fragment>`, 'opaque_fragment');
  }
  sh.fragmentShader = f;
}

// ramp: 0..1 strength of the soft cel ramp; rim: 0..1 rim light amount
export function toonify(mat, { ramp = 1, rim = 1 } = {}) {
  if (!mat || mat.userData.toon || !mat.isMeshStandardMaterial) return mat;
  mat.userData.toon = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = function (sh, r) { prev.call(this, sh, r); patch(sh, { ramp, rim }); };
  mat.customProgramCacheKey = () => `${prevKey}|toon${ramp}${rim}`;
  mat.needsUpdate = true;
  return mat;
}

export function toonifyAll(list, opts) { for (const m of list) toonify(m, opts); }

// Every MeshStandardMaterial under an object (for groups built entirely from exterior materials).
export function toonifyTree(obj, opts) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) toonify(m, opts);
  });
}

// Outdoor materials only see the outdoor lights. The room's lamps and its window area light sit inside the
// hut, but every lit pixel outside would still evaluate all of them: four point lights plus an LTC area light
// across the whole beach. Here the point-light loop stops after the first two point lights (world.js keeps
// the porch lantern first and one room lamp second; that lamp's warm spill onto the sand and bushes round
// the hut is scaled up to stand in for all of them) and the area-light block is dropped.
// Interior/shared hut materials are never patched.
const BEGIN = THREE.ShaderChunk.lights_fragment_begin;
const POINT_LOOP = 'for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {';
const POINT_INFO = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
const AREA_IF = '#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )';
export const OUTDOOR_SPILL = { value: 3.0 }; // (the one room lamp outdoors stands in for the room's lamps)
function outdoorBegin() {
  const a = BEGIN.indexOf('#pragma unroll_loop_start', BEGIN.indexOf('#if ( NUM_POINT_LIGHTS > 0 )'));
  const b = BEGIN.indexOf('#pragma unroll_loop_end', a) + '#pragma unroll_loop_end'.length;
  const loop = BEGIN.slice(a, b);
  if (a < 0 || !loop.includes(POINT_LOOP) || !loop.includes(POINT_INFO) || !BEGIN.includes(AREA_IF)) return null;
  const two = loop.replace(POINT_LOOP, 'for ( int i = 0; i < 2; i ++ ) {')
    .replace(POINT_INFO, `${POINT_INFO}\n\t\t#if UNROLLED_LOOP_INDEX == 1\n\t\tdirectLight.color *= lsOutdoorSpill;\n\t\t#endif`);
  const one = loop.replace(POINT_LOOP, 'for ( int i = 0; i < 1; i ++ ) {');
  return BEGIN.slice(0, a) + `#if NUM_POINT_LIGHTS >= 2\n${two}\n#else\n${one}\n#endif` + BEGIN.slice(b).replace(AREA_IF, '#if 0');
}
const OUTDOOR_BEGIN = outdoorBegin();
if (!OUTDOOR_BEGIN) console.warn('toon: three.js lights chunk changed; outdoor light culling disabled');

export function outdoorLights(mat) {
  if (!OUTDOOR_BEGIN || !mat || mat.userData.outdoorLights || !mat.isMeshStandardMaterial) return mat;
  mat.userData.outdoorLights = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    sh.uniforms.lsOutdoorSpill = OUTDOOR_SPILL;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float lsOutdoorSpill;')
      .replace('#include <lights_fragment_begin>', OUTDOOR_BEGIN);
  };
  mat.customProgramCacheKey = () => `${prevKey}|outL`;
  mat.needsUpdate = true;
  return mat;
}
// every MeshStandardMaterial under obj, except those in `skip` (materials shared with the interior)
export function outdoorLightsTree(obj, skip = new Set()) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!skip.has(m)) outdoorLights(m);
  });
}
