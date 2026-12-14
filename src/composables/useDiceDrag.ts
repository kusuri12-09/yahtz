import { onMounted, onUnmounted, shallowRef } from "vue";
import type { DieId } from "../../shared/game";

interface DragView {
  id: DieId;
  inRack: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Options {
  enabled: () => boolean;
  rack: () => HTMLElement | null;
  stage: () => HTMLElement | null;
  hold: (id: DieId, held: boolean, slot?: number) => void;
  drop: (id: DieId, x: number, y: number, fromRack: boolean) => void;
}
export function useDiceDrag(options: Options) {
  const view = shallowRef<DragView | null>(null);
  const overRack = shallowRef(false);
  let origin: {
    button: HTMLElement;
    id: DieId;
    inRack: boolean;
    pointer: number;
    x: number;
    y: number;
  } | null = null;
  let moved = false;
  function cancel(): void {
    view.value = null;
    overRack.value = false;
    origin = null;
  }
  function down(event: PointerEvent, id: DieId, inRack: boolean): void {
    if (
      !options.enabled() ||
      event.button !== 0 ||
      origin ||
      !(event.currentTarget instanceof HTMLButtonElement) ||
      event.currentTarget.disabled
    )
      return;
    moved = false;
    origin = {
      button: event.currentTarget,
      id,
      inRack,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
    origin.button.setPointerCapture(event.pointerId);
  }
  const inside = (event: PointerEvent, element: HTMLElement) => {
    const r = element.getBoundingClientRect();
    return (
      event.clientX >= r.left &&
      event.clientX <= r.right &&
      event.clientY >= r.top &&
      event.clientY <= r.bottom
    );
  };
  function move(event: PointerEvent): void {
    if (!origin || event.pointerId !== origin.pointer) return;
    if (
      !moved &&
      Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < 6
    )
      return;
    moved = true;
    const r = origin.button.getBoundingClientRect();
    view.value = {
      id: origin.id,
      inRack: origin.inRack,
      x: event.clientX,
      y: event.clientY,
      width: r.width,
      height: r.height,
    };
    const rack = options.rack();
    overRack.value = rack !== null && inside(event, rack);
  }
  function up(event: PointerEvent): void {
    if (!origin || event.pointerId !== origin.pointer) return;
    const source = origin;
    const dragged = moved;
    const slots = options.rack()?.querySelectorAll<HTMLElement>(".rack-slot");
    const slot =
      dragged && slots
        ? [...slots].findIndex((element) => inside(event, element))
        : -1;
    const stage = options.stage();
    cancel();
    if (!dragged || !options.enabled()) return;
    if (slot >= 0) options.hold(source.id, true, slot);
    else if (stage && inside(event, stage)) {
      const r = stage.getBoundingClientRect();
      options.drop(
        source.id,
        event.clientX - r.left,
        event.clientY - r.top,
        source.inRack,
      );
    }
  }
  function click(id: DieId, inRack: boolean): void {
    if (!moved && options.enabled()) options.hold(id, !inRack);
  }
  function lost(event: PointerEvent): void {
    if (origin?.pointer === event.pointerId) cancel();
  }
  onMounted(() => window.addEventListener("blur", cancel));
  onUnmounted(() => {
    cancel();
    window.removeEventListener("blur", cancel);
  });
  return { view, overRack, down, move, up, cancel, click, lost };
}
