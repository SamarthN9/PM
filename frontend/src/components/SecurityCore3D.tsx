import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight,
  BoxGeometry,
  Clock,
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  PointLight,
  Scene,
  TorusGeometry,
  WebGLRenderer
} from 'three';

export type SecurityStage = 'vault' | 'jit' | 'review' | 'audit';

interface SecurityCore3DProps {
  stage?: SecurityStage;
  compact?: boolean;
}

const STAGE_META: Record<
  SecurityStage,
  { badge: string; label: string; coreColor: number; ringColor: number; speed: number }
> = {
  vault: {
    badge: '01 · LOCKED',
    label: 'Questions sealed server-side before schedule open',
    coreColor: 0x2563eb,
    ringColor: 0xfde047,
    speed: 0.75
  },
  jit: {
    badge: '02 · STREAM',
    label: 'Just-in-time delivery inside authorized exam window',
    coreColor: 0x0ea5e9,
    ringColor: 0x38bdf8,
    speed: 1.15
  },
  review: {
    badge: '03 · FAIRNESS',
    label: 'Deterministic flags routed to human review & appeals',
    coreColor: 0xf59e0b,
    ringColor: 0xfde047,
    speed: 0.9
  },
  audit: {
    badge: '04 · VERIFIED',
    label: 'Tamper-evident hash-linked ledger across all events',
    coreColor: 0x10b981,
    ringColor: 0x34d399,
    speed: 1.0
  }
};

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

export function SecurityCore3D({ stage = 'vault', compact = false }: SecurityCore3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);
  const [paused, setPaused] = useState<boolean>(false);
  const [renderMode, setRenderMode] = useState<'webgl' | 'fallback'>('fallback');

  const motionPausedRef = useRef<boolean>(paused || reducedMotion);
  const stageRef = useRef<SecurityStage>(stage);

  useEffect(() => {
    motionPausedRef.current = paused || reducedMotion;
  }, [paused, reducedMotion]);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || typeof window === 'undefined') return;

    const probe = document.createElement('canvas');
    if (!supportsWebGL(probe)) {
      setRenderMode('fallback');
      return;
    }

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setRenderMode('fallback');
      return;
    }

    setRenderMode('webgl');

    const getSize = () => ({
      w: Math.max(container.clientWidth || 360, 220),
      h: Math.max(container.clientHeight || (compact ? 220 : 320), 180)
    });

    const initial = getSize();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initial.w, initial.h);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.className = 'embedded-3d-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(42, initial.w / initial.h, 0.1, 50);
    camera.position.set(0, 0.25, 6.2);

    const ambient = new AmbientLight(0xffffff, 0.9);
    scene.add(ambient);

    const keyLight = new PointLight(0x38bdf8, 24, 20);
    keyLight.position.set(3.5, 3.2, 4.5);
    scene.add(keyLight);

    const warmLight = new PointLight(0xfde047, 16, 18);
    warmLight.position.set(-3.4, -2.2, 3.5);
    scene.add(warmLight);

    const rig = new Group();
    scene.add(rig);

    // Core crystalline integrity kernel
    const coreGeo = new IcosahedronGeometry(1.12, 0);
    const coreMat = new MeshStandardMaterial({
      color: STAGE_META[stage].coreColor,
      emissive: STAGE_META[stage].coreColor,
      emissiveIntensity: 0.35,
      metalness: 0.35,
      roughness: 0.28,
      flatShading: true
    });
    const coreMesh = new Mesh(coreGeo, coreMat);
    rig.add(coreMesh);

    // Architectural cage cube wireframe (symbolizes sealed exam boundary)
    const cageGeo = new BoxGeometry(2.15, 2.15, 2.15);
    const cageEdges = new EdgesGeometry(cageGeo);
    const cageMat = new LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.45 });
    const cage = new LineSegments(cageEdges, cageMat);
    rig.add(cage);

    // Dual precision rings
    const ringGeo1 = new TorusGeometry(1.88, 0.045, 16, 96);
    const ringMat1 = new MeshStandardMaterial({
      color: STAGE_META[stage].ringColor,
      emissive: STAGE_META[stage].ringColor,
      emissiveIntensity: 0.3,
      metalness: 0.5,
      roughness: 0.25
    });
    const ring1 = new Mesh(ringGeo1, ringMat1);
    ring1.rotation.set(Math.PI * 0.35, Math.PI * 0.15, 0);
    rig.add(ring1);

    const ringGeo2 = new TorusGeometry(2.22, 0.028, 12, 96);
    const ringMat2 = new MeshStandardMaterial({
      color: 0x38bdf8,
      metalness: 0.4,
      roughness: 0.3
    });
    const ring2 = new Mesh(ringGeo2, ringMat2);
    ring2.rotation.set(-Math.PI * 0.32, Math.PI * 0.42, 0);
    rig.add(ring2);

    // Three orbital verification nodes
    const nodeGeo = new OctahedronGeometry(0.16, 0);
    const nodeMat = new MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45
    });
    const nodes: Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const n = new Mesh(nodeGeo, nodeMat);
      const angle = (i / 3) * Math.PI * 2;
      n.position.set(Math.cos(angle) * 2.15, Math.sin(angle) * 0.55, Math.sin(angle) * 2.15);
      rig.add(n);
      nodes.push(n);
    }

    let targetRotX = 0.2;
    let targetRotY = 0.3;
    const onPointerMove = (e: PointerEvent) => {
      if (motionPausedRef.current) return;
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      targetRotY = Math.max(-0.8, Math.min(0.8, nx * 0.65));
      targetRotX = Math.max(-0.5, Math.min(0.5, ny * 0.45));
    };
    container.addEventListener('pointermove', onPointerMove, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    const updateSize = () => {
      const next = getSize();
      camera.aspect = next.w / next.h;
      camera.updateProjectionMatrix();
      renderer.setSize(next.w, next.h);
    };
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateSize);
      resizeObserver.observe(container);
    }
    window.addEventListener('resize', updateSize, { passive: true });

    const clock = new Clock();
    let frameId = 0;
    renderer.render(scene, camera);

    const tick = () => {
      frameId = window.requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.05);
      const cfg = STAGE_META[stageRef.current];

      coreMat.color.setHex(cfg.coreColor);
      coreMat.emissive.setHex(cfg.coreColor);
      ringMat1.color.setHex(cfg.ringColor);
      ringMat1.emissive.setHex(cfg.ringColor);

      if (!motionPausedRef.current) {
        coreMesh.rotation.y += dt * 0.55 * cfg.speed;
        coreMesh.rotation.x += dt * 0.25 * cfg.speed;
        cage.rotation.y -= dt * 0.18 * cfg.speed;
        ring1.rotation.z += dt * 0.42 * cfg.speed;
        ring2.rotation.z -= dt * 0.3 * cfg.speed;

        for (const node of nodes) {
          node.rotation.y += dt * 1.1;
        }

        rig.rotation.x += (targetRotX - rig.rotation.x) * 0.06;
        rig.rotation.y += (targetRotY - rig.rotation.y) * 0.06;
      }

      renderer.render(scene, camera);
    };
    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frameId);
      container.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', updateSize);
      resizeObserver?.disconnect();

      coreGeo.dispose();
      coreMat.dispose();
      cageGeo.dispose();
      cageEdges.dispose();
      cageMat.dispose();
      ringGeo1.dispose();
      ringMat1.dispose();
      ringGeo2.dispose();
      ringMat2.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [compact]);

  const meta = STAGE_META[stage];

  return (
    <div
      className={`security-core-card ${compact ? 'is-compact' : ''}`}
      data-testid="security-core-3d"
      data-stage={stage}
      data-render-mode={renderMode}
      data-motion-state={paused || reducedMotion ? 'paused' : 'active'}
    >
      <div className="security-core-topbar">
        <span className="core-badge">{meta.badge}</span>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          data-testid="toggle-3d-motion"
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? 'Play 3D' : 'Pause 3D'}
        </button>
      </div>

      <div ref={mountRef} className="security-core-viewport">
        {renderMode === 'fallback' && (
          <div className="core-css-3d" aria-hidden="true">
            <div className="core-css-cube">
              <span className="core-css-ring" />
              <span className="core-css-nucleus" />
            </div>
          </div>
        )}
      </div>

      <p className="security-core-caption">{meta.label}</p>
    </div>
  );
}
