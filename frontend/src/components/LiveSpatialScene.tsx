import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Clock,
  FogExp2,
  GridHelper,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  TorusGeometry,
  WebGLRenderer
} from 'three';

interface LiveSpatialSceneProps {
  /** User-controlled pause state (WCAG 2.2.2 Pause, Stop, Hide). */
  paused?: boolean;
  /** Gentler, lower-contrast spatial animation while taking an active exam. */
  calm?: boolean;
}

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function supportsWebGL(canvas: HTMLCanvasElement): boolean {
  try {
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function LiveSpatialScene({ paused = false, calm = false }: LiveSpatialSceneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);
  const [renderMode, setRenderMode] = useState<'webgl' | 'fallback'>('fallback');

  const motionPausedRef = useRef<boolean>(paused || reducedMotion);
  const calmRef = useRef<boolean>(calm);

  useEffect(() => {
    motionPausedRef.current = paused || reducedMotion;
  }, [paused, reducedMotion]);

  useEffect(() => {
    calmRef.current = calm;
  }, [calm]);

  // Listen reactively to OS/browser prefers-reduced-motion changes.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);

    const onChange = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches);
    };

    mq.addEventListener('change', onChange);
    return () => {
      mq.removeEventListener('change', onChange);
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') {
      return;
    }

    const probeCanvas = document.createElement('canvas');
    if (!supportsWebGL(probeCanvas)) {
      setRenderMode('fallback');
      return;
    }

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'low-power'
      });
    } catch {
      setRenderMode('fallback');
      return;
    }

    setRenderMode('webgl');

    const width = Math.max(window.innerWidth, 320);
    const height = Math.max(window.innerHeight, 320);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.className = 'spatial-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);

    const scene = new Scene();
    scene.fog = new FogExp2(0x020617, 0.042);

    const camera = new PerspectiveCamera(52, width / height, 0.1, 100);
    camera.position.set(0, 0.4, 9.2);

    // Subtle spatial lighting
    const ambientLight = new AmbientLight(0x94a3b8, 0.8);
    scene.add(ambientLight);

    const cyanKey = new PointLight(0x38bdf8, 16, 28);
    cyanKey.position.set(4.2, 3.6, 5.2);
    scene.add(cyanKey);

    const emeraldRim = new PointLight(0x22c55e, 10, 24);
    emeraldRim.position.set(-4.8, -2.5, 3.8);
    scene.add(emeraldRim);

    // Primary 3D focal cluster framed to the right so centered login & content cards never obscure it
    const cluster = new Group();
    cluster.position.set(3.15, 0.1, -0.4);
    scene.add(cluster);

    const coreGeo = new IcosahedronGeometry(1.68, 1);
    const coreWireMat = new MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.36
    });
    const coreWire = new Mesh(coreGeo, coreWireMat);
    cluster.add(coreWire);

    const innerGeo = new OctahedronGeometry(1.02, 0);
    const innerMat = new MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.58,
      metalness: 0.55,
      roughness: 0.2,
      transparent: true,
      opacity: 0.48
    });
    const innerCore = new Mesh(innerGeo, innerMat);
    cluster.add(innerCore);

    // Orbital audit-chain rings
    const ringGeo1 = new TorusGeometry(2.45, 0.022, 16, 120);
    const ringMat1 = new MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.44
    });
    const ring1 = new Mesh(ringGeo1, ringMat1);
    ring1.rotation.set(Math.PI * 0.36, Math.PI * 0.12, 0);
    cluster.add(ring1);

    const ringGeo2 = new TorusGeometry(2.98, 0.016, 14, 120);
    const ringMat2 = new MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.34
    });
    const ring2 = new Mesh(ringGeo2, ringMat2);
    ring2.rotation.set(-Math.PI * 0.28, Math.PI * 0.4, 0.3);
    cluster.add(ring2);

    // Perspective spatial grid horizon below content
    const grid = new GridHelper(38, 32, 0x38bdf8, 0x1e293b);
    grid.position.set(0, -3.2, -3.6);
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const mat of gridMaterials) {
      mat.transparent = true;
      mat.opacity = 0.28;
    }
    scene.add(grid);

    // Subtle spatial particle lattice
    const particleCount = 175;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      // Deterministic spherical/banded distribution avoids random layout flicker
      const t = i / particleCount;
      const angle = i * 2.3999632; // Golden angle
      const radius = 3.2 + (i % 7) * 0.9;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = (t - 0.5) * 9.5;
      positions[i * 3 + 2] = Math.sin(angle) * radius - 3.0;
    }
    const particleGeo = new BufferGeometry();
    particleGeo.setAttribute('position', new BufferAttribute(positions, 3));
    const particleMat = new PointsMaterial({
      color: 0x7dd3fc,
      size: 0.06,
      transparent: true,
      opacity: 0.68
    });
    const particles = new Points(particleGeo, particleMat);
    scene.add(particles);

    // Pointer target with lerp smoothing (alpha = 0.05 per ui-ux-pro-max Three.js guidelines)
    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (motionPausedRef.current) return;
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      pointerX = nx * 0.55;
      pointerY = -ny * 0.35;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      const nextW = Math.max(window.innerWidth, 320);
      const nextH = Math.max(window.innerHeight, 320);
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
    };
    window.addEventListener('resize', onResize, { passive: true });

    const clock = new Clock();
    let frameId = 0;

    // Render one clean static frame immediately (honors reduced motion / paused initial state)
    renderer.render(scene, camera);

    const animate = () => {
      frameId = window.requestAnimationFrame(animate);

      // Call getDelta ONCE per frame so speed is consistent across 60Hz and 120Hz displays
      const dt = Math.min(clock.getDelta(), 0.05);

      if (!motionPausedRef.current) {
        const speedFactor = calmRef.current ? 0.35 : 1;
        coreWire.rotation.y += dt * 0.16 * speedFactor;
        coreWire.rotation.x += dt * 0.06 * speedFactor;

        innerCore.rotation.y -= dt * 0.24 * speedFactor;
        innerCore.rotation.z += dt * 0.1 * speedFactor;

        ring1.rotation.z += dt * 0.14 * speedFactor;
        ring2.rotation.z -= dt * 0.11 * speedFactor;

        particles.rotation.y += dt * 0.035 * speedFactor;

        camera.position.x += (pointerX - camera.position.x) * 0.05;
        camera.position.y += (0.4 + pointerY - camera.position.y) * 0.05;
        camera.lookAt(0.4, 0, -0.5);
      }

      const targetOpacity = calmRef.current ? 0.14 : 0.26;
      coreWireMat.opacity += (targetOpacity - coreWireMat.opacity) * 0.08;
      ringMat1.opacity += ((calmRef.current ? 0.18 : 0.34) - ringMat1.opacity) * 0.08;

      renderer.render(scene, camera);
    };

    frameId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);

      coreGeo.dispose();
      coreWireMat.dispose();
      innerGeo.dispose();
      innerMat.dispose();
      ringGeo1.dispose();
      ringMat1.dispose();
      ringGeo2.dispose();
      ringMat2.dispose();
      grid.geometry.dispose();
      for (const mat of gridMaterials) {
        mat.dispose();
      }
      particleGeo.dispose();
      particleMat.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`spatial-backdrop ${calm ? 'is-calm' : ''} ${paused || reducedMotion ? 'is-paused' : ''}`}
      data-testid="live-spatial-scene"
      data-spatial-mode={renderMode}
      data-motion-state={paused || reducedMotion ? 'paused' : 'active'}
      aria-hidden="true"
    >
      <div className="spatial-aurora spatial-aurora-one" />
      <div className="spatial-aurora spatial-aurora-two" />
      <div className="spatial-grid-fallback" />
    </div>
  );
}
