export const ROLL_DURATION = 1850;
export const ROTATION_DURATION = 1050;

// Plan complete turns at throw time: no late correction from a different face.
export function rotationTarget(random: () => number = Math.random): {
  x: number;
  y: number;
  z: number;
} {
  const direction = () => (random() < 0.5 ? -1 : 1);
  return {
    x: direction() * 360 * (2 + Math.floor(random() * 2)),
    y: direction() * 360 * (2 + Math.floor(random() * 2)),
    z: direction() * 360,
  };
}
export function rotationAt(target: number, elapsed: number): number {
  const progress = Math.max(0, Math.min(1, elapsed / ROTATION_DURATION));
  return target * (1 - (1 - progress) ** 3);
}
