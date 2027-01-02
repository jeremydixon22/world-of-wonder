import { useEffect, useImperativeHandle, useRef, forwardRef } from "react";
import * as THREE from "three";
import type { VisualQualityModeId } from "../../shared/principles";
import type { SkyMood, WorldBlueprint } from "../../shared/worldSchema";

export type StagePhase = "idle" | "wireframe" | "blooming" | "alive";

export interface WonderStageHandle {
  captureSnapshot: () => string | null;
}

interface WonderStageProps {
  blueprint: WorldBlueprint | null;
  phase: StagePhase;
  visualQuality: VisualQualityModeId;
  heroSpriteDataUrl: string | null;
  speaking: boolean;
}

/**
 * Luminous post-rain atmospheric Sky Dome rendered directly inside WebGL:
 * - Sky gradient + drifting airbrushed mist clouds
 * - Radiant hazy Sun orb matching skyMood
 * - Translucent, softly airbrushed post-rain optical rainbow arc
 * - Twinkling stars in twilight/starlight
 * Because it lives inside WebGL, printable Keepsake snapshots capture the full sky!
 */
const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyBottom;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uRainbowStrength;
  uniform float uStarStrength;
  uniform float uBloomProgress;

  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(5.2, 1.3);
      a *= 0.5;
    }
    return v;
  }

  // Smooth spectral approximation for a soft post-rain optical rainbow
  vec3 spectralColor(float t) {
    vec3 r = vec3(0.98, 0.36, 0.30);
    vec3 o = vec3(0.99, 0.68, 0.25);
    vec3 y = vec3(0.99, 0.90, 0.42);
    vec3 g = vec3(0.38, 0.85, 0.52);
    vec3 b = vec3(0.32, 0.68, 0.98);
    vec3 v = vec3(0.62, 0.44, 0.94);

    if (t < 0.2) return mix(v, b, t / 0.2);
    if (t < 0.4) return mix(b, g, (t - 0.2) / 0.2);
    if (t < 0.6) return mix(g, y, (t - 0.4) / 0.2);
    if (t < 0.8) return mix(y, o, (t - 0.6) / 0.2);
    return mix(o, r, (t - 0.8) / 0.2);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    float horizonFactor = pow(1.0 - clamp(dir.y, 0.0, 1.0), 2.1);

    // Base atmospheric gradient
    vec3 col = mix(uSkyTop, uSkyBottom, horizonFactor);

    // Drifting airbrushed post-rain mist clouds in upper sky
    vec2 cloudUv = dir.xz / (abs(dir.y) + 0.36) * 0.72 + vec2(uTime * 0.008, -uTime * 0.004);
    float clouds = fbm(cloudUv * 1.45);
    float cloudMask = smoothstep(0.42, 0.82, clouds) * smoothstep(-0.04, 0.22, dir.y) * (1.0 - smoothstep(0.55, 0.95, dir.y));
    vec3 cloudTint = mix(uSkyBottom * 1.18, uSunColor * 1.05, 0.42);
    col = mix(col, cloudTint, cloudMask * 0.42);

    // Radiant hazy golden Sun orb & misty Mie corona
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float sunCore = smoothstep(0.994, 0.9992, sunDot);
    float sunInnerHalo = pow(sunDot, 26.0) * 0.62;
    float sunOuterMist = pow(sunDot, 5.5) * 0.32;
    col += uSunColor * (sunOuterMist + sunInnerHalo) + vec3(1.0, 0.97, 0.88) * sunCore * 0.95;

    // Translucent misty airbrushed post-rain optical rainbow arching across the forward sky
    vec3 arcCenter = normalize(vec3(0.0, -0.04, -1.0));
    float arcAngle = acos(clamp(dot(dir, arcCenter), -1.0, 1.0));
    float bandT = (arcAngle - 0.32) / 0.14;
    if (bandT > -0.25 && bandT < 1.25 && dir.y > -0.02 && dir.z < -0.15) {
      float feather = smoothstep(-0.18, 0.16, bandT) * (1.0 - smoothstep(0.84, 1.18, bandT));
      float horizonSoft = smoothstep(-0.01, 0.15, dir.y);
      float mistMod = 0.72 + 0.28 * fbm(dir.xy * 5.0 + vec2(uTime * 0.03, 0.0));
      vec3 spec = spectralColor(clamp(bandT, 0.0, 1.0));
      float rainbowAlpha = feather * horizonSoft * mistMod * uRainbowStrength * (0.28 + 0.72 * uBloomProgress);
      col = mix(col, col + spec * 0.72, clamp(rainbowAlpha * 0.58, 0.0, 0.55));
    }

    // Gentle twinkling stars in twilight / starlight skies
    if (uStarStrength > 0.01 && dir.y > 0.05) {
      vec2 starGrid = floor(dir.xz / (dir.y + 0.25) * 95.0);
      float s = hash(starGrid);
      if (s > 0.992) {
        float twinkle = 0.55 + 0.45 * sin(uTime * 2.2 + s * 420.0);
        col += vec3(1.0, 0.96, 0.86) * twinkle * uStarStrength * smoothstep(0.06, 0.32, dir.y) * 0.75;
      }
    }

    // Soft glowing horizon mist seam
    float mistBand = exp(-pow((dir.y - 0.02) * 7.5, 2.0));
    col = mix(col, uSkyBottom * 1.12, mistBand * 0.35);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const TERRAIN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uRidgeHeight;
  uniform float uRiverCurve;
  uniform float uWaterLevel;
  uniform float uWireframePulse;

  varying vec3 vWorldPos;
  varying float vElevation;
  varying float vRiverDist;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float val = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      val += amp * noise(p);
      p = p * 2.03 + vec2(13.1, 7.7);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec3 pos = position;

    float distFromCenter = length(pos.xz);
    float clearing = smoothstep(1.3, 5.6, distFromCenter);

    // Organic storybook hills surrounding a central discovery clearing
    float h = fbm(pos.xz * 0.18 + vec2(uRiverCurve * 3.1, 1.4)) * uRidgeHeight * 2.3;
    h += fbm(pos.xz * 0.44) * 0.42;
    h *= clearing;

    // Gentle winding river channel curving gracefully BESIDE the central island clearing
    float riverCenter = sin(pos.z * 0.24 + uRiverCurve * 3.8) * (2.2 + uRiverCurve * 1.2) + 2.6;
    float rDist = abs(pos.x - riverCenter);
    float riverCut = smoothstep(0.45, 1.95, rDist);

    // Keep a gentle raised dry meadow knoll at the center so the focal sculpture sits on warm earth beside the stream
    float islandKeep = 1.0 - smoothstep(1.3, 3.0, distFromCenter);
    float riverDepth = mix(uWaterLevel - 0.36, h, riverCut);
    h = mix(riverDepth, max(h, uWaterLevel + 0.22), islandKeep);

    // Breathing magical wireframe wave while weaving
    float ripple = sin(distFromCenter * 2.3 - uTime * 3.8) * 0.1 * uWireframePulse;
    pos.y += h + ripple;

    vElevation = pos.y;
    vRiverDist = rDist;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const TERRAIN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBloomRadius;
  uniform float uWaterLevel;
  uniform float uWireframePulse;
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uAccentColor;
  uniform vec3 uWireframeColor;
  uniform vec3 uSkyBottomColor;
  uniform vec3 uSunDir;

  varying vec3 vWorldPos;
  varying float vElevation;
  varying float vRiverDist;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(41.2, 289.1))) * 43758.5453);
  }

  float brushNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    float r = length(vWorldPos.xz);

    // Analytical surface normal via screen-space derivatives for crisp 3D lighting
    vec3 fdx = dFdx(vWorldPos);
    vec3 fdy = dFdy(vWorldPos);
    vec3 normal = normalize(cross(fdx, fdy));
    float sunDiffuse = clamp(dot(normal, normalize(uSunDir)), 0.0, 1.0);

    // Crisp anti-aliased magical wireframe mesh with subtle triangulation
    vec2 gridCoord = vWorldPos.xz * 1.45;
    vec2 gridFract = abs(fract(gridCoord - 0.5) - 0.5) / max(fwidth(gridCoord), 0.001);
    float line = 1.0 - min(min(gridFract.x, gridFract.y), 1.0);

    float diagVal = abs(fract((gridCoord.x + gridCoord.y) - 0.5) - 0.5) / max(fwidth(gridCoord.x + gridCoord.y), 0.001);
    float diagLine = (1.0 - min(diagVal, 1.0)) * 0.4;
    float wireMask = clamp(max(line, diagLine), 0.0, 1.0);

    // Pulsing expanding magic rings while in wireframe weaving phase
    float ringWave = exp(-pow(fract(r * 0.14 - uTime * 0.42) - 0.5, 2.0) * 90.0) * uWireframePulse;

    float wireFadeOuter = 1.0 - smoothstep(11.0, 17.5, r);
    float pulse = 0.76 + 0.24 * sin(r * 1.7 - uTime * 3.1);
    vec3 wireBg = mix(vec3(0.05, 0.08, 0.15), uSkyBottomColor * 0.24, 0.35);
    vec3 wireframeStage = mix(wireBg, uWireframeColor * (1.28 * pulse), wireMask * 0.94);
    wireframeStage += uWireframeColor * ringWave * 0.45;

    // Luminous painterly-atmospheric terrain with real hill shading
    float grain = brushNoise(vWorldPos.xz * 2.5) * 0.62 + brushNoise(vWorldPos.xz * 7.8) * 0.38;
    float slopeBlend = smoothstep(-0.12, 1.55, vElevation + (grain - 0.5) * 0.42);
    vec3 groundCol = mix(uSecondaryColor, uPrimaryColor, slopeBlend);
    groundCol = mix(groundCol, uAccentColor, smoothstep(1.55, 2.9, vElevation) * 0.4);

    // Warm sun shading + golden rim highlight + subtle brushwork texture
    float shade = 0.56 + sunDiffuse * 0.68 + (grain - 0.5) * 0.14;
    groundCol *= shade;
    groundCol += uAccentColor * pow(sunDiffuse, 2.6) * 0.18;

    // Flowing sunlit river channel with animated ripple speculars
    float waterMask = 1.0 - smoothstep(uWaterLevel - 0.05, uWaterLevel + 0.09, vElevation);
    float flow = brushNoise(vec2(vWorldPos.x * 2.8, vWorldPos.z * 3.8 - uTime * 1.45));
    float spec = smoothstep(0.66, 0.9, flow) * 0.52;
    vec3 waterCol = mix(vec3(0.16, 0.42, 0.62), uSkyBottomColor, 0.48) * (0.88 + flow * 0.22);
    waterCol += uAccentColor * spec;
    vec3 paintedStage = mix(groundCol, waterCol, waterMask * 0.92);

    // Atmospheric post-rain valley mist fading smoothly into the 3D Sky Dome horizon
    float fog = smoothstep(8.2, 17.2, r);
    paintedStage = mix(paintedStage, uSkyBottomColor * 0.95, fog * 0.84);

    // Expanding golden "Pigment Wash" wave morphing wireframe -> textured world
    float waveNoise = (grain - 0.5) * 1.2;
    float edgeDist = r - (uBloomRadius + waveNoise);
    float paintedReveal = 1.0 - smoothstep(-0.85, 0.85, edgeDist);

    float glowBand =
      exp(-pow(edgeDist * 1.25, 2.0)) *
      step(0.15, uBloomRadius) *
      (1.0 - smoothstep(16.0, 19.0, uBloomRadius));

    vec3 finalCol = mix(wireframeStage, paintedStage, paintedReveal);
    finalCol += uWireframeColor * glowBand * 1.25;
    finalCol += uWireframeColor * wireMask * 0.045 * paintedReveal;

    float alpha = clamp(
      max(paintedReveal * (1.0 - smoothstep(15.2, 17.2, r)), wireFadeOuter * (0.28 + wireMask * 0.72)),
      0.0,
      1.0
    );
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((obj) => {
    const anyObj = obj as THREE.Mesh;
    if (anyObj.geometry) geometries.add(anyObj.geometry);
    if (anyObj.material) {
      if (Array.isArray(anyObj.material)) {
        anyObj.material.forEach((m) => materials.add(m));
      } else {
        materials.add(anyObj.material);
      }
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  while (root.children.length > 0) {
    root.remove(root.children[0]);
  }
}

function getSkyMoodParams(mood: SkyMood): {
  sunDir: THREE.Vector3;
  rainbowStrength: number;
  starStrength: number;
  sunIntensity: number;
} {
  switch (mood) {
    case "dawn":
      return {
        sunDir: new THREE.Vector3(-0.35, 0.22, -0.91).normalize(),
        rainbowStrength: 0.72,
        starStrength: 0.25,
        sunIntensity: 1.55,
      };
    case "sunlit":
      return {
        sunDir: new THREE.Vector3(0.24, 0.52, -0.82).normalize(),
        rainbowStrength: 0.45,
        starStrength: 0.0,
        sunIntensity: 1.85,
      };
    case "rain_mist":
      return {
        sunDir: new THREE.Vector3(0.05, 0.34, -0.94).normalize(),
        rainbowStrength: 0.95,
        starStrength: 0.05,
        sunIntensity: 1.35,
      };
    case "twilight":
      return {
        sunDir: new THREE.Vector3(0.0, 0.16, -0.98).normalize(),
        rainbowStrength: 0.82,
        starStrength: 0.75,
        sunIntensity: 1.15,
      };
    case "starlight":
      return {
        sunDir: new THREE.Vector3(-0.18, 0.42, -0.89).normalize(),
        rainbowStrength: 0.22,
        starStrength: 1.0,
        sunIntensity: 0.85,
      };
    case "golden_hour":
    default:
      return {
        sunDir: new THREE.Vector3(0.08, 0.24, -0.96).normalize(),
        rainbowStrength: 0.86,
        starStrength: 0.18,
        sunIntensity: 1.7,
      };
  }
}

function createSoftBokehTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      1,
      size / 2,
      size / 2,
      size / 2,
    );
    grad.addColorStop(0, "rgba(255, 252, 240, 1.0)");
    grad.addColorStop(0.32, "rgba(255, 232, 180, 0.72)");
    grad.addColorStop(0.7, "rgba(255, 210, 130, 0.18)");
    grad.addColorStop(1, "rgba(255, 210, 130, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildFocalSculpture(
  kind: WorldBlueprint["focalSculpture"]["kind"],
  primaryHex: string,
  accentHex: string,
  wireHex: string,
): {
  group: THREE.Group;
  solidMats: THREE.MeshStandardMaterial[];
  wireMats: THREE.LineBasicMaterial[];
} {
  const group = new THREE.Group();
  const solidMats: THREE.MeshStandardMaterial[] = [];
  const wireMats: THREE.LineBasicMaterial[] = [];

  const makePair = (
    geom: THREE.BufferGeometry,
    colorHex: string,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    emissiveBoost = 0.14,
  ) => {
    const solidMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      emissive: new THREE.Color(accentHex),
      emissiveIntensity: emissiveBoost,
      roughness: 0.42,
      metalness: 0.1,
      transparent: true,
      opacity: 0,
      flatShading: false,
    });
    const mesh = new THREE.Mesh(geom, solidMat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    group.add(mesh);
    solidMats.push(solidMat);

    const wireGeom = new THREE.EdgesGeometry(geom);
    const wireMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(wireHex),
      transparent: true,
      opacity: 0.94,
    });
    const wire = new THREE.LineSegments(wireGeom, wireMat);
    wire.position.set(...pos);
    wire.rotation.set(...rot);
    group.add(wire);
    wireMats.push(wireMat);
  };

  switch (kind) {
    case "bridge_arch": {
      makePair(
        new THREE.TorusGeometry(1.5, 0.24, 10, 28, Math.PI),
        primaryHex,
        [0, 0.1, 0],
      );
      makePair(new THREE.BoxGeometry(0.45, 0.9, 0.45), accentHex, [-1.5, 0.25, 0]);
      makePair(new THREE.BoxGeometry(0.45, 0.9, 0.45), accentHex, [1.5, 0.25, 0]);
      break;
    }
    case "floating_cloud": {
      makePair(new THREE.IcosahedronGeometry(0.95, 1), accentHex, [0, 1.85, 0], [0, 0, 0], 0.26);
      makePair(new THREE.IcosahedronGeometry(0.7, 1), primaryHex, [-0.85, 1.62, 0.15], [0, 0, 0], 0.2);
      makePair(new THREE.IcosahedronGeometry(0.68, 1), primaryHex, [0.85, 1.65, -0.1], [0, 0, 0], 0.2);
      makePair(new THREE.IcosahedronGeometry(0.52, 1), accentHex, [0.15, 2.3, 0.1], [0, 0, 0], 0.28);
      break;
    }
    case "crystal_cluster": {
      makePair(new THREE.OctahedronGeometry(0.95, 0), accentHex, [0, 1.15, 0], [0.1, 0.2, 0.05], 0.34);
      makePair(new THREE.OctahedronGeometry(0.6, 0), primaryHex, [-0.75, 0.72, 0.3], [0.25, 0, 0.3], 0.22);
      makePair(new THREE.OctahedronGeometry(0.52, 0), primaryHex, [0.7, 0.65, -0.25], [-0.2, 0.4, -0.35], 0.22);
      break;
    }
    case "ancient_tree": {
      makePair(new THREE.CylinderGeometry(0.22, 0.46, 1.85, 7), primaryHex, [0, 0.92, 0]);
      makePair(new THREE.DodecahedronGeometry(1.18, 1), accentHex, [0, 2.2, 0], [0, 0, 0], 0.2);
      makePair(new THREE.DodecahedronGeometry(0.74, 1), accentHex, [-0.84, 1.78, 0.25], [0, 0, 0], 0.18);
      makePair(new THREE.DodecahedronGeometry(0.7, 1), accentHex, [0.8, 1.88, -0.2], [0, 0, 0], 0.18);
      break;
    }
    case "constellation_orrery": {
      // Lifted well above the central terrain knoll so rotating/bobbing rings can NEVER clip ground!
      makePair(new THREE.SphereGeometry(0.48, 24, 18), accentHex, [0, 2.55, 0], [0, 0, 0], 0.46);
      makePair(new THREE.TorusGeometry(1.12, 0.045, 12, 48), wireHex, [0, 2.55, 0], [1.05, 0.3, 0], 0.3);
      makePair(new THREE.TorusGeometry(1.52, 0.036, 12, 56), primaryHex, [0, 2.55, 0], [0.62, -0.45, 0.2], 0.22);
      break;
    }
    case "silken_web": {
      // Delicate concentric glistening dewdrop web raised cleanly above the meadow
      makePair(new THREE.SphereGeometry(0.26, 20, 16), accentHex, [0, 2.05, 0], [0, 0, 0], 0.55);
      for (const r of [0.62, 1.05, 1.48]) {
        makePair(new THREE.TorusGeometry(r, 0.018, 8, 42), wireHex, [0, 2.05, 0], [0.22, 0, 0], 0.36);
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        makePair(
          new THREE.SphereGeometry(0.11, 14, 12),
          accentHex,
          [Math.cos(a) * 1.05, 2.05 + Math.sin(a) * 1.02, Math.sin(a) * 0.22],
          [0, 0, 0],
          0.6,
        );
      }
      break;
    }
    case "spiral_shell": {
      // Graceful golden-ratio Fibonacci spire (pinecone / nautilus pavilion) with warm lantern heart
      makePair(new THREE.IcosahedronGeometry(0.46, 1), accentHex, [0, 1.15, 0], [0, 0, 0], 0.55);
      const goldenAngle = 2.3999632;
      for (let i = 0; i < 18; i++) {
        const t = i / 17;
        const angle = i * goldenAngle;
        const rad = (1.0 - t * 0.68) * 0.88 + 0.18;
        const y = 0.25 + t * 2.05;
        const scaleSize = 0.38 - t * 0.16;
        makePair(
          new THREE.ConeGeometry(scaleSize, scaleSize * 1.65, 5),
          i % 3 === 0 ? accentHex : primaryHex,
          [Math.cos(angle) * rad, y, Math.sin(angle) * rad],
          [Math.sin(angle) * 0.82, angle, -Math.cos(angle) * 0.82],
          i % 3 === 0 ? 0.28 : 0.14,
        );
      }
      break;
    }
    case "layered_canyon": {
      makePair(new THREE.CylinderGeometry(1.42, 1.88, 0.46, 7), primaryHex, [0, 0.25, 0]);
      makePair(new THREE.CylinderGeometry(1.02, 1.38, 0.46, 7), accentHex, [0.1, 0.72, -0.08], [0, 0, 0], 0.22);
      makePair(new THREE.CylinderGeometry(0.58, 0.92, 0.5, 7), primaryHex, [-0.08, 1.2, 0.05]);
      break;
    }
    case "botanical_bloom":
    default: {
      makePair(new THREE.CylinderGeometry(0.14, 0.24, 1.12, 6), primaryHex, [0, 0.56, 0]);
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        makePair(
          new THREE.ConeGeometry(0.38, 0.95, 5),
          i % 2 === 0 ? accentHex : primaryHex,
          [Math.cos(angle) * 0.56, 1.38, Math.sin(angle) * 0.56],
          [Math.sin(angle) * 0.75, angle, -Math.cos(angle) * 0.75],
          0.22,
        );
      }
      makePair(new THREE.IcosahedronGeometry(0.4, 1), accentHex, [0, 1.48, 0], [0, 0, 0], 0.48);
      break;
    }
  }

  return { group, solidMats, wireMats };
}

export const WonderStage = forwardRef<WonderStageHandle, WonderStageProps>(
  function WonderStage(
    { blueprint, phase, visualQuality, heroSpriteDataUrl, speaking },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const livingSceneRef = useRef<HTMLDivElement | null>(null);
    const renderContextRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
    } | null>(null);

    const stateRef = useRef({
      blueprint,
      phase,
      visualQuality,
      speaking,
      bloomRadius: 0.0,
      targetBloomRadius: 0.0,
      pointerX: 0,
      pointerY: 0,
    });

    const sceneRefs = useRef<{
      skyUniforms?: Record<string, THREE.IUniform>;
      terrainUniforms?: Record<string, THREE.IUniform>;
      sculptureRoot?: THREE.Group;
      sculptureSolidMats: THREE.MeshStandardMaterial[];
      sculptureWireMats: THREE.LineBasicMaterial[];
      foliageGroup?: THREE.Group;
      spriteMesh?: THREE.Mesh;
      spriteMat?: THREE.MeshBasicMaterial;
      spriteTexture?: THREE.Texture | null;
      particleMat?: THREE.PointsMaterial;
      sunLight?: THREE.DirectionalLight;
      hemiLight?: THREE.HemisphereLight;
    }>({
      sculptureSolidMats: [],
      sculptureWireMats: [],
      spriteTexture: null,
    });

    // Render synchronously right before snapshot so we don't need preserveDrawingBuffer: true
    useImperativeHandle(ref, () => ({
      captureSnapshot: () => {
        const ctx = renderContextRef.current;
        if (!ctx) return null;
        try {
          ctx.renderer.render(ctx.scene, ctx.camera);
          const canvas = ctx.renderer.domElement;
          const scale = Math.min(1, 1280 / canvas.width);
          const copy = document.createElement("canvas");
          copy.width = Math.round(canvas.width * scale);
          copy.height = Math.round(canvas.height * scale);
          const ctx2d = copy.getContext("2d");
          if (!ctx2d) return null;
          ctx2d.drawImage(canvas, 0, 0, copy.width, copy.height);
          return copy.toDataURL("image/jpeg", 0.82);
        } catch {
          return null;
        }
      },
    }));

    // Effect 1: Phase + Visual Quality mode transitions
    useEffect(() => {
      stateRef.current.phase = phase;
      stateRef.current.visualQuality = visualQuality;
      stateRef.current.speaking = speaking;

      if (phase === "wireframe" || visualQuality === "wireframe_sketch") {
        // Hold crisp illuminated golden wireframe when weaving or in Wireframe mode
        stateRef.current.targetBloomRadius = 0.0;
      } else if (phase === "blooming" || phase === "alive") {
        stateRef.current.targetBloomRadius = 20.0;
      } else {
        // Keep idle welcome clean, serene golden wireframe under the sunlit rainbow sky
        stateRef.current.targetBloomRadius = 0.0;
      }
    }, [phase, visualQuality, speaking]);

    // Effect 2: Blueprint arrival — updates colors, sky dome, biome geometry, and kicks off pigment bloom
    useEffect(() => {
      stateRef.current.blueprint = blueprint;
      const refs = sceneRefs.current;
      if (
        !refs.terrainUniforms ||
        !refs.skyUniforms ||
        !refs.sculptureRoot ||
        !refs.foliageGroup
      ) {
        return;
      }
      if (!blueprint) {
        // Reset back to inviting twilight-with-rainbow idle stage
        refs.skyUniforms.uSkyTop.value.set("#15243e");
        refs.skyUniforms.uSkyBottom.value.set("#8f6250");
        refs.skyUniforms.uSunColor.value.set("#ffd98a");
        refs.skyUniforms.uRainbowStrength.value = 0.82;
        refs.skyUniforms.uStarStrength.value = 0.45;
        refs.terrainUniforms.uWireframeColor.value.set("#ffd27d");
        refs.terrainUniforms.uSkyBottomColor.value.set("#c78e67");
        disposeObject3D(refs.foliageGroup);
        disposeObject3D(refs.sculptureRoot);
        const seed = buildFocalSculpture(
          "constellation_orrery",
          "#c98b4b",
          "#f2c166",
          "#ffd27d",
        );
        refs.sculptureRoot.add(seed.group);
        refs.sculptureSolidMats = seed.solidMats;
        refs.sculptureWireMats = seed.wireMats;
        return;
      }

      // Only launch the fresh outward bloom if we're not weaving or in wireframe-only mode
      if (
        stateRef.current.phase !== "wireframe" &&
        stateRef.current.visualQuality !== "wireframe_sketch"
      ) {
        stateRef.current.bloomRadius = 0.0;
        stateRef.current.targetBloomRadius = 20.0;
      }

      const mood = getSkyMoodParams(blueprint.skyMood);

      refs.skyUniforms.uSkyTop.value.set(blueprint.palette.skyTopHex);
      refs.skyUniforms.uSkyBottom.value.set(blueprint.palette.skyBottomHex);
      refs.skyUniforms.uSunColor.value.set(blueprint.palette.accentHex);
      refs.skyUniforms.uSunDir.value.copy(mood.sunDir);
      refs.skyUniforms.uRainbowStrength.value = mood.rainbowStrength;
      refs.skyUniforms.uStarStrength.value = mood.starStrength;

      refs.terrainUniforms.uRidgeHeight.value = blueprint.terrain.ridgeHeight;
      refs.terrainUniforms.uRiverCurve.value = blueprint.terrain.riverCurve;
      refs.terrainUniforms.uWaterLevel.value = blueprint.terrain.waterLevel;
      refs.terrainUniforms.uPrimaryColor.value.set(blueprint.palette.primaryHex);
      refs.terrainUniforms.uSecondaryColor.value.set(
        blueprint.palette.secondaryHex,
      );
      refs.terrainUniforms.uAccentColor.value.set(blueprint.palette.accentHex);
      refs.terrainUniforms.uWireframeColor.value.set(
        blueprint.palette.wireframeHex,
      );
      refs.terrainUniforms.uSkyBottomColor.value.set(
        blueprint.palette.skyBottomHex,
      );
      refs.terrainUniforms.uSunDir.value.copy(mood.sunDir);

      if (refs.sunLight) {
        refs.sunLight.color.set(blueprint.palette.accentHex);
        refs.sunLight.intensity = mood.sunIntensity;
        refs.sunLight.position.copy(mood.sunDir).multiplyScalar(18);
      }
      if (refs.hemiLight) {
        refs.hemiLight.color.set(blueprint.palette.skyBottomHex);
        refs.hemiLight.groundColor.set(blueprint.palette.secondaryHex);
      }

      // Properly dispose previous sculpture GPU resources before rebuilding
      disposeObject3D(refs.sculptureRoot);
      const built = buildFocalSculpture(
        blueprint.focalSculpture.kind,
        blueprint.palette.primaryHex,
        blueprint.palette.accentHex,
        blueprint.palette.wireframeHex,
      );
      built.group.scale.setScalar(blueprint.focalSculpture.scale);
      refs.sculptureRoot.add(built.group);
      refs.sculptureSolidMats = built.solidMats;
      refs.sculptureWireMats = built.wireMats;

      // Dispose previous biome foliage GPU resources before rebuilding
      disposeObject3D(refs.foliageGroup);
      const count = Math.round(16 + blueprint.terrain.foliageDensity * 24);

      // Smooth organic multi-tone foliage & stones (eliminating N64 faceted polygon look)
      const foliageMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(blueprint.palette.secondaryHex),
        roughness: 0.72,
        flatShading: false,
      });
      const crownHighlightMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(blueprint.palette.secondaryHex).lerp(
          new THREE.Color(blueprint.palette.accentHex),
          0.28,
        ),
        roughness: 0.65,
        flatShading: false,
      });
      const trunkMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(blueprint.palette.primaryHex).multiplyScalar(0.55),
        roughness: 0.88,
        flatShading: false,
      });
      const stoneMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(blueprint.palette.primaryHex).lerp(
          new THREE.Color("#5c5a56"),
          0.35,
        ),
        roughness: 0.82,
        flatShading: false,
      });
      const accentMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(blueprint.palette.accentHex),
        emissive: new THREE.Color(blueprint.palette.accentHex),
        emissiveIntensity: 0.34,
        roughness: 0.38,
        flatShading: false,
      });

      const rockGeom = new THREE.SphereGeometry(0.36, 16, 12);
      const trunkGeom = new THREE.CylinderGeometry(0.055, 0.12, 0.78, 12);
      const pineLowerGeom = new THREE.ConeGeometry(0.46, 0.92, 16);
      const pineUpperGeom = new THREE.ConeGeometry(0.32, 0.78, 16);
      const canopyMainGeom = new THREE.SphereGeometry(0.44, 18, 14);
      const canopySideGeom = new THREE.SphereGeometry(0.31, 14, 12);
      const crystalGeom = new THREE.OctahedronGeometry(0.32, 1);

      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.27;
        const radius = 3.9 + ((i * 1.73) % 6.6);
        let x = Math.cos(angle) * radius;
        let z = Math.sin(angle) * radius;
        if (z > 4.4 && Math.abs(x) < 4.8) {
          z = -Math.abs(z);
        }
        const holder = new THREE.Group();
        holder.position.set(x, 0.22, z);
        holder.userData.radius = Math.hypot(x, z);
        const propScale = 0.84 + (i % 4) * 0.14;
        holder.userData.targetScale = propScale;

        if (i % 4 === 0) {
          const rock = new THREE.Mesh(rockGeom, stoneMat);
          rock.scale.set(1.28, 0.62, 1.05);
          holder.add(rock);
        } else if (
          blueprint.biome === "crystal_frost" ||
          blueprint.biome === "hearth_cavern"
        ) {
          const spire = new THREE.Mesh(crystalGeom, accentMat);
          spire.position.y = 0.58;
          spire.scale.set(0.76, 2.2, 0.76);
          holder.add(spire);
        } else if (
          blueprint.biome === "canopy_grove" ||
          blueprint.biome === "starlight_ridge"
        ) {
          const trunk = new THREE.Mesh(trunkGeom, trunkMat);
          trunk.position.y = 0.36;
          const lower = new THREE.Mesh(pineLowerGeom, foliageMat);
          lower.position.y = 0.94;
          const upper = new THREE.Mesh(pineUpperGeom, crownHighlightMat);
          upper.position.y = 1.48;
          holder.add(trunk, lower, upper);
        } else {
          const trunk = new THREE.Mesh(trunkGeom, trunkMat);
          trunk.position.y = 0.38;
          const crownA = new THREE.Mesh(canopyMainGeom, foliageMat);
          crownA.position.set(0, 0.96, 0);
          crownA.scale.set(1.15, 0.92, 1.12);
          const crownB = new THREE.Mesh(canopySideGeom, crownHighlightMat);
          crownB.position.set(0.28, 1.12, 0.14);
          const crownC = new THREE.Mesh(canopySideGeom, foliageMat);
          crownC.position.set(-0.26, 0.92, -0.14);
          holder.add(trunk, crownA, crownB, crownC);
        }
        holder.scale.setScalar(0.001);
        refs.foliageGroup.add(holder);
      }

      if (refs.particleMat) {
        const weatherColor =
          blueprint.weather === "soft_snow"
            ? "#f5f8ff"
            : blueprint.weather === "gentle_rain"
              ? "#a4d9ff"
              : blueprint.palette.wireframeHex;
        refs.particleMat.color.set(weatherColor);
      }
    }, [blueprint]);

    // Load Nano Banana 3 transparent storybook cutout into 3D parallax plane
    useEffect(() => {
      const refs = sceneRefs.current;
      if (!refs.spriteMesh || !refs.spriteMat) return;
      if (!heroSpriteDataUrl) {
        refs.spriteMesh.visible = false;
        refs.spriteMat.opacity = 0;
        if (refs.spriteTexture) {
          refs.spriteTexture.dispose();
          refs.spriteTexture = null;
          refs.spriteMat.map = null;
        }
        return;
      }
      let cancelled = false;
      const loader = new THREE.TextureLoader();
      loader.load(heroSpriteDataUrl, (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        if (refs.spriteTexture) refs.spriteTexture.dispose();
        tex.colorSpace = THREE.SRGBColorSpace;
        refs.spriteTexture = tex;
        refs.spriteMat!.map = tex;
        refs.spriteMat!.needsUpdate = true;
        refs.spriteMesh!.visible = true;
      });
      return () => {
        cancelled = true;
      };
    }, [heroSpriteDataUrl]);

    // Initialize WebGL scene once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(
        46,
        container.clientWidth / Math.max(container.clientHeight, 1),
        0.1,
        120,
      );
      camera.position.set(0, 4.8, 10.4);
      camera.lookAt(0, 1.35, 0);

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      container.innerHTML = "";
      container.appendChild(renderer.domElement);
      renderContextRef.current = { renderer, scene, camera };

      // 3D GLSL Luminous Sky Dome (with hazy Sun + post-rain misty rainbow!)
      const defaultSunDir = new THREE.Vector3(0.06, 0.24, -0.96).normalize();
      const skyUniforms: Record<string, THREE.IUniform> = {
        uTime: { value: 0 },
        uSkyTop: { value: new THREE.Color("#15243e") },
        uSkyBottom: { value: new THREE.Color("#8f6250") },
        uSunColor: { value: new THREE.Color("#ffd98a") },
        uSunDir: { value: defaultSunDir.clone() },
        uRainbowStrength: { value: 0.82 },
        uStarStrength: { value: 0.45 },
        uBloomProgress: { value: 0.5 },
      };
      const skyGeom = new THREE.SphereGeometry(52, 36, 24);
      const skyMat = new THREE.ShaderMaterial({
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        uniforms: skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
      });
      const skyDome = new THREE.Mesh(skyGeom, skyMat);
      scene.add(skyDome);

      // Storybook lighting: warm sky hemisphere + directional sun + glowing heart lantern + soft fill
      const hemi = new THREE.HemisphereLight("#ffe4b8", "#354a3f", 1.38);
      scene.add(hemi);
      const sun = new THREE.DirectionalLight("#ffe2a8", 1.75);
      sun.position.copy(defaultSunDir).multiplyScalar(18);
      scene.add(sun);
      const fillLight = new THREE.DirectionalLight("#b8d4f2", 0.55);
      fillLight.position.set(-9, 7, 10);
      scene.add(fillLight);
      const coreGlowLight = new THREE.PointLight("#ffd07a", 2.4, 9.5, 1.6);
      coreGlowLight.position.set(0, 1.6, 0.4);
      scene.add(coreGlowLight);

      // Expanding magical wireframe -> painted terrain mesh
      const terrainUniforms: Record<string, THREE.IUniform> = {
        uTime: { value: 0 },
        uBloomRadius: { value: 0.0 },
        uRidgeHeight: { value: 1.45 },
        uRiverCurve: { value: 0.5 },
        uWaterLevel: { value: 0.04 },
        uWireframePulse: { value: 0.4 },
        uPrimaryColor: { value: new THREE.Color("#c98b4b") },
        uSecondaryColor: { value: new THREE.Color("#4f7a5a") },
        uAccentColor: { value: new THREE.Color("#f2c166") },
        uWireframeColor: { value: new THREE.Color("#ffd27d") },
        uSkyBottomColor: { value: new THREE.Color("#c78e67") },
        uSunDir: { value: defaultSunDir.clone() },
      };

      const terrainGeom = new THREE.PlaneGeometry(36, 36, 112, 112);
      terrainGeom.rotateX(-Math.PI / 2);
      const terrainMat = new THREE.ShaderMaterial({
        vertexShader: TERRAIN_VERTEX_SHADER,
        fragmentShader: TERRAIN_FRAGMENT_SHADER,
        uniforms: terrainUniforms,
        transparent: true,
        extensions: { derivatives: true } as any,
      });
      const terrainMesh = new THREE.Mesh(terrainGeom, terrainMat);
      scene.add(terrainMesh);

      // Subtle sky wireframe lattice that brightens while weaving
      const skyWireGeom = new THREE.IcosahedronGeometry(22, 2);
      const skyWireMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color("#ffd27d"),
        wireframe: true,
        transparent: true,
        opacity: 0.08,
      });
      const skyWire = new THREE.Mesh(skyWireGeom, skyWireMat);
      scene.add(skyWire);

      // Focal sculpture group raised cleanly above terrain knoll
      const sculptureRoot = new THREE.Group();
      sculptureRoot.position.set(0, 0.45, 0);
      scene.add(sculptureRoot);

      const initialBuilt = buildFocalSculpture(
        "constellation_orrery",
        "#c98b4b",
        "#f2c166",
        "#ffd27d",
      );
      sculptureRoot.add(initialBuilt.group);

      const foliageGroup = new THREE.Group();
      scene.add(foliageGroup);

      // Transparent Nano Banana 3 Hero Storybook Cutout
      const spriteMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const spriteGeom = new THREE.PlaneGeometry(3.6, 3.6);
      const spriteMesh = new THREE.Mesh(spriteGeom, spriteMat);
      spriteMesh.position.set(0, 2.25, 0.9);
      spriteMesh.visible = false;
      scene.add(spriteMesh);

      // Atmospheric soft-bokeh wonder motes / weather droplets
      // Keep z <= 4.2 so no particle ever drifts into the camera lens (z ~ 6.9..10.4)
      const pCount = 240;
      const pPositions = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        pPositions[i * 3] = (Math.random() - 0.5) * 20;
        pPositions[i * 3 + 1] = Math.random() * 8.5 + 0.3;
        pPositions[i * 3 + 2] = Math.random() * 16.2 - 12.0;
      }
      const pGeom = new THREE.BufferGeometry();
      pGeom.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
      const bokehTexture = createSoftBokehTexture();
      const particleMat = new THREE.PointsMaterial({
        color: new THREE.Color("#ffe2a0"),
        map: bokehTexture,
        size: 0.34,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const particles = new THREE.Points(pGeom, particleMat);
      scene.add(particles);

      sceneRefs.current = {
        ...sceneRefs.current,
        skyUniforms,
        terrainUniforms,
        sculptureRoot,
        sculptureSolidMats: initialBuilt.solidMats,
        sculptureWireMats: initialBuilt.wireMats,
        foliageGroup,
        spriteMesh,
        spriteMat,
        particleMat,
        sunLight: sun,
        hemiLight: hemi,
      };

      const onPointerMove = (e: PointerEvent) => {
        const rect = container.getBoundingClientRect();
        stateRef.current.pointerX =
          ((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2;
        stateRef.current.pointerY =
          ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2;
      };
      window.addEventListener("pointermove", onPointerMove);

      const onResize = () => {
        if (!container) return;
        const w = container.clientWidth;
        const h = Math.max(container.clientHeight, 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener("resize", onResize);

      const clock = new THREE.Clock();
      let rafId = 0;
      let paused = document.hidden;

      const onVisibilityChange = () => {
        paused = document.hidden;
        if (!paused) {
          clock.getDelta();
        }
      };
      document.addEventListener("visibilitychange", onVisibilityChange);

      const animate = () => {
        rafId = requestAnimationFrame(animate);
        if (paused) return;

        const dt = Math.min(clock.getDelta(), 0.05);
        const t = clock.getElapsedTime();
        const st = stateRef.current;
        const refs = sceneRefs.current;

        // Smooth wireframe collapse (fast & dramatic) vs luminous pigment bloom sweep
        const bloomSpeed = st.phase === "wireframe" ? 3.8 : 2.15;
        st.bloomRadius +=
          (st.targetBloomRadius - st.bloomRadius) *
          Math.min(1, dt * bloomSpeed);

        const bloomNorm = THREE.MathUtils.clamp(st.bloomRadius / 16.0, 0, 1);

        skyUniforms.uTime.value = t;
        skyUniforms.uBloomProgress.value = bloomNorm;
        terrainUniforms.uTime.value = t;
        terrainUniforms.uBloomRadius.value = st.bloomRadius;
        terrainUniforms.uWireframePulse.value =
          st.phase === "wireframe" ? 1.25 : st.speaking ? 0.52 : 0.14;

        // Rotate focal sculpture & transition wireframe <-> solid smoothly (always safely clear of terrain!)
        sculptureRoot.rotation.y = t * 0.24;
        sculptureRoot.position.y = 0.45 + Math.sin(t * 1.3) * 0.08;

        // Subtle 2.5D mouse parallax on Stage 3 full-bleed high-detail scene layer
        if (livingSceneRef.current) {
          const px = (-st.pointerX * 14).toFixed(1);
          const py = (-st.pointerY * 9).toFixed(1);
          livingSceneRef.current.style.transform = `scale(1.06) translate3d(${px}px, ${py}px, 0)`;
        }

        const solidAlpha = THREE.MathUtils.clamp(
          (st.bloomRadius - 1.1) / 4.2,
          0,
          1,
        );
        const hasSprite = Boolean(spriteMesh.visible);
        for (const m of refs.sculptureSolidMats) {
          m.opacity = hasSprite ? solidAlpha * 0.3 : solidAlpha * 0.94;
        }
        for (const wm of refs.sculptureWireMats) {
          wm.opacity = THREE.MathUtils.lerp(
            0.96,
            hasSprite ? 0.16 : 0.22,
            solidAlpha,
          );
        }

        // Fade in Nano Banana 3 transparent storybook cutout smoothly
        if (spriteMesh.visible) {
          const targetSpriteAlpha =
            st.phase === "wireframe"
              ? 0.08
              : THREE.MathUtils.clamp((st.bloomRadius - 1.6) / 3.5, 0, 0.98);
          spriteMat.opacity +=
            (targetSpriteAlpha - spriteMat.opacity) * Math.min(1, dt * 3.2);
          spriteMesh.position.y = 2.25 + Math.sin(t * 1.6) * 0.11;
          spriteMesh.lookAt(camera.position);
        }

        // Pop biome props smoothly as the bloom wave passes their radius
        for (const child of foliageGroup.children) {
          const r = child.userData.radius as number;
          const targetScale = (child.userData.targetScale as number) || 1;
          const growth =
            THREE.MathUtils.clamp((st.bloomRadius - r + 0.8) / 2.2, 0.001, 1) *
            targetScale;
          child.scale.setScalar(growth);
        }

        // Weather & golden wonder motes drift
        const posAttr = pGeom.getAttribute("position") as THREE.BufferAttribute;
        const weather = st.blueprint?.weather || "fireflies";
        for (let i = 0; i < pCount; i++) {
          let y = posAttr.getY(i);
          let x = posAttr.getX(i);
          if (weather === "gentle_rain") {
            y -= dt * 4.4;
            if (y < 0.1) y = 8.4;
          } else if (weather === "soft_snow" || weather === "drifting_petals") {
            y -= dt * 0.75;
            x += Math.sin(t + i) * dt * 0.35;
            if (y < 0.1) y = 8.4;
          } else {
            y += Math.sin(t * 1.2 + i) * dt * 0.25;
            x += Math.cos(t * 0.7 + i) * dt * 0.18;
          }
          posAttr.setXYZ(i, x, y, posAttr.getZ(i));
        }
        posAttr.needsUpdate = true;

        skyWire.rotation.y = t * 0.03;
        skyWireMat.opacity = st.phase === "wireframe" ? 0.24 : 0.06;

        // Smooth parallax camera breathing
        const zoom = st.blueprint?.terrain.scaleZoom || 1.0;
        const targetCamX = st.pointerX * 1.4 + Math.sin(t * 0.22) * 0.42;
        const targetCamY = (4.8 - st.pointerY * 0.6) / zoom;
        const targetCamZ = 10.4 / zoom;
        camera.position.x += (targetCamX - camera.position.x) * dt * 2.2;
        camera.position.y += (targetCamY - camera.position.y) * dt * 2.2;
        camera.position.z += (targetCamZ - camera.position.z) * dt * 2.2;
        camera.lookAt(0, 1.35, 0);

        renderer.render(scene, camera);
      };

      animate();

      return () => {
        cancelAnimationFrame(rafId);
        document.removeEventListener("visibilitychange", onVisibilityChange);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("resize", onResize);
        disposeObject3D(sculptureRoot);
        disposeObject3D(foliageGroup);
        skyGeom.dispose();
        skyMat.dispose();
        terrainGeom.dispose();
        terrainMat.dispose();
        skyWireGeom.dispose();
        skyWireMat.dispose();
        spriteGeom.dispose();
        spriteMat.dispose();
        if (sceneRefs.current.spriteTexture) {
          sceneRefs.current.spriteTexture.dispose();
        }
        pGeom.dispose();
        bokehTexture.dispose();
        particleMat.dispose();
        renderer.dispose();
        renderContextRef.current = null;
      };
    }, []);

    const showFullBleedScene =
      Boolean(heroSpriteDataUrl) &&
      phase !== "wireframe" &&
      visualQuality !== "wireframe_sketch" &&
      visualQuality !== "stylized_diorama";

    return (
      <div className="wonder-stage">
        <div ref={mountRef} className="wonder-canvas-mount" />
        {heroSpriteDataUrl && (
          <div
            ref={livingSceneRef}
            className={`living-scene-backdrop ${showFullBleedScene ? "is-visible" : ""}`}
            style={{ backgroundImage: `url(${heroSpriteDataUrl})` }}
            aria-hidden="true"
          />
        )}
      </div>
    );
  },
);
