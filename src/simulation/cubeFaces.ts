import type { DieValue } from "../../shared/game";

// Front, right, top, bottom, left, back. These are cube rotations, not new faces.
const orientations = [
  [0, 1, 2, 3, 4, 5],
  [1, 5, 2, 3, 0, 4],
  [2, 1, 5, 0, 4, 3],
  [3, 1, 0, 5, 4, 2],
  [4, 0, 2, 3, 5, 1],
  [5, 4, 2, 3, 1, 0],
] as const;
export function orientFaces(
  faces: readonly DieValue[],
  result: DieValue,
): DieValue[] {
  const front = Math.max(0, faces.indexOf(result));
  return orientations[front]!.map((index) => faces[index]!);
}
