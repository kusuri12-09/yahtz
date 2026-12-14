import { expect, it } from "vitest";
import {
  ROLL_DURATION,
  ROTATION_DURATION,
  rotationAt,
  rotationTarget,
} from "../../src/simulation/rotation";

it("모든 축이 결과 면을 향하는 완전한 회전으로 끝난다", () => {
  for (const random of [() => 0.1, () => 0.9]) {
    const target = rotationTarget(random);
    for (const value of Object.values(target)) {
      expect(value % 360).toBeCloseTo(0);
      expect(rotationAt(value, ROTATION_DURATION)).toBe(value);
    }
  }
});
it("회전 방향과 속도가 끝에서 바뀌거나 다시 빨라지지 않는다", () => {
  for (const target of [-1080, -720, -360, 360, 720, 1080]) {
    let previous = 0,
      previousSpeed = Infinity;
    for (let elapsed = 16; elapsed < ROLL_DURATION; elapsed += 16) {
      const angle = rotationAt(target, elapsed),
        speed = (angle - previous) * Math.sign(target);
      expect(speed).toBeGreaterThanOrEqual(-0.000001);
      expect(speed).toBeLessThanOrEqual(previousSpeed + 0.000001);
      previous = angle;
      previousSpeed = speed;
    }
  }
});
it("마지막 정착 구간에는 결과 면이 고정되어 있다", () => {
  for (
    let elapsed = ROTATION_DURATION;
    elapsed <= ROLL_DURATION;
    elapsed += 16
  ) {
    expect(rotationAt(1080, elapsed)).toBe(1080);
    expect(rotationAt(-720, elapsed)).toBe(-720);
  }
});
