import { DIE_IDS } from "../../shared/game";
import type { DieId } from "../../shared/game";

interface Body {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  settle: {
    x: number;
    y: number;
    z: number;
    tx: number;
    ty: number;
    tz: number;
  } | null;
}
interface Bounds {
  width: number;
  height: number;
  size: number;
}
const body = (): Body => ({
  x: 0,
  y: 0,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  spinX: 0,
  spinY: 0,
  spinZ: 0,
  settle: null,
});
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

// This engine owns only transforms and motion; game values and rules live outside it.
export class DiceSimulation {
  private readonly bodies: [Body, Body, Body, Body, Body] = [
    body(),
    body(),
    body(),
    body(),
    body(),
  ];
  private initialized = false;
  private frame = 0;
  private complete: ((finished: boolean) => void) | null = null;
  constructor(private readonly stage: HTMLElement) {}

  private bounds(): Bounds {
    const die = this.stage.querySelector<HTMLElement>(".die");
    return {
      width: this.stage.clientWidth,
      height: this.stage.clientHeight,
      size: die?.offsetWidth ?? 64,
    };
  }
  private paint(): void {
    DIE_IDS.forEach((id) => {
      const element = this.stage.querySelector<HTMLElement>(
        `[data-die="${id}"]`,
      );
      const b = this.bodies[id];
      if (!element) return;
      element.style.transform = `translate3d(${b.x}px,${b.y - b.z}px,0) rotate(${b.rz}deg)`;
      const cube = element.querySelector<HTMLElement>(".cube");
      if (cube)
        cube.style.transform = `rotateX(${b.rx}deg) rotateY(${b.ry}deg)`;
    });
  }
  layout(held: readonly boolean[], priority?: DieId): void {
    const { width, height, size } = this.bounds();
    if (!this.initialized) {
      DIE_IDS.forEach((id) => {
        this.bodies[id].x = (width - size) * (0.22 + (id % 2) * 0.53);
        this.bodies[id].y = 35 + (Math.floor(id / 2) * (height - 100)) / 3;
      });
      this.initialized = true;
    }
    if (this.complete) return;
    const active = [...DIE_IDS]
      .filter((id) => !held[id])
      .sort((a, b) => Number(b === priority) - Number(a === priority));
    const gap = 16;
    const columns = Math.max(1, Math.floor((width - 24 + gap) / (size + gap)));
    const rows = Math.max(1, Math.floor((height - 28 + gap) / (size + gap)));
    const slots = Array.from({ length: columns * rows }, (_, index) => ({
      x:
        columns === 1
          ? (width - size) / 2
          : 12 + ((index % columns) * (width - size - 24)) / (columns - 1),
      y:
        rows === 1
          ? (height - size) / 2
          : 14 +
            (Math.floor(index / columns) * (height - size - 28)) / (rows - 1),
    }));
    const placed: Body[] = [];
    for (const id of active) {
      const b = this.bodies[id];
      b.x = clamp(b.x, 12, width - size - 12);
      b.y = clamp(b.y, 14, height - size - 14);
      const clear = (p: { x: number; y: number }) =>
        placed.every(
          (other) =>
            Math.abs(p.x - other.x) >= size + gap - 0.01 ||
            Math.abs(p.y - other.y) >= size + gap - 0.01,
        );
      if (!clear(b)) {
        const free = slots
          .filter(clear)
          .sort(
            (a, c) =>
              Math.hypot(a.x - b.x, a.y - b.y) -
              Math.hypot(c.x - b.x, c.y - b.y),
          )[0];
        if (free) Object.assign(b, free);
        else {
          // If arbitrary positions fragment the board, repack onto nonoverlapping cells.
          const available = [...slots];
          for (const activeId of active) {
            const current = this.bodies[activeId];
            available.sort(
              (a, c) =>
                Math.hypot(a.x - current.x, a.y - current.y) -
                Math.hypot(c.x - current.x, c.y - current.y),
            );
            const position = available.shift();
            if (position) Object.assign(current, position);
          }
          break;
        }
      }
      placed.push(b);
    }
    this.paint();
  }
  drop(id: DieId, x: number, y: number): void {
    const { size } = this.bounds();
    this.bodies[id].x = x - size / 2;
    this.bodies[id].y = y - size / 2;
  }
  reset(held: readonly boolean[]): void {
    this.cancel();
    this.initialized = false;
    DIE_IDS.forEach((id) => Object.assign(this.bodies[id], body()));
    this.layout(held);
  }
  cancel(): void {
    cancelAnimationFrame(this.frame);
    const complete = this.complete;
    this.complete = null;
    complete?.(false);
  }
  roll(held: readonly boolean[], reducedMotion: boolean): Promise<boolean> {
    this.cancel();
    this.layout(held);
    DIE_IDS.forEach((id) => {
      if (held[id]) return;
      const b = this.bodies[id];
      b.vx = (Math.random() > 0.5 ? 1 : -1) * (220 + Math.random() * 260);
      b.vy = (Math.random() - 0.5) * 650;
      b.vz = 240 + Math.random() * 160;
      b.z = 0;
      b.spinX = (Math.random() - 0.5) * 1100;
      b.spinY = 600 + Math.random() * 700;
      b.spinZ = (Math.random() - 0.5) * 160;
      b.settle = null;
    });
    return new Promise((resolve) => {
      this.complete = resolve;
      const start = performance.now();
      let previous = start;
      const tick = (now: number) => {
        const dt = Math.min((now - previous) / 1000, 0.035);
        previous = now;
        const elapsed = now - start;
        const { width, height, size } = this.bounds();
        DIE_IDS.forEach((id) => {
          if (held[id]) return;
          const b = this.bodies[id];
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.vz -= 1050 * dt;
          b.z += b.vz * dt;
          if (b.z < 0) {
            b.z = 0;
            b.vz = Math.abs(b.vz) * 0.43;
          }
          if (b.x < 12 || b.x > width - size - 12) {
            b.x = clamp(b.x, 12, width - size - 12);
            b.vx *= -0.7;
          }
          if (b.y < 14 || b.y > height - size - 14) {
            b.y = clamp(b.y, 14, height - size - 14);
            b.vy *= -0.7;
          }
          const drag = Math.exp(-1.7 * dt);
          b.vx *= drag;
          b.vy *= drag;
          b.rx += b.spinX * dt;
          b.ry += b.spinY * dt;
          b.rz += b.spinZ * dt;
          b.spinX *= drag;
          b.spinY *= drag;
          b.spinZ *= drag;
        });
        for (const i of DIE_IDS)
          for (const j of DIE_IDS) {
            if (j <= i || held[i] || held[j]) continue;
            const a = this.bodies[i],
              b = this.bodies[j],
              dx = b.x - a.x,
              dy = b.y - a.y,
              distance = Math.hypot(dx, dy),
              min = size * 1.32;
            if (distance >= min) continue;
            const nx = distance ? dx / distance : 1,
              ny = distance ? dy / distance : 0,
              overlap = min - distance;
            a.x -= nx * overlap * 0.5;
            a.y -= ny * overlap * 0.5;
            b.x += nx * overlap * 0.5;
            b.y += ny * overlap * 0.5;
            const speed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (speed < 0) {
              a.vx += speed * nx * 0.8;
              a.vy += speed * ny * 0.8;
              b.vx -= speed * nx * 0.8;
              b.vy -= speed * ny * 0.8;
            }
          }
        if (elapsed > 1100) {
          const ease = 1 - Math.pow(1 - Math.min(1, (elapsed - 1100) / 650), 3);
          DIE_IDS.forEach((id) => {
            if (held[id]) return;
            const b = this.bodies[id];
            if (!b.settle) {
              b.settle = {
                x: b.rx,
                y: b.ry,
                z: b.rz,
                tx: Math.round(b.rx / 360) * 360,
                ty: Math.round(b.ry / 360) * 360,
                tz: Math.round(b.rz / 360) * 360,
              };
              b.spinX = 0;
              b.spinY = 0;
              b.spinZ = 0;
            }
            const s = b.settle;
            b.rx = s.x + (s.tx - s.x) * ease;
            b.ry = s.y + (s.ty - s.y) * ease;
            b.rz = s.z + (s.tz - s.z) * ease;
          });
        }
        this.paint();
        if (elapsed < (reducedMotion ? 0 : 1850)) {
          this.frame = requestAnimationFrame(tick);
          return;
        }
        DIE_IDS.forEach((id) => {
          if (!held[id])
            Object.assign(this.bodies[id], {
              rx: 0,
              ry: 0,
              rz: 0,
              z: 0,
              settle: null,
            });
        });
        this.complete = null;
        this.layout(held);
        resolve(true);
      };
      this.frame = requestAnimationFrame(tick);
    });
  }
}
