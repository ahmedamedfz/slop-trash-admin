import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  AlertTriangle,
  Box,
  Grid3x3,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  RefreshCw,
  User,
  Hexagon,
} from 'lucide-react';
import type { AssetKind, Vec3Tuple } from '../../types/database';

export interface ThreeGlbViewportProps {
  modelUrl: string | null;
  fileName?: string | null;
  assetKind: AssetKind;
  assetId: string;
  scale: Vec3Tuple;
  offset: Vec3Tuple;
  rotation: Vec3Tuple;
}

interface ModelStats {
  meshes: number;
  vertices: number;
  triangles: number;
  animations: number;
  sizeMeters: [number, number, number];
}

type UrlMediaKind = 'none' | 'glb' | 'image' | 'other';

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.svg']);
const MODEL_EXTENSIONS = new Set(['.glb', '.gltf']);

function getExtension(input: string | null | undefined): string {
  if (!input) return '';
  const cleaned = input.split('?')[0].split('#')[0].toLowerCase();
  const dotIdx = cleaned.lastIndexOf('.');
  if (dotIdx === -1) return '';
  return cleaned.slice(dotIdx);
}

function classifyMediaUrl(url: string | null, fileName?: string | null): UrlMediaKind {
  if (!url) return 'none';
  const extFromName = getExtension(fileName);
  const extFromUrl = getExtension(url);
  const ext = extFromName || extFromUrl;

  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (MODEL_EXTENSIONS.has(ext)) return 'glb';
  if (url.startsWith('blob:')) return 'glb';
  return 'other';
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      obj.geometry.dispose();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) {
        if (!mat) continue;
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) {
            value.dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}

function createProceduralPlaceholder(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'procedural-placeholder';

  // Stylized industrial octahedron + chamfered base prism + wireframe cage, grounded at y = 0
  const baseGeo = new THREE.BoxGeometry(0.84, 0.24, 0.84);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.35,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = 0.12;
  group.add(baseMesh);

  const coreGeo = new THREE.OctahedronGeometry(0.42, 0);
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.45,
    emissive: 0x78350f,
    emissiveIntensity: 0.25,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.position.y = 0.68;
  group.add(coreMesh);

  const cageGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.96, 1.18, 0.96));
  const cageMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.55,
  });
  const cage = new THREE.LineSegments(cageGeo, cageMat);
  cage.position.y = 0.59;
  group.add(cage);

  return group;
}

function createHumanScaleReference(): THREE.Group {
  // Total height = 1.70m, grounded at y = 0, positioned at x = -1.2, z = 0
  const group = new THREE.Group();
  group.name = 'human-scale-reference';
  group.position.set(-1.2, 0, 0);

  const silhouetteMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.6,
    metalness: 0.1,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });

  // Body capsule: radius 0.18, length 1.06 -> height = 1.06 + 0.36 = 1.42m (y: 0 -> 1.42)
  const bodyGeo = new THREE.CapsuleGeometry(0.18, 1.06, 6, 16);
  const bodyMesh = new THREE.Mesh(bodyGeo, silhouetteMat);
  bodyMesh.position.y = 0.71;
  group.add(bodyMesh);

  // Head sphere: radius 0.125 -> diameter 0.25m, center at y = 1.575 -> top at 1.70m
  const headGeo = new THREE.SphereGeometry(0.125, 16, 16);
  const headMesh = new THREE.Mesh(headGeo, silhouetteMat.clone());
  headMesh.position.y = 1.575;
  group.add(headMesh);

  // Ground footprint ring
  const ringGeo = new THREE.RingGeometry(0.22, 0.26, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = 0.005;
  group.add(ringMesh);

  return group;
}

function computeModelStats(
  object: THREE.Object3D,
  animationsCount: number,
): ModelStats {
  let meshes = 0;
  let vertices = 0;
  let triangles = 0;

  object.updateWorldMatrix(true, true);

  object.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      meshes += 1;
      const geo = node.geometry;
      const posAttr = geo.getAttribute('position');
      if (posAttr) {
        vertices += posAttr.count;
      }
      if (geo.index) {
        triangles += Math.floor(geo.index.count / 3);
      } else if (posAttr) {
        triangles += Math.floor(posAttr.count / 3);
      }
    }
  });

  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
  }

  return {
    meshes,
    vertices,
    triangles,
    animations: animationsCount,
    sizeMeters: [size.x, size.y, size.z],
  };
}

function applyWireframeToObject(root: THREE.Object3D, enabled: boolean): void {
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const mat of materials) {
        if (
          mat instanceof THREE.MeshStandardMaterial ||
          mat instanceof THREE.MeshPhysicalMaterial ||
          mat instanceof THREE.MeshBasicMaterial ||
          mat instanceof THREE.MeshLambertMaterial ||
          mat instanceof THREE.MeshPhongMaterial
        ) {
          mat.wireframe = enabled;
        }
      }
    }
  });
}

export function ThreeGlbViewport({
  modelUrl,
  fileName,
  assetKind,
  assetId,
  scale,
  offset,
  rotation,
}: ThreeGlbViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformGroupRef = useRef<THREE.Group | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const humanRef = useRef<THREE.Group | null>(null);
  const loadedAnimationsRef = useRef<number>(0);
  const wireframeRef = useRef<boolean>(false);

  const [showHumanRef, setShowHumanRef] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stats, setStats] = useState<ModelStats | null>(null);
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null);

  const mediaKind = useMemo(() => classifyMediaUrl(modelUrl, fileName), [modelUrl, fileName]);
  const shouldLoadGlb = mediaKind === 'glb';

  const resetCamera = useCallback(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    camera.position.set(2.8, 2.1, 3.4);
    controls.target.set(0, 0.75, 0);
    controls.update();
  }, []);

  // Initialize Three.js scene, renderer, camera, lights, controls, and resize observer
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020617); // slate-950
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 200);
    camera.position.set(2.8, 2.1, 3.4);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.4;
    controls.maxDistance = 40;
    controls.target.set(0, 0.75, 0);
    controls.update();
    controlsRef.current = controls;

    // Lighting rig: hemisphere + directional key + cool rim
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.15);
    hemiLight.position.set(0, 12, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    // Helpers
    const grid = new THREE.GridHelper(12, 24, 0x475569, 0x1e293b);
    gridRef.current = grid;
    scene.add(grid);

    const axes = new THREE.AxesHelper(1.25);
    axes.position.y = 0.004;
    scene.add(axes);

    // 1.7m Human Scale Reference Silhouette
    const human = createHumanScaleReference();
    humanRef.current = human;
    scene.add(human);

    // Root transform group for live scale / offset / rotation updates without reloading GLB
    const transformGroup = new THREE.Group();
    transformGroup.name = 'asset-transform-root';
    transformGroupRef.current = transformGroup;
    scene.add(transformGroup);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 1);
        const h = Math.max(Math.floor(entry.contentRect.height), 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();

      disposeObject3D(transformGroup);
      disposeObject3D(human);
      grid.geometry.dispose();
      if (Array.isArray(grid.material)) {
        grid.material.forEach((m) => m.dispose());
      } else {
        grid.material.dispose();
      }
      axes.geometry.dispose();
      if (Array.isArray(axes.material)) {
        axes.material.forEach((m) => m.dispose());
      } else {
        axes.material.dispose();
      }

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }

      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      transformGroupRef.current = null;
      gridRef.current = null;
      humanRef.current = null;
    };
  }, []);

  // Sync toggles (Human Ref, Grid, Auto-Rotate, Wireframe)
  useEffect(() => {
    if (humanRef.current) {
      humanRef.current.visible = showHumanRef;
    }
  }, [showHumanRef]);

  useEffect(() => {
    if (gridRef.current) {
      gridRef.current.visible = showGrid;
    }
  }, [showGrid]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
      controlsRef.current.autoRotateSpeed = 2.0;
    }
  }, [autoRotate]);

  useEffect(() => {
    wireframeRef.current = wireframe;
    if (transformGroupRef.current) {
      applyWireframeToObject(transformGroupRef.current, wireframe);
    }
  }, [wireframe]);

  // Load GLB or mount procedural placeholder when modelUrl / assetKind changes
  useEffect(() => {
    const group = transformGroupRef.current;
    if (!group) return;

    let cancelled = false;

    const clearGroup = () => {
      while (group.children.length > 0) {
        const child = group.children[0];
        group.remove(child);
        disposeObject3D(child);
      }
    };

    setLoadError(null);
    setImageDims(null);

    if (mediaKind === 'image') {
      clearGroup();
      loadedAnimationsRef.current = 0;
      setIsLoading(false);
      setStats(null);
      return;
    }

    if (shouldLoadGlb && modelUrl) {
      setIsLoading(true);
      const loader = new GLTFLoader();
      loader.setCrossOrigin('anonymous');

      loader.load(
        modelUrl,
        (gltf) => {
          if (cancelled) {
            disposeObject3D(gltf.scene);
            return;
          }
          clearGroup();
          group.add(gltf.scene);
          applyWireframeToObject(group, wireframeRef.current);
          loadedAnimationsRef.current = gltf.animations.length;
          setStats(computeModelStats(group, gltf.animations.length));
          setIsLoading(false);
        },
        undefined,
        (err) => {
          if (cancelled) return;
          const message =
            err instanceof Error ? err.message : 'Failed to load GLB/GLTF resource.';
          setLoadError(message);
          setIsLoading(false);

          // Fall back to procedural placeholder so transform controls remain verifiable
          clearGroup();
          const placeholder = createProceduralPlaceholder();
          group.add(placeholder);
          applyWireframeToObject(group, wireframeRef.current);
          loadedAnimationsRef.current = 0;
          setStats(computeModelStats(group, 0));
        },
      );

      return () => {
        cancelled = true;
      };
    }

    // Procedural mode or no GLB URL yet -> stylized placeholder
    clearGroup();
    const placeholder = createProceduralPlaceholder();
    group.add(placeholder);
    applyWireframeToObject(group, wireframeRef.current);
    loadedAnimationsRef.current = 0;
    setStats(computeModelStats(group, 0));
    setIsLoading(false);

    return () => {
      cancelled = true;
    };
  }, [modelUrl, shouldLoadGlb, mediaKind, assetKind]);

  // Apply live transform updates (scale, offset, rotation) without reloading model
  useEffect(() => {
    const group = transformGroupRef.current;
    if (!group) return;

    const sx = Number.isFinite(scale[0]) && scale[0] !== 0 ? scale[0] : 1;
    const sy = Number.isFinite(scale[1]) && scale[1] !== 0 ? scale[1] : 1;
    const sz = Number.isFinite(scale[2]) && scale[2] !== 0 ? scale[2] : 1;

    const ox = Number.isFinite(offset[0]) ? offset[0] : 0;
    const oy = Number.isFinite(offset[1]) ? offset[1] : 0;
    const oz = Number.isFinite(offset[2]) ? offset[2] : 0;

    const rx = Number.isFinite(rotation[0]) ? rotation[0] : 0;
    const ry = Number.isFinite(rotation[1]) ? rotation[1] : 0;
    const rz = Number.isFinite(rotation[2]) ? rotation[2] : 0;

    group.scale.set(sx, sy, sz);
    group.position.set(ox, oy, oz);
    group.rotation.set(rx, ry, rz, 'XYZ');

    if (group.children.length > 0 && mediaKind !== 'image') {
      setStats(computeModelStats(group, loadedAnimationsRef.current));
    }
  }, [scale, offset, rotation, mediaKind]);

  const isLocalPreview = Boolean(modelUrl?.startsWith('blob:'));

  return (
    <div className="relative flex h-[380px] w-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950 lg:h-[420px]">
      {/* Top HUD bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-slate-950/90 via-slate-950/55 to-transparent px-3 py-2.5">
        <div className="pointer-events-auto flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/90 px-2 py-1 text-xs font-medium text-slate-200 backdrop-blur">
            {mediaKind === 'image' ? (
              <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
            ) : (
              <Box className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span className="font-mono">{assetId || 'new-asset'}</span>
          </span>

          <span
            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
              isLocalPreview
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : shouldLoadGlb
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : mediaKind === 'image'
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                    : 'border-slate-700 bg-slate-900/80 text-slate-300'
            }`}
          >
            {isLocalPreview
              ? 'Local Preview (Unsaved)'
              : shouldLoadGlb
                ? 'GLB Live'
                : mediaKind === 'image'
                  ? 'Image Texture'
                  : assetKind === 'procedural'
                    ? 'Procedural Placeholder'
                    : 'No GLB Attached'}
          </span>
        </div>

        {/* Viewport Controls */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 p-1 backdrop-blur">
          <button
            type="button"
            onClick={() => setShowHumanRef((v) => !v)}
            title="Toggle 1.7m Human Scale Reference (x = -1.2m)"
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition ${
              showHumanRef
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">1.7m Ref</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Toggle Ground Grid"
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition ${
              showGrid
                ? 'bg-slate-700/80 text-slate-100'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Grid</span>
          </button>

          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            title="Toggle Wireframe Mode"
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition ${
              wireframe
                ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Hexagon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Wire</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            title="Toggle Auto-Rotate"
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition ${
              autoRotate
                ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${autoRotate ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Spin</span>
          </button>

          <button
            type="button"
            onClick={resetCamera}
            title="Reset Camera"
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset Cam</span>
          </button>
        </div>
      </div>

      {/* WebGL Canvas Container */}
      <div ref={containerRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Image Preview Overlay (for .png/.jpg/.webp) */}
      {mediaKind === 'image' && modelUrl && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/92 p-10 backdrop-blur-sm">
          <div className="flex max-h-full max-w-full flex-col items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/90 p-4 shadow-2xl">
            <div
              className="flex max-h-[250px] items-center justify-center overflow-hidden rounded-lg border border-slate-800 p-2"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #0f172a 25%, transparent 25%), linear-gradient(-45deg, #0f172a 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #0f172a 75%), linear-gradient(-45deg, transparent 75%, #0f172a 75%)',
                backgroundSize: '16px 16px',
                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                backgroundColor: '#1e293b',
              }}
            >
              <img
                src={modelUrl}
                alt={fileName || assetId || 'Asset preview'}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  setImageDims({ w: img.naturalWidth, h: img.naturalHeight });
                }}
                className="max-h-[230px] max-w-full object-contain"
              />
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-300 tabular-nums">
              <span className="font-mono text-slate-200">{fileName || 'Image Asset'}</span>
              {imageDims && (
                <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">
                  {imageDims.w} × {imageDims.h} px
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Loading Indicator */}
      {isLoading && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px]">
          <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/95 px-3.5 py-2 text-xs font-medium text-slate-200 shadow-lg">
            <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
            <span>Loading GLB geometry…</span>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {loadError && (
        <div className="absolute right-3 bottom-11 left-3 z-20 flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/90 px-3 py-2 text-xs text-rose-100 shadow-lg backdrop-blur">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">GLB Load Error (showing procedural fallback)</p>
            <p className="truncate text-rose-200/80">{loadError}</p>
          </div>
        </div>
      )}

      {/* Bottom Stats HUD */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-transparent px-3 py-2 text-[11px] text-slate-400 tabular-nums">
        {stats && mediaKind !== 'image' ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Meshes: <strong className="text-slate-200">{stats.meshes}</strong>
            </span>
            <span>
              Verts: <strong className="text-slate-200">{stats.vertices.toLocaleString()}</strong>
            </span>
            <span>
              Tris: <strong className="text-slate-200">{stats.triangles.toLocaleString()}</strong>
            </span>
            <span>
              Clips: <strong className="text-slate-200">{stats.animations}</strong>
            </span>
            <span>
              Bounds:{' '}
              <strong className="text-amber-300">
                {stats.sizeMeters[0].toFixed(2)} × {stats.sizeMeters[1].toFixed(2)} ×{' '}
                {stats.sizeMeters[2].toFixed(2)} m
              </strong>
            </span>
          </div>
        ) : (
          <span>Orbit: Left-drag · Pan: Right-drag · Zoom: Scroll</span>
        )}

        {showHumanRef && mediaKind !== 'image' && (
          <span className="text-sky-400/90">Ref Silhouette: 1.70m @ X=-1.2m</span>
        )}
      </div>
    </div>
  );
}
