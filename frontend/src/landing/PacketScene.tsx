import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CircleGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Shape,
  SRGBColorSpace,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D
} from 'three';
import { flapAngle, packetTrack, ramp, RECORD_STEP, rigTrack, sample, settle, SHEETS, sheetTrack, type Pose } from './poses';

const INK = '#17211c';
const GREEN = '#0b5d3b';
const GREEN_DARK = '#094c30';
const PINK = '#e58ba4';
const PINK_LINE = '#eab8c5';
const AMBER = '#f2b233';
const RED = '#a3161a';
const FONT = '"Atkinson Hyperlegible Next Variable", sans-serif';

const SHEET_W = 2.1;
const SHEET_H = 2.97;

const QUESTIONS = [
  ['For how long should you', 'wash your hands?'],
  ['Where should raw meat be', 'stored in a fridge?'],
  ['What does a “use by” date', 'tell you?'],
  ['What is the safest way to', 'defrost a chicken?'],
  ['What should you do first', 'in an emergency?']
];
const RECORDS = ['Signed in', 'Exam started', 'Answers saved', 'Record changed', 'Exam finished'];
const PRINTS = ['7c1e 90ab', '3fd2 18e4', 'b05a 6c77', 'e941 d20f', '58c6 a3be'];

function drawTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d')!;
  draw(c);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A printed answer sheet: pink rules and lettered bubbles. */
const questionSheet = (n: number) =>
  drawTexture(724, 1024, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 724, 1024);
    c.fillStyle = PINK;
    c.fillRect(0, 0, 724, 26);
    c.fillStyle = INK;
    c.font = `700 46px ${FONT}`;
    c.fillText(`Question ${n + 1}`, 60, 120);
    c.font = `500 44px ${FONT}`;
    QUESTIONS[n]!.forEach((line, i) => c.fillText(line, 60, 210 + i * 56));
    ['A', 'B', 'C', 'D'].forEach((letter, i) => {
      const y = 400 + i * 130;
      c.strokeStyle = PINK_LINE;
      c.lineWidth = 3;
      c.strokeRect(60, y - 50, 604, 100);
      c.beginPath();
      c.arc(120, y, 30, 0, Math.PI * 2);
      c.strokeStyle = '#c9536f';
      c.lineWidth = 4;
      c.stroke();
      c.fillStyle = '#c9536f';
      c.font = `700 34px ${FONT}`;
      c.textAlign = 'center';
      c.fillText(letter, 120, y + 12);
      c.textAlign = 'left';
      c.fillStyle = '#d9dfda';
      c.fillRect(180, y - 10, [330, 250, 390, 290][i]!, 20);
    });
  });

const auditRecord = (n: number) =>
  drawTexture(724, 1024, (c) => {
    const broken = n === 3;
    c.fillStyle = broken ? '#fdecea' : '#fff';
    c.fillRect(0, 0, 724, 1024);
    c.fillStyle = broken ? RED : GREEN;
    c.fillRect(0, 0, 724, 190);
    c.fillStyle = '#fff';
    c.font = `700 72px ${FONT}`;
    c.fillText(`Record ${n + 1}`, 56, 122);
    c.fillStyle = INK;
    c.font = `700 66px ${FONT}`;
    c.fillText(RECORDS[n]!, 56, 330);
    const row = (label: string, value: string, y: number, colour = INK) => {
      c.fillStyle = '#4a5750';
      c.font = `500 46px ${FONT}`;
      c.fillText(label, 56, y);
      c.fillStyle = colour;
      c.font = `700 70px ${FONT}`;
      c.fillText(value, 56, y + 84);
    };
    row('Record before', n === 0 ? 'First record' : PRINTS[n - 1]!, 480);
    row('This record', PRINTS[n]!, 700, broken ? RED : INK);
    if (broken) {
      c.font = `700 52px ${FONT}`;
      c.fillText('Does not match', 56, 930);
    }
  });

const packetLabel = () =>
  drawTexture(1024, 560, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 1024, 560);
    c.strokeStyle = PINK;
    c.lineWidth = 12;
    c.strokeRect(26, 26, 972, 508);
    c.fillStyle = INK;
    c.textAlign = 'center';
    c.font = `700 104px ${FONT}`;
    c.fillText('Question paper', 512, 210);
    c.font = `500 66px ${FONT}`;
    c.fillText('Do not open before', 512, 350);
    c.fillText('the start time', 512, 434);
  });

const reviewNote = () =>
  drawTexture(900, 520, (c) => {
    c.fillStyle = '#fff6dc';
    c.fillRect(0, 0, 900, 520);
    c.fillStyle = AMBER;
    c.fillRect(0, 0, 900, 34);
    c.fillStyle = INK;
    c.font = `700 72px ${FONT}`;
    c.fillText('Checked by a person', 60, 160);
    c.font = `500 60px ${FONT}`;
    c.fillText('A relative came in.', 60, 270);
    c.fillText('No problem found.', 60, 350);
    c.strokeStyle = GREEN;
    c.lineWidth = 16;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(700, 390);
    c.lineTo(750, 440);
    c.lineTo(840, 310);
    c.stroke();
  });

function place(object: Object3D, [x, y, z, rx, ry, rz, s]: Pose) {
  object.position.set(x, y, z);
  object.rotation.set(rx, ry, rz);
  object.scale.setScalar(s);
}

function buildScene(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 1, 60);
  scene.add(new AmbientLight('#ffffff', 2.1));
  const light = new DirectionalLight('#ffffff', 1.5);
  light.position.set(-2.6, 4.2, 10);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.radius = 6;
  light.shadow.bias = -0.0006;
  Object.assign(light.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 24 });
  scene.add(light);

  const solid = (color: string) => new MeshStandardMaterial({ color, roughness: 0.9 });
  const printed = (texture: CanvasTexture) => new MeshStandardMaterial({ map: texture, roughness: 0.95 });
  const add = (parent: Object3D, geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const desk = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.17 }));
  desk.position.z = -1.15;
  desk.receiveShadow = true;
  scene.add(desk);

  const rig = new Group();
  scene.add(rig);

  // Packet: a pocket that is open at the top and closed by a hinged flap.
  const packet = new Group();
  rig.add(packet);
  const [W, H, D] = [2.4, 3.24, 0.18];
  const card = solid(GREEN);
  add(packet, new BoxGeometry(W, H, 0.02), card, 0, 0, D / 2);
  add(packet, new BoxGeometry(W, H, 0.02), card, 0, 0, -D / 2);
  add(packet, new BoxGeometry(0.02, H, D), card, -W / 2, 0, 0);
  add(packet, new BoxGeometry(0.02, H, D), card, W / 2, 0, 0);
  add(packet, new BoxGeometry(W, 0.02, D), card, 0, -H / 2, 0);
  add(packet, new PlaneGeometry(1.9, 1.04), printed(packetLabel()), 0, -0.82, D / 2 + 0.014);

  const flap = new Group();
  flap.position.set(0, H / 2, -D / 2);
  packet.add(flap);
  const flapShape = new Shape();
  flapShape.moveTo(-W / 2, 0.01);
  flapShape.lineTo(W / 2, 0.01);
  flapShape.lineTo(0.42, -1.2);
  flapShape.lineTo(-0.42, -1.2);
  const flapZ = D + 0.03;
  add(flap, new ExtrudeGeometry(flapShape, { depth: 0.015, bevelEnabled: false }), solid(GREEN_DARK), 0, 0, flapZ);
  add(flap, new BoxGeometry(W, 0.015, D + 0.05), solid(GREEN_DARK), 0, 0.01, D / 2 + 0.02);

  // The seal is two half discs, one on the flap and one on the pocket, so opening the flap breaks it.
  const sealMaterial = solid('#e0567c');
  add(flap, new CircleGeometry(0.34, 40, 0, Math.PI), sealMaterial, 0, -1.2, flapZ + 0.024);
  add(packet, new CircleGeometry(0.34, 40, Math.PI, Math.PI), sealMaterial, 0, H / 2 - 1.2, D / 2 + 0.05);

  const sheetEdge = new BoxGeometry(SHEET_W, SHEET_H, 0.01);
  const sheetFace = new PlaneGeometry(SHEET_W, SHEET_H);
  const paper = solid('#ffffff');
  const sheets = Array.from({ length: SHEETS }, (_, i) => {
    const sheet = new Group();
    add(sheet, sheetEdge, paper);
    add(sheet, sheetFace, printed(questionSheet(i)), 0, 0, 0.006);
    add(sheet, sheetFace, printed(auditRecord(i)), 0, 0, -0.006).rotation.y = Math.PI;
    rig.add(sheet);
    return { sheet, track: sheetTrack(i) };
  });

  const tab = add(sheets[2]!.sheet, new BoxGeometry(0.5, 0.24, 0.02), solid(AMBER), SHEET_W / 2 + 0.16, 1.05, 0);
  const note = add(rig, new PlaneGeometry(2.25, 1.3), printed(reviewNote()));

  // One link between each pair of records. The link after the changed record is snapped.
  const wholeLink = new CapsuleGeometry(0.05, 0.16, 6, 12);
  const halfLink = new CapsuleGeometry(0.05, 0.04, 6, 12);
  const links = Array.from({ length: SHEETS - 1 }, (_, i) => {
    const k = i - (SHEETS - 2) / 2;
    const broken = i === 2;
    const link = new Group();
    link.position.set(k * RECORD_STEP.x, -k * RECORD_STEP.y + 0.17 - RECORD_STEP.y / 2, 0.06);
    link.rotation.z = Math.PI / 2;
    const material = new MeshBasicMaterial({ color: broken ? RED : INK });
    if (broken) {
      add(link, halfLink, material, 0.05, 0.1).rotation.z = 0.7;
      add(link, halfLink, material, -0.05, -0.1).rotation.z = 0.7;
    } else {
      add(link, wholeLink, material);
    }
    rig.add(link);
    return link;
  });

  const pose = (raw: number) => {
    const t = settle(raw);
    place(rig, sample(rigTrack, t));
    place(packet, sample(packetTrack, t));
    packet.visible = t < 1.99;
    flap.rotation.x = flapAngle(t);
    sheets.forEach(({ sheet, track }) => place(sheet, sample(track, t)));

    tab.scale.setScalar(Math.max(0.001, ramp(t, 2.55, 2.8) * (1 - ramp(t, 3.1, 3.35))));
    const noteIn = ramp(t, 2.7, 3) * (1 - ramp(t, 3, 3.3));
    note.visible = noteIn > 0.001;
    note.position.set(1.05 + (1 - noteIn) * 4.5, -1.3, 2);
    note.rotation.z = -0.06;
    links.forEach((link, i) => link.scale.setScalar(Math.max(0.001, ramp(t, 3.7 + i * 0.05, 3.85 + i * 0.05))));
  };

  return {
    render(t: number) {
      pose(t);
      renderer.render(scene, camera);
    },
    resize(width: number, height: number) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const halfTan = Math.tan((camera.fov * Math.PI) / 360);
      // Far enough back that the widest and tallest poses always fit.
      camera.position.z = Math.max(5.9 / (2 * halfTan), 6.1 / (2 * halfTan * camera.aspect)) + 1;
      camera.updateProjectionMatrix();
    },
    dispose() {
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        const material = object.material as Material & { map?: CanvasTexture | null };
        material.map?.dispose();
        material.dispose();
      });
      renderer.dispose();
    }
  };
}

/** Decorative: the text beside it tells the same story, so it is hidden from screen readers. */
export function PacketScene({ getStage, still }: { getStage: () => number; still: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let view: ReturnType<typeof buildScene> | undefined;
    let frame = 0;
    let stopped = false;
    let current = getStage();
    let observer: ResizeObserver | undefined;

    const tick = () => {
      frame = 0;
      const target = still ? Math.round(getStage()) : getStage();
      const gap = target - current;
      current = still || Math.abs(gap) < 0.001 ? target : current + gap * 0.14;
      view?.render(current);
      // Draw only while something is moving, so an older computer is not kept busy.
      if (current !== target) wake();
    };
    const wake = () => {
      if (!frame && !stopped) frame = window.requestAnimationFrame(tick);
    };

    const begin = async () => {
      // The printed text is drawn once, so the typeface must be ready first.
      await Promise.all([document.fonts?.load(`700 40px ${FONT}`), document.fonts?.load(`500 40px ${FONT}`)]).catch(
        () => undefined
      );
      if (stopped) return;
      try {
        view = buildScene(canvas);
      } catch {
        setFailed(true);
        return;
      }
      const fit = () => {
        const box = canvas.parentElement!.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) return;
        view?.resize(box.width, box.height);
        view?.render(current);
        wake();
      };
      observer = new ResizeObserver(fit);
      observer.observe(canvas.parentElement!);
      fit();
      window.addEventListener('scroll', wake, { passive: true });
    };
    void begin();

    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', wake);
      observer?.disconnect();
      view?.dispose();
    };
  }, [getStage, still]);

  if (failed) {
    return (
      <div className="packet-flat" aria-hidden="true">
        <span>Question paper</span>
        <small>Do not open before the start time</small>
      </div>
    );
  }
  return <canvas ref={canvasRef} aria-hidden="true" />;
}
