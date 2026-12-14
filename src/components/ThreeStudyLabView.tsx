import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Atom,
  ChevronDown,
  ChevronUp,
  Globe2,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';

type LabModelKind = 'orrery' | 'atom';

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.36)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.14)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSolarOrreryGroup(): {
  root: THREE.Group;
  update: (t: number, speed: number) => void;
} {
  const root = new THREE.Group();

  // Brushed brass & obsidian observatory pedestal (multi-part grounded stand)
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc8a464,
    metalness: 0.82,
    roughness: 0.28,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x1e2436,
    metalness: 0.35,
    roughness: 0.45,
  });

  const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.0, 0.22, 48), slateMat);
  basePlinth.position.y = 0.11;
  basePlinth.receiveShadow = true;
  root.add(basePlinth);

  const brassRim = new THREE.Mesh(new THREE.TorusGeometry(1.76, 0.045, 16, 64), brassMat);
  brassRim.rotation.x = Math.PI / 2;
  brassRim.position.y = 0.22;
  root.add(brassRim);

  const centralColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.45, 32), brassMat);
  centralColumn.position.y = 0.92;
  centralColumn.castShadow = true;
  root.add(centralColumn);

  // Sun core + soft corona shell
  const sunGroup = new THREE.Group();
  sunGroup.position.y = 1.95;
  const sunMat = new THREE.MeshStandardMaterial({
    color: 0xffb347,
    emissive: 0xff7b1c,
    emissiveIntensity: 1.5,
    roughness: 0.35,
    metalness: 0.05,
  });
  const sunCore = new THREE.Mesh(new THREE.SphereGeometry(0.46, 40, 40), sunMat);
  sunGroup.add(sunCore);

  const coronaMat = new THREE.MeshBasicMaterial({
    color: 0xffcf70,
    transparent: true,
    opacity: 0.18,
  });
  const sunCorona = new THREE.Mesh(new THREE.SphereGeometry(0.58, 32, 32), coronaMat);
  sunGroup.add(sunCorona);
  root.add(sunGroup);

  // Orbital guide rings
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.65,
    roughness: 0.35,
    transparent: true,
    opacity: 0.55,
  });
  [1.15, 1.85, 2.75].forEach((radius) => {
    const orbitTrack = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.012, 12, 96), ringMat);
    orbitTrack.rotation.x = Math.PI / 2;
    orbitTrack.position.y = 1.95;
    root.add(orbitTrack);
  });

  // Mars assembly
  const marsPivot = new THREE.Group();
  marsPivot.position.y = 1.95;
  const marsMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 28, 28),
    new THREE.MeshStandardMaterial({ color: 0xc95b3c, roughness: 0.72, metalness: 0.08 })
  );
  marsMesh.position.x = 1.15;
  marsMesh.castShadow = true;
  marsPivot.add(marsMesh);
  root.add(marsPivot);

  // Earth + Moon assembly
  const earthPivot = new THREE.Group();
  earthPivot.position.y = 1.95;
  const earthGroup = new THREE.Group();
  earthGroup.position.x = 1.85;
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 32, 32),
    new THREE.MeshStandardMaterial({ color: 0x2f6df6, roughness: 0.42, metalness: 0.12 })
  );
  earthMesh.castShadow = true;
  earthGroup.add(earthMesh);

  const cloudShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.236, 28, 28),
    new THREE.MeshStandardMaterial({
      color: 0xe2efff,
      transparent: true,
      opacity: 0.28,
      roughness: 0.85,
    })
  );
  earthGroup.add(cloudShell);

  const moonPivot = new THREE.Group();
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 20, 20),
    new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.88, metalness: 0.05 })
  );
  moonMesh.position.x = 0.42;
  moonPivot.add(moonMesh);
  earthGroup.add(moonPivot);
  earthPivot.add(earthGroup);
  root.add(earthPivot);

  // Saturn + tilted rings assembly
  const saturnPivot = new THREE.Group();
  saturnPivot.position.y = 1.95;
  const saturnGroup = new THREE.Group();
  saturnGroup.position.x = 2.75;
  const saturnPlanet = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 32, 32),
    new THREE.MeshStandardMaterial({ color: 0xd9ba82, roughness: 0.52, metalness: 0.1 })
  );
  saturnPlanet.castShadow = true;
  saturnGroup.add(saturnPlanet);

  const saturnRing = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.58, 48),
    new THREE.MeshStandardMaterial({
      color: 0xc2a36b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      roughness: 0.48,
      metalness: 0.2,
    })
  );
  saturnRing.rotation.x = Math.PI / 2.6;
  saturnGroup.add(saturnRing);
  saturnPivot.add(saturnGroup);
  root.add(saturnPivot);

  return {
    root,
    update: (t: number, speed: number) => {
      const s = t * speed;
      sunCore.rotation.y = s * 0.35;
      marsPivot.rotation.y = s * 1.15 + 0.8;
      earthPivot.rotation.y = s * 0.72 + 2.2;
      earthMesh.rotation.y = s * 1.8;
      moonPivot.rotation.y = s * 3.1;
      saturnPivot.rotation.y = s * 0.42 + 4.4;
    },
  };
}

function buildCarbonAtomGroup(): {
  root: THREE.Group;
  update: (t: number, speed: number) => void;
} {
  const root = new THREE.Group();

  // Lab stand base
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x262c3d,
    metalness: 0.45,
    roughness: 0.42,
  });
  const ringStand = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.55, 0.18, 48), baseMat);
  ringStand.position.y = 0.09;
  ringStand.receiveShadow = true;
  root.add(ringStand);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.09, 1.3, 24),
    new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.85, roughness: 0.25 })
  );
  stem.position.y = 0.75;
  root.add(stem);

  // Nucleus cluster (6 protons + 6 neutrons in tight spherical packing)
  const nucleus = new THREE.Group();
  nucleus.position.y = 2.0;

  const protonMat = new THREE.MeshStandardMaterial({
    color: 0x4f46e5,
    roughness: 0.26,
    metalness: 0.25,
  });
  const neutronMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.32,
    metalness: 0.38,
  });

  const offsets: Array<[number, number, number]> = [
    [0.2, 0.14, 0.1],
    [-0.2, -0.14, 0.12],
    [0.14, -0.2, -0.1],
    [-0.14, 0.2, -0.12],
    [0.0, 0.0, 0.24],
    [0.0, 0.0, -0.24],
    [0.24, 0.0, -0.14],
    [-0.24, 0.0, 0.14],
    [0.0, 0.24, 0.12],
    [0.0, -0.24, -0.12],
    [0.15, 0.15, -0.18],
    [-0.15, -0.15, 0.18],
  ];

  const nucleonGeo = new THREE.SphereGeometry(0.165, 24, 24);
  offsets.forEach(([x, y, z], idx) => {
    const m = new THREE.Mesh(nucleonGeo, idx % 2 === 0 ? protonMat : neutronMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    nucleus.add(m);
  });
  root.add(nucleus);

  // 3 tilted orbital shells + 6 orbiting electrons
  const orbitMat = new THREE.MeshStandardMaterial({
    color: 0x818cf8,
    metalness: 0.55,
    roughness: 0.3,
    transparent: true,
    opacity: 0.65,
  });
  const electronMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.25,
    roughness: 0.2,
    metalness: 0.1,
  });
  const electronGeo = new THREE.SphereGeometry(0.095, 20, 20);

  const shellSpecs = [
    { radius: 1.15, rotX: 0.55, rotZ: 0.2, speedMul: 1.5, count: 2 },
    { radius: 1.75, rotX: -0.7, rotZ: 0.65, speedMul: 1.05, count: 2 },
    { radius: 1.75, rotX: 0.95, rotZ: -0.75, speedMul: 0.92, count: 2 },
  ];

  const electronTracks: Array<{ pivot: THREE.Group; speedMul: number }> = [];

  shellSpecs.forEach((spec) => {
    const shellGroup = new THREE.Group();
    shellGroup.position.y = 2.0;
    shellGroup.rotation.set(spec.rotX, 0, spec.rotZ);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(spec.radius, 0.018, 12, 96), orbitMat);
    ring.rotation.x = Math.PI / 2;
    shellGroup.add(ring);

    for (let i = 0; i < spec.count; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.y = (i * Math.PI * 2) / spec.count;
      const eMesh = new THREE.Mesh(electronGeo, electronMat);
      eMesh.position.x = spec.radius;
      pivot.add(eMesh);
      shellGroup.add(pivot);
      electronTracks.push({ pivot, speedMul: spec.speedMul });
    }

    root.add(shellGroup);
  });

  return {
    root,
    update: (t: number, speed: number) => {
      const s = t * speed;
      nucleus.rotation.y = s * 0.4;
      nucleus.rotation.x = Math.sin(s * 0.35) * 0.25;
      electronTracks.forEach((track, i) => {
        track.pivot.rotation.y = s * track.speedMul * 1.4 + i * Math.PI;
      });
    },
  };
}

export const ThreeStudyLabView: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [modelKind, setModelKind] = useState<LabModelKind>('orrery');
  const [playing, setPlaying] = useState(true);
  const [orbitSpeed, setOrbitSpeed] = useState(1.0);
  const [dockOpen, setDockOpen] = useState(true);

  const playingRef = useRef(playing);
  const speedRef = useRef(orbitSpeed);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    speedRef.current = orbitSpeed;
  }, [orbitSpeed]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    const scene = new THREE.Scene();
    const bgHex = 0x0f1422;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 11, 26);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    camera.position.set(4.8, 3.6, 5.4);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /swiftshader|llvmpipe|software|mesa/i.test(rendererStr);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;

    // Warm key light + cool ambient sky/ground fill
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.68);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    keyLight.position.set(6, 9, 5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x818cf8, 0.9);
    rimLight.position.set(-5, 4, -5);
    scene.add(rimLight);

    // Grounded lab plane + soft contact shadow
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 64),
      new THREE.MeshStandardMaterial({ color: 0x141a2b, roughness: 0.9, metalness: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const contactTex = createContactShadowTexture();
    const contactPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 5.2),
      new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false })
    );
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = 0.005;
    scene.add(contactPlane);

    // Build selected scientific composite 3D assembly
    const assembly = modelKind === 'orrery' ? buildSolarOrreryGroup() : buildCarbonAtomGroup();
    scene.add(assembly.root);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 1.7, 0);
    controls.minDistance = 2.8;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();
    controlsRef.current = controls;

    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let elapsed = 0;
    let lastTs = performance.now();

    const drawFrame = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      if (playingRef.current) {
        elapsed += dt;
      }
      assembly.update(elapsed, speedRef.current);
      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = window.requestAnimationFrame(drawFrame);
        }, 60);
      } else {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };
    rafId = window.requestAnimationFrame(drawFrame);

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(200, Math.floor(entry.contentRect.width));
      const h = Math.max(200, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      ro.disconnect();
      controls.dispose();
      contactTex.dispose();
      envTarget.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [modelKind]);

  const handleResetView = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(4.8, 3.6, 5.4);
      controlsRef.current.target.set(0, 1.7, 0);
      controlsRef.current.update();
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col px-5 sm:px-8 py-4 overflow-hidden">
      <div className="max-w-6xl w-full mx-auto flex-1 min-h-0 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
              3D Study Lab
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              Drag to orbit, scroll to zoom, and inspect interactive 3D astronomy and chemistry models.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 p-1 rounded-[13px] liquid-segment-track">
            <button
              type="button"
              onClick={() => setModelKind('orrery')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-medium cursor-pointer ${
                modelKind === 'orrery'
                  ? 'liquid-segment-active text-[#4F46E5] dark:text-[#A5B4FC]'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <Globe2 className="w-3.5 h-3.5" />
              <span>Solar System Orrery</span>
            </button>
            <button
              type="button"
              onClick={() => setModelKind('atom')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-medium cursor-pointer ${
                modelKind === 'atom'
                  ? 'liquid-segment-active text-[#4F46E5] dark:text-[#A5B4FC]'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <Atom className="w-3.5 h-3.5" />
              <span>Carbon-12 Atom</span>
            </button>
          </div>
        </div>

        {/* Full-Viewport 3D WebGL Stage (solid/non-blurred floating dock over canvas) */}
        <div className="relative flex-1 min-h-[380px] rounded-[24px] overflow-hidden border border-slate-700/40 bg-[#0F1422] shadow-lg">
          <div ref={containerRef} className="w-full h-full" />

          {/* Minimal Top-Left Model Title */}
          <div className="absolute top-3.5 left-3.5 px-3.5 py-2 rounded-[12px] bg-[#13192B]/90 border border-white/10 text-slate-100 pointer-events-none">
            <div className="font-display text-xs font-semibold">
              {modelKind === 'orrery' ? 'Heliocentric Orrery · Inner & Ringed Planets' : 'Carbon-12 Isotope · 6p⁺ / 6n⁰ / 6e⁻'}
            </div>
          </div>

          {/* Collapsible Bottom Dock (solid dark surface — zero backdrop-filter over WebGL) */}
          <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[540px] rounded-[16px] bg-[#13192B]/95 border border-white/12 text-slate-100 shadow-xl">
            <div className="flex items-center justify-between px-3.5 py-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{playing ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetView}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-medium cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDockOpen((o) => !o)}
                className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                <span>{dockOpen ? 'Hide' : 'Controls'}</span>
                {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              </button>
            </div>

            {dockOpen && (
              <div className="px-3.5 pb-3 pt-1 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                <label className="flex items-center gap-2.5 flex-1 min-w-[180px]">
                  <span className="text-slate-300 whitespace-nowrap">Orbit Speed</span>
                  <input
                    type="range"
                    min={0.2}
                    max={2.5}
                    step={0.1}
                    value={orbitSpeed}
                    onChange={(e) => setOrbitSpeed(Number(e.target.value))}
                    className="flex-1 accent-indigo-500"
                  />
                  <span className="font-mono tabular-nums text-indigo-300 w-9 text-right">
                    {orbitSpeed.toFixed(1)}x
                  </span>
                </label>
                <span className="text-[11px] text-slate-400">
                  Left-drag: Orbit · Scroll: Zoom
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
