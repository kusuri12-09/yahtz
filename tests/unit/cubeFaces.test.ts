import { expect, it } from "vitest";
import { orientFaces } from "../../src/simulation/cubeFaces";
import type { DieValue } from "../../shared/game";

it("중복된 면을 보존하면서 실제 결과 면을 정면으로 향하게 한다", () => {
  const faces: DieValue[] = [1, 5, 5, 4, 5, 6];
  for (const result of [1, 4, 5, 6] as const) {
    const oriented = orientFaces(faces, result);
    expect(oriented[0]).toBe(result);
    expect([...oriented].sort()).toEqual([...faces].sort());
    expect(oriented.filter((v) => v === 5)).toHaveLength(3);
    expect(oriented).not.toContain(2);
    expect(oriented).not.toContain(3);
  }
});
