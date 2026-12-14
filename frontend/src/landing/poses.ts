/**
 * Where every part of the exam packet sits at each point of the story.
 * 0 sealed · 1 sealed, turned over in the hand · 2 opened at the start time ·
 * 3 one sheet checked by a person · 4 sheets turned into linked audit records
 */
export const STAGES = 5;
export const SHEETS = 5;

/** x, y, z, rotX, rotY, rotZ, scale */
export type Pose = readonly [number, number, number, number, number, number, number];
type Track = ReadonlyArray<readonly [t: number, pose: Pose]>;

const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 0 before `from`, 1 after `to`, eased in between. */
export const ramp = (t: number, from: number, to: number) => smooth(clamp01((t - from) / (to - from)));

/** Rests on each whole stage for a while, so the scene is still while the text beside it is read. */
export function settle(t: number): number {
  const stage = Math.min(STAGES - 2, Math.max(0, Math.floor(t)));
  return stage + clamp01((t - stage - 0.22) / 0.56);
}

export function sample(track: Track, t: number): Pose {
  const last = track[track.length - 1]!;
  if (t <= track[0]![0]) return track[0]![1];
  if (t >= last[0]) return last[1];
  const next = track.findIndex(([time]) => time > t);
  const [t0, a] = track[next - 1]!;
  const [t1, b] = track[next]!;
  const k = smooth((t - t0) / (t1 - t0));
  return a.map((v, i) => v + (b[i]! - v) * k) as unknown as Pose;
}

export const rigTrack: Track = [
  [0, [0, 0, 0, -0.1, -0.5, 0.05, 1.38]],
  [1, [0, 0, 0, 0.08, 0.42, -0.05, 1.38]],
  [1.5, [0, 0, 0, 0, 0.05, 0, 1]],
  [2, [0, 0, 0, 0, 0, 0, 1]]
];

export const packetTrack: Track = [
  [1.3, [0, 0, 0, 0, 0, 0, 1]],
  [1.72, [0, -2.2, 0, 0, 0, 0, 1]],
  [2, [0, -8, -0.6, -0.3, 0, 0, 1]]
];

/** The flap swings from closed (0) to folded back behind the packet. */
export const flapAngle = (t: number) => -3.05 * ramp(t, 1.04, 1.34);

/** Records hang like a staircase with a narrow gap, which each link bridges. */
export const RECORD_STEP = { x: 1.2, y: 0.8 };

export function sheetTrack(i: number): Track {
  const k = i - (SHEETS - 1) / 2;
  const inside: Pose = [0, 0, k * 0.012, 0, 0, 0, 1];
  const chosen = i === 2;
  return [
    [1.3, inside],
    [1.72, [k * 0.08, 1.15, k * 0.03, 0, 0, -k * 0.02, 1]],
    [2, [k * 0.82, 0.1 - k * k * 0.07, 0.2 + i * 0.06, 0, 0, -k * 0.1, 1]],
    [
      3,
      chosen
        ? [-0.35, 0.1, 1.5, 0, 0.12, 0.03, 1.08]
        : [k * 0.98, 0.1 - k * k * 0.05, -0.75 + i * 0.05, 0, 0, -k * 0.07, 0.94]
    ],
    [4, [k * RECORD_STEP.x, -k * RECORD_STEP.y, 0, 0, Math.PI, 0, 0.52]]
  ];
}
