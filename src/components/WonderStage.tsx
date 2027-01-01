import { useEffect, useImperativeHandle, useRef, forwardRef } from "react";
import * as THREE from "three";
import type { WorldBlueprint } from "../../shared/worldSchema";

export type StagePhase = "idle" | "wireframe" | "blooming" | "alive";

export interface WonderStageHandle {
  captureSnapshot: () => string | null;
}

interface WonderStageProps {
  blueprint: WorldBlueprint | null;
  phase: StagePhase;
  heroSpriteDataUrl: string | null;
  bloomTrigger: number;
  speaking: boolean;
}

const TERRAIN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uRidgeHeight;
  uniform float uRiverCurve;
  uniform float uWireframePulse;

  varying vec3 vWorldPos;
  varying vec2 vUv;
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
    vUv = uv;
    vec3 pos = position;

    float distFromCenter = length(pos.xz);
    float clearing = smoothstep(1.2, 5.5, distFromCenter);

    // Organic hills around a central storybook clearing
    float h = fbm(pos.xz * 0.19 + vec2(uRiverCurve * 3.1, 1.4)) * uRidgeHeight * 2.2;
    h += fbm(pos.xz * 0.45) * 0.45;
    h *= clearing;

    // Gentle winding river valley groove
    float riverCenter = sin(pos.z * 0.28 + uRiverCurve * 4.0) * (1.8 + uRiverCurve * 1.4);
    float rDist = abs(pos.x - riverCenter);
    float riverCut = smoothstep(0.5, 2.6, rDist);
    h = mix(-0.32, h, riverCut);

    // Subtle breathing wave during wireframe awakening
    float ripple = sin(distFromCenter * 2.4 - uTime * 3.6) * 0.08 * uWireframePulse;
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
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uAccentColor;
  uniform vec3 uWireframeColor;
  uniform vec3 uSkyBottomColor;

  varying vec3 vWorldPos;
  varying vec2 vUv;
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

    // Crisp magical glowing wireframe grid
    vec2 gridCoord = vWorldPos.xz * 1.45;
    vec2 gridFract = abs(fract(gridCoord - 0.5) - 0.5) / max(fwidth(gridCoord), 0.001);
    float line = 1.0 - min(min(gridFract.x, gridFract.y), 1.0);

    // Diagonal triangulation whisper for true 3D mesh magic
    float diagVal = abs(fract((gridCoord.x + gridCoord.y) - 0.5) - 0.5) / max(fwidth(gridCoord.x + gridCoord.y), 0.001);
    float diagLine = (1.0 - min(diagVal, 1.0)) * 0.42;
    float wireMask = clamp(max(line, diagLine), 0.0, 1.0);

    // Expanding magical wireframe visibility envelope
    float wireFadeOuter = 1.0 - smoothstep(10.5, 16.5, r);
    float pulse = 0.72 + 0.28 * sin(r * 1.8 - uTime * 3.0);
    vec3 wireBg = mix(vec3(0.06, 0.08, 0.14), uSkyBottomColor * 0.22, 0.35);
    vec3 wireframeStage = mix(wireBg, uWireframeColor * (1.25 * pulse), wireMask * 0.92);

    // Painterly storybook terrain texture (watercolor / gouache brushwork)
    float grain = brushNoise(vWorldPos.xz * 2.8) * 0.6 + brushNoise(vWorldPos.xz * 8.5) * 0.4;
    float slopeBlend = smoothstep(-0.1, 1.5, vElevation + (grain - 0.5) * 0.45);
    vec3 groundCol = mix(uSecondaryColor, uPrimaryColor, slopeBlend);
    groundCol = mix(groundCol, uAccentColor, smoothstep(1.6, 2.8, vElevation) * 0.38);

    // Warm painterly sun highlight + paper grain
    float lightDir = clamp(0.65 + vElevation * 0.25 + (grain - 0.5) * 0.18, 0.35, 1.25);
    groundCol *= lightDir;

    // Shimmering river water inside carved valley channel
    float waterMask = 1.0 - smoothstep(uWaterLevel - 0.05, uWaterLevel + 0.14, vElevation);
    float shimmer = 0.85 + 0.15 * sin(vWorldPos.z * 3.5 + uTime * 2.4 + grain * 4.0);
    vec3 waterCol = mix(vec3(0.16, 0.39, 0.56), uSkyBottomColor, 0.42) * shimmer;
    vec3 paintedStage = mix(groundCol, waterCol, waterMask * 0.92);

    // Soft atmospheric distance mist
    float fog = smoothstep(8.5, 17.5, r);
    paintedStage = mix(paintedStage, uSkyBottomColor * 0.88, fog * 0.72);

    // Expanding "Pigment Wash" boundary wave from wireframe -> painted world!
    float waveNoise = (grain - 0.5) * 1.15;
    float edgeDist = r - (uBloomRadius + waveNoise);
    float paintedReveal = 1.0 - smoothstep(-0.9, 0.9, edgeDist);

    // Golden-ochre glowing pigment wavefront ring
    float glowBand = exp(-pow(edgeDist * 1.35, 2.0)) * step(0.15, uBloomRadius) * (1.0 - smoothstep(15.5, 18.0, uBloomRadius));

    vec3 finalCol = mix(wireframeStage, paintedStage, paintedReveal);
    finalCol += uWireframeColor * glowBand * 1.15;

    // Faint residual golden contour lines softly pulsing even inside painted world
    finalCol += uWireframeColor * wireMask * 0.05 * paintedReveal;

    float alpha = clamp(max(paintedReveal, wireFadeOuter * (0.28 + wireMask * 0.72)), 0.0, 1.0);
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

function buildFocalSculpture(
  kind: WorldBlueprint["focalSculpture"]["kind"],
  primaryHex: string,
  accentHex: string,
  wireHex: string,
): { group: THREE.Group; solidMats: THREE.MeshStandardMaterial[]; wireMats: THREE.LineBasicMaterial[] } {
  const group = new THREE.Group();
  const solidMats: THREE.MeshStandardMaterial[] = [];
  const wireMats: THREE.LineBasicMaterial[] = [];

  const makePair = (
    geom: THREE.BufferGeometry,
    colorHex: string,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
  ) => {
    const solidMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.58,
      metalness: 0.08,
      transparent: true,
      opacity: 0,
      flatShading: true,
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
      opacity: 0.92,
    });
    const wire = new THREE.LineSegments(wireGeom, wireMat);
    wire.position.set(...pos);
    wire.rotation.set(...rot);
    group.add(wire);
    wireMats.push(wireMat);
  };

  switch (kind) {
    case "bridge_arch": {
      makePair(new THREE.TorusGeometry(1.5, 0.24, 10, 28, Math.PI), primaryHex, [0, 0.1, 0]);
      makePair(new THREE.BoxGeometry(0.45, 0.9, 0.45), accentHex, [-1.5, 0.25, 0]);
      makePair(new THREE.BoxGeometry(0.45, 0.9, 0.45), accentHex, [1.5, 0.25, 0]);
      break;
    }
    case "floating_cloud": {
      makePair(new THREE.IcosahedronGeometry(0.95, 1), accentHex, [0, 1.8, 0]);
      makePair(new THREE.IcosahedronGeometry(0.7, 1), primaryHex, [-0.85, 1.6, 0.15]);
      makePair(new THREE.IcosahedronGeometry(0.68, 1), primaryHex, [0.85, 1.65, -0.1]);
      makePair(new THREE.IcosahedronGeometry(0.52, 1), accentHex, [0.15, 2.25, 0.1]);
      break;
    }
    case "crystal_cluster": {
      makePair(new THREE.OctahedronGeometry(0.95, 0), accentHex, [0, 1.15, 0], [0.1, 0.2, 0.05]);
      makePair(new THREE.OctahedronGeometry(0.6, 0), primaryHex, [-0.75, 0.72, 0.3], [0.25, 0, 0.3]);
      makePair(new THREE.OctahedronGeometry(0.52, 0), primaryHex, [0.7, 0.65, -0.25], [-0.2, 0.4, -0.35]);
      break;
    }
    case "ancient_tree": {
      makePair(new THREE.CylinderGeometry(0.22, 0.44, 1.8, 7), primaryHex, [0, 0.9, 0]);
      makePair(new THREE.DodecahedronGeometry(1.15, 1), accentHex, [0, 2.15, 0]);
      makePair(new THREE.DodecahedronGeometry(0.72, 1), accentHex, [-0.82, 1.75, 0.25]);
      makePair(new THREE.DodecahedronGeometry(0.68, 1), accentHex, [0.78, 1.85, -0.2]);
      break;
    }
    case "constellation_orrery": {
      makePair(new THREE.IcosahedronGeometry(0.55, 1), accentHex, [0, 1.55, 0]);
      makePair(new THREE.TorusGeometry(1.25, 0.05, 8, 36), wireHex, [0, 1.55, 0], [1.1, 0.3, 0]);
      makePair(new THREE.TorusGeometry(1.75, 0.04, 8, 40), primaryHex, [0, 1.55, 0], [0.65, -0.5, 0.2]);
      break;
    }
    case "spiral_shell": {
      makePair(new THREE.TorusKnotGeometry(0.82, 0.24, 64, 10, 2, 3), primaryHex, [0, 1.25, 0]);
      makePair(new THREE.IcosahedronGeometry(0.32, 0), accentHex, [0, 1.25, 0]);
      break;
    }
    case "layered_canyon": {
      makePair(new THREE.CylinderGeometry(1.4, 1.85, 0.45, 7), primaryHex, [0, 0.25, 0]);
      makePair(new THREE.CylinderGeometry(1.0, 1.35, 0.45, 7), accentHex, [0.1, 0.72, -0.08]);
      makePair(new THREE.CylinderGeometry(0.55, 0.9, 0.5, 7), primaryHex, [-0.08, 1.2, 0.05]);
      break;
    }
    case "botanical_bloom":
    default: {
      makePair(new THREE.CylinderGeometry(0.14, 0.24, 1.1, 6), primaryHex, [0, 0.55, 0]);
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        makePair(
          new THREE.ConeGeometry(0.38, 0.95, 5),
          i % 2 === 0 ? accentHex : primaryHex,
          [Math.cos(angle) * 0.55, 1.35, Math.sin(angle) * 0.55],
          [Math.sin(angle) * 0.75, angle, -Math.cos(angle) * 0.75],
        );
      }
      makePair(new THREE.IcosahedronGeometry(0.38, 1), accentHex, [0, 1.45, 0]);
      break;
    }
  }

  return { group, solidMats, wireMats };
}

export const WonderStage = forwardRef<WonderStageHandle, WonderStageProps>(
  function WonderStage(
    { blueprint, phase, heroSpriteDataUrl, bloomTrigger, speaking },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

    const stateRef = useRef({
      blueprint,
      phase,
      speaking,
      bloomRadius: 0,
      targetBloomRadius: 0,
      pointerX: 0,
      pointerY: 0,
    });

    const sceneRefs = useRef<{
      terrainUniforms?: Record<string, THREE.IUniform>;
      sculptureRoot?: THREE.Group;
      sculptureSolidMats: THREE.MeshStandardMaterial[];
      sculptureWireMats: THREE.LineBasicMaterial[];
      foliageGroup?: THREE.Group;
      spriteMesh?: THREE.Mesh;
      spriteMat?: THREE.MeshBasicMaterial;
      particles?: THREE.Points;
      particleMat?: THREE.PointsMaterial;
      sunLight?: THREE.DirectionalLight;
      hemiLight?: THREE.HemisphereLight;
      skyBgTop: THREE.Color;
      skyBgBottom: THREE.Color;
    }>({
      sculptureSolidMats: [],
      sculptureWireMats: [],
      skyBgTop: new THREE.Color("#162338"),
      skyBgBottom: new THREE.Color("#3a2f40"),
    });

    useImperativeHandle(ref, () => ({
      captureSnapshot: () => {
        const renderer = rendererRef.current;
        if (!renderer) return null;
        try {
          return renderer.domElement.toDataURL("image/jpeg", 0.86);
        } catch {
          return null;
        }
      },
    }));

    // Sync props into animation state
    useEffect(() => {
      stateRef.current.blueprint = blueprint;
      stateRef.current.phase = phase;
      stateRef.current.speaking = speaking;

      if (phase === "wireframe") {
        stateRef.current.bloomRadius = 0.05;
        stateRef.current.targetBloomRadius = 1.1;
      } else if (phase === "blooming" || phase === "alive") {
        stateRef.current.targetBloomRadius = 19.0;
      } else {
        stateRef.current.targetBloomRadius = 4.2;
      }
    }, [blueprint, phase, speaking, bloomTrigger]);

    // Update Three.js materials & procedural geometry whenever blueprint changes
    useEffect(() => {
      const refs = sceneRefs.current;
      if (!refs.terrainUniforms || !refs.sculptureRoot || !refs.foliageGroup) return;

      const bp = blueprint;
      if (!bp) return;

      // Reset bloom ripple on every new blueprint so user watches wireframe -> pigment bloom!
      stateRef.current.bloomRadius = 0.0;
      stateRef.current.targetBloomRadius = 19.0;

      refs.terrainUniforms.uRidgeHeight.value = bp.terrain.ridgeHeight;
      refs.terrainUniforms.uRiverCurve.value = bp.terrain.riverCurve;
      refs.terrainUniforms.uWaterLevel.value = bp.terrain.waterLevel;
      refs.terrainUniforms.uPrimaryColor.value.set(bp.palette.primaryHex);
      refs.terrainUniforms.uSecondaryColor.value.set(bp.palette.secondaryHex);
      refs.terrainUniforms.uAccentColor.value.set(bp.palette.accentHex);
      refs.terrainUniforms.uWireframeColor.value.set(bp.palette.wireframeHex);
      refs.terrainUniforms.uSkyBottomColor.value.set(bp.palette.skyBottomHex);

      refs.skyBgTop.set(bp.palette.skyTopHex);
      refs.skyBgBottom.set(bp.palette.skyBottomHex);

      if (refs.sunLight) {
        refs.sunLight.color.set(bp.palette.accentHex);
        refs.sunLight.intensity =
          bp.skyMood === "starlight" || bp.skyMood === "twilight" ? 0.9 : 1.75;
      }
      if (refs.hemiLight) {
        refs.hemiLight.color.set(bp.palette.skyBottomHex);
        refs.hemiLight.groundColor.set(bp.palette.secondaryHex);
      }

      // Rebuild focal procedural wireframe-to-solid sculpture
      while (refs.sculptureRoot.children.length > 0) {
        refs.sculptureRoot.remove(refs.sculptureRoot.children[0]);
      }
      const built = buildFocalSculpture(
        bp.focalSculpture.kind,
        bp.palette.primaryHex,
        bp.palette.accentHex,
        bp.palette.wireframeHex,
      );
      built.group.scale.setScalar(bp.focalSculpture.scale);
      refs.sculptureRoot.add(built.group);
      refs.sculptureSolidMats = built.solidMats;
      refs.sculptureWireMats = built.wireMats;

      // Rebuild gentle storybook trees / stones around the valley rim
      while (refs.foliageGroup.children.length > 0) {
        refs.foliageGroup.remove(refs.foliageGroup.children[0]);
      }
      const count = Math.round(14 + bp.terrain.foliageDensity * 22);
      const treeMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(bp.palette.secondaryHex),
        roughness: 0.85,
        flatShading: true,
      });
      const trunkMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(bp.palette.primaryHex).multiplyScalar(0.65),
        roughness: 0.9,
        flatShading: true,
      });
      const stoneMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(bp.palette.primaryHex),
        roughness: 0.85,
        flatShading: true,
      });

      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.27;
        const radius = 3.8 + ((i * 1.73) % 6.2);
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const holder = new THREE.Group();
        holder.position.set(x, 0.25, z);
        holder.userData.radius = radius;

        if (i % 3 === 0) {
          const rock = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.32 + (i % 4) * 0.08, 0),
            stoneMat,
          );
          rock.scale.set(1.2, 0.72, 1.0);
          holder.add(rock);
        } else {
          const trunk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.11, 0.65, 5),
            trunkMat,
          );
          trunk.position.y = 0.32;
          const crown = new THREE.Mesh(
            new THREE.ConeGeometry(0.42 + (i % 3) * 0.1, 1.15, 6),
            treeMat,
          );
          crown.position.y = 0.95;
          holder.add(trunk, crown);
        }
        holder.scale.setScalar(0.001);
        refs.foliageGroup.add(holder);
      }

      if (refs.particleMat) {
        const weatherColor =
          bp.weather === "soft_snow"
            ? "#f5f8ff"
            : bp.weather === "gentle_rain"
              ? "#9fd3f5"
              : bp.palette.wireframeHex;
        refs.particleMat.color.set(weatherColor);
      }
    }, [blueprint, bloomTrigger]);

    // Load Nano Banana 3 transparent storybook hero sprite into 3D parallax plane
    useEffect(() => {
      const refs = sceneRefs.current;
      if (!refs.spriteMesh || !refs.spriteMat) return;
      if (!heroSpriteDataUrl) {
        refs.spriteMesh.visible = false;
        refs.spriteMat.opacity = 0;
        return;
      }
      const loader = new THREE.TextureLoader();
      loader.load(heroSpriteDataUrl, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        refs.spriteMat!.map = tex;
        refs.spriteMat!.needsUpdate = true;
        refs.spriteMesh!.visible = true;
      });
    }, [heroSpriteDataUrl]);

    // Initialize Three.js WebGL scene once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(
        46,
        container.clientWidth / Math.max(container.clientHeight, 1),
        0.1,
        100,
      );
      camera.position.set(0, 5.1, 10.6);
      camera.lookAt(0, 1.0, 0);

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      container.innerHTML = "";
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      // Warm storybook lighting
      const hemi = new THREE.HemisphereLight("#f7d9aa", "#2a3b34", 1.15);
      scene.add(hemi);
      const sun = new THREE.DirectionalLight("#ffe2a8", 1.5);
      sun.position.set(7, 11, 6);
      scene.add(sun);

      // Expanding magical wireframe -> painted terrain mesh
      const terrainUniforms: Record<string, THREE.IUniform> = {
        uTime: { value: 0 },
        uBloomRadius: { value: 0 },
        uRidgeHeight: { value: 1.45 },
        uRiverCurve: { value: 0.5 },
        uWaterLevel: { value: 0.04 },
        uWireframePulse: { value: 0.4 },
        uPrimaryColor: { value: new THREE.Color("#c98b4b") },
        uSecondaryColor: { value: new THREE.Color("#4f7a5a") },
        uAccentColor: { value: new THREE.Color("#f2c166") },
        uWireframeColor: { value: new THREE.Color("#ffd27d") },
        uSkyBottomColor: { value: new THREE.Color("#e8b67d") },
      };

      const terrainGeom = new THREE.PlaneGeometry(34, 34, 112, 112);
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

      // Subtle golden sky wireframe dome that shimmers softly in the distance
      const skyWireGeom = new THREE.IcosahedronGeometry(22, 2);
      const skyWireMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color("#ffd27d"),
        wireframe: true,
        transparent: true,
        opacity: 0.09,
      });
      const skyWire = new THREE.Mesh(skyWireGeom, skyWireMat);
      scene.add(skyWire);

      // Focal sculpture group
      const sculptureRoot = new THREE.Group();
      sculptureRoot.position.set(0, 0.2, 0);
      scene.add(sculptureRoot);

      // Default welcoming wireframe seed sculpture
      const initialBuilt = buildFocalSculpture(
        "constellation_orrery",
        "#c98b4b",
        "#f2c166",
        "#ffd27d",
      );
      sculptureRoot.add(initialBuilt.group);

      // Foliage container
      const foliageGroup = new THREE.Group();
      scene.add(foliageGroup);

      // Transparent Nano Banana 3 Hero Storybook Plane
      const spriteMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const spriteMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 3.5), spriteMat);
      spriteMesh.position.set(0, 2.25, 0.9);
      spriteMesh.visible = false;
      scene.add(spriteMesh);

      // Drifting golden wonder motes / weather particles
      const pCount = 260;
      const pPositions = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        pPositions[i * 3] = (Math.random() - 0.5) * 20;
        pPositions[i * 3 + 1] = Math.random() * 8 + 0.3;
        pPositions[i * 3 + 2] = (Math.random() - 0.5) * 20;
      }
      const pGeom = new THREE.BufferGeometry();
      pGeom.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
      const particleMat = new THREE.PointsMaterial({
        color: new THREE.Color("#ffd98a"),
        size: 0.13,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const particles = new THREE.Points(pGeom, particleMat);
      scene.add(particles);

      sceneRefs.current = {
        ...sceneRefs.current,
        terrainUniforms,
        sculptureRoot,
        sculptureSolidMats: initialBuilt.solidMats,
        sculptureWireMats: initialBuilt.wireMats,
        foliageGroup,
        spriteMesh,
        spriteMat,
        particles,
        particleMat,
        sunLight: sun,
        hemiLight: hemi,
      };

      const onPointerMove = (e: PointerEvent) => {
        const rect = container.getBoundingClientRect();
        stateRef.current.pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        stateRef.current.pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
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

      const animate = () => {
        rafId = requestAnimationFrame(animate);
        const dt = Math.min(clock.getDelta(), 0.05);
        const t = clock.getElapsedTime();
        const st = stateRef.current;
        const refs = sceneRefs.current;

        // Smoothly expand pigment bloom radius from wireframe -> painted world
        const bloomSpeed = st.phase === "wireframe" ? 0.65 : 2.35;
        st.bloomRadius += (st.targetBloomRadius - st.bloomRadius) * Math.min(1, dt * bloomSpeed);

        terrainUniforms.uTime.value = t;
        terrainUniforms.uBloomRadius.value = st.bloomRadius;
        terrainUniforms.uWireframePulse.value =
          st.phase === "wireframe" ? 1.25 : st.speaking ? 0.55 : 0.16;

        // Rotate focal sculpture & blend wireframe -> solid form as bloom passes
        sculptureRoot.rotation.y = t * 0.24;
        sculptureRoot.position.y = 0.25 + Math.sin(t * 1.4) * 0.1;

        const solidAlpha = THREE.MathUtils.clamp((st.bloomRadius - 1.0) / 4.2, 0, 1);
        const hasSprite = Boolean(spriteMesh.visible);
        for (const m of refs.sculptureSolidMats) {
          m.opacity = hasSprite ? solidAlpha * 0.32 : solidAlpha * 0.94;
        }
        for (const wm of refs.sculptureWireMats) {
          wm.opacity = THREE.MathUtils.lerp(0.95, hasSprite ? 0.18 : 0.22, solidAlpha);
        }

        // Fade in Nano Banana 3 transparent storybook cutout smoothly
        if (spriteMesh.visible) {
          const targetSpriteAlpha = THREE.MathUtils.clamp((st.bloomRadius - 1.6) / 3.5, 0, 0.98);
          spriteMat.opacity += (targetSpriteAlpha - spriteMat.opacity) * Math.min(1, dt * 3);
          spriteMesh.position.y = 2.2 + Math.sin(t * 1.6) * 0.12;
          spriteMesh.lookAt(camera.position);
        }

        // Pop storybook trees/stones up smoothly as the bloom wave reaches them
        for (const child of foliageGroup.children) {
          const r = child.userData.radius as number;
          const growth = THREE.MathUtils.clamp((st.bloomRadius - r + 0.8) / 2.2, 0.001, 1);
          child.scale.setScalar(growth);
        }

        // Weather & wonder motes drift
        const posAttr = pGeom.getAttribute("position") as THREE.BufferAttribute;
        const weather = st.blueprint?.weather || "fireflies";
        for (let i = 0; i < pCount; i++) {
          let y = posAttr.getY(i);
          let x = posAttr.getX(i);
          if (weather === "gentle_rain") {
            y -= dt * 4.2;
            if (y < 0.1) y = 8.2;
          } else if (weather === "soft_snow" || weather === "drifting_petals") {
            y -= dt * 0.75;
            x += Math.sin(t + i) * dt * 0.35;
            if (y < 0.1) y = 8.2;
          } else {
            y += Math.sin(t * 1.2 + i) * dt * 0.25;
            x += Math.cos(t * 0.7 + i) * dt * 0.18;
          }
          posAttr.setXYZ(i, x, y, posAttr.getZ(i));
        }
        posAttr.needsUpdate = true;

        skyWire.rotation.y = t * 0.03;
        skyWireMat.opacity = st.phase === "wireframe" ? 0.22 : 0.07;

        // Gentle parallax camera breathing
        const zoom = st.blueprint?.terrain.scaleZoom || 1.0;
        const targetCamX = st.pointerX * 1.45 + Math.sin(t * 0.22) * 0.45;
        const targetCamY = (4.8 - st.pointerY * 0.65) / zoom;
        const targetCamZ = 10.4 / zoom;
        camera.position.x += (targetCamX - camera.position.x) * dt * 2.2;
        camera.position.y += (targetCamY - camera.position.y) * dt * 2.2;
        camera.position.z += (targetCamZ - camera.position.z) * dt * 2.2;
        camera.lookAt(0, 1.25, 0);

        renderer.render(scene, camera);
      };

      animate();

      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("resize", onResize);
        renderer.dispose();
        terrainGeom.dispose();
        terrainMat.dispose();
      };
    }, []);

    const skyTop = blueprint?.palette.skyTopHex || "#142238";
    const skyBottom = blueprint?.palette.skyBottomHex || "#4b3847";

    return (
      <div
        className="wonder-stage"
        style={{
          background: `radial-gradient(circle at 50% 35%, ${skyBottom} 0%, ${skyTop} 72%, #0c121e 100%)`,
        }}
      >
        <div ref={mountRef} className="wonder-canvas-mount" />
      </div>
    );
  },
);
