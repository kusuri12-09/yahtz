<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, useTemplateRef, watch } from "vue";
import { DIE_IDS } from "../../shared/game";
import type { DieId, DieValue, GameState } from "../../shared/game";
import { DiceSimulation } from "../simulation/diceSimulation";
import { useDiceDrag } from "../composables/useDiceDrag";
import DiceFace from "./DiceFace.vue";
import DiceCube from "./DiceCube.vue";
import GameIcon from "./GameIcon.vue";

const props = defineProps<{
  state: GameState;
  busy: boolean;
  done: boolean;
  rollEnabled: boolean;
  interactive?: boolean | undefined;
  lockedDice?: readonly number[];
  dieFaces?: readonly (readonly DieValue[])[] | undefined;
  allowInitialHold?: boolean;
}>();
const emit = defineEmits<{
  hold: [id: DieId, held: boolean, slot?: number];
  sort: [];
  holdAll: [];
  roll: [];
  move: [id: DieId, x: number, y: number];
}>();
const stage = useTemplateRef<HTMLElement>("stage");
const rack = useTemplateRef<HTMLElement>("rack");
let simulation: DiceSimulation | null = null;
let observer: ResizeObserver | null = null;
const drag = useDiceDrag({
  enabled: () =>
    props.interactive !== false &&
    !props.busy &&
    !props.done &&
    (props.state.rolls > 0 || !!props.allowInitialHold),
  rack: () => rack.value,
  stage: () => stage.value,
  hold: (id, held, slot) => emit("hold", id, held, slot),
  drop: (id, x, y, fromRack) => {
    simulation?.drop(id, x, y);
    const element = stage.value;
    if (element && props.interactive !== undefined) {
      const die = element.querySelector<HTMLElement>(".die");
      const size = die ? parseFloat(getComputedStyle(die).width) || 64 : 64;
      emit(
        "move",
        id,
        Math.max(
          0,
          Math.min(1, (x - size / 2 - 12) / (element.clientWidth - size - 24)),
        ),
        Math.max(
          0,
          Math.min(1, (y - size / 2 - 14) / (element.clientHeight - size - 28)),
        ),
      );
    }
    if (fromRack) emit("hold", id, false);
    void nextTick(() => simulation?.layout(props.state.held, id));
  },
});
const { view, overRack } = drag;
watch(
  () => props.state,
  () => {
    void nextTick(() => simulation?.layout(props.state.held));
  },
);
watch(
  () => props.busy,
  (busy) => {
    if (busy) drag.cancel();
  },
);
onMounted(() => {
  if (!stage.value) return;
  simulation = new DiceSimulation(stage.value);
  simulation.layout(props.state.held);
  observer = new ResizeObserver(() => simulation?.layout(props.state.held));
  observer.observe(stage.value);
});
onUnmounted(() => {
  observer?.disconnect();
  simulation?.cancel();
});
async function roll(
  duration?: number,
  animatedHeld?: readonly boolean[],
): Promise<boolean> {
  drag.cancel();
  await nextTick();
  return (
    simulation?.roll(
      animatedHeld ?? props.state.held,
      matchMedia("(prefers-reduced-motion: reduce)").matches,
      duration,
    ) ?? false
  );
}
function reset(): void {
  drag.cancel();
  simulation?.reset(props.state.held);
}
function position(id: DieId, x: number, y: number): void {
  simulation?.position(id, x, y, props.state.held);
}
defineExpose({ roll, reset, position });
</script>
<template>
  <section class="tray" aria-label="주사위">
    <div
      id="rack"
      ref="rack"
      aria-label="고정한 주사위 배치대"
      :class="{ 'drop-target': overRack }"
    >
      <button
        id="sort-rack"
        class="icon-button"
        aria-label="배치대 주사위 숫자순 정렬"
        :disabled="
          interactive === false ||
          busy ||
          state.rackSlots.filter((id) => id !== null).length < 2
        "
        @click="$emit('sort')"
      >
        <GameIcon name="sort" />
      </button>
      <div id="rack-slots">
        <button
          v-for="(id, slot) in state.rackSlots"
          :key="slot"
          class="rack-slot"
          :class="{
            occupied: id !== null,
            locked: id !== null && lockedDice?.includes(id),
            'drag-source': id !== null && view?.id === id && view.inRack,
          }"
          :data-die="id ?? undefined"
          :aria-label="
            id === null
              ? `빈 배치대 ${slot + 1}`
              : `주사위 ${id + 1}, ${state.dice[id]}, 고정 해제`
          "
          :disabled="
            interactive === false ||
            id === null ||
            busy ||
            done ||
            lockedDice?.includes(id)
          "
          @click="id !== null && drag.click(id, true)"
          @pointerdown="id !== null && drag.down($event, id, true)"
          @pointermove="drag.move"
          @pointerup="drag.up"
          @pointercancel="drag.cancel"
          @lostpointercapture="drag.lost"
        >
          <DiceFace v-if="id !== null" :value="state.dice[id] ?? 1" />
          <GameIcon
            v-if="id !== null && lockedDice?.includes(id)"
            name="lock"
            class="die-lock"
          />
        </button>
      </div>
      <button
        id="hold-all"
        class="icon-button"
        aria-label="모든 주사위 배치대에 올리고 숫자순 정렬"
        :disabled="
          interactive === false ||
          busy ||
          done ||
          (!state.rolls && !allowInitialHold)
        "
        @click="$emit('holdAll')"
      >
        <GameIcon name="holdAll" />
      </button>
    </div>
    <div id="dice" ref="stage">
      <button
        v-for="id in DIE_IDS"
        :key="id"
        class="die"
        :class="{
          settled: !busy || state.held[id],
          'drag-source': view?.id === id && !view.inRack,
        }"
        :data-die="id"
        :hidden="state.held[id]"
        :aria-pressed="state.held[id]"
        :aria-label="`주사위 ${id + 1}, ${state.dice[id]}`"
        :disabled="
          interactive === false ||
          (!state.rolls && !allowInitialHold) ||
          done ||
          busy ||
          lockedDice?.includes(id)
        "
        @click="drag.click(id, false)"
        @pointerdown="drag.down($event, id, false)"
        @pointermove="drag.move"
        @pointerup="drag.up"
        @pointercancel="drag.cancel"
        @lostpointercapture="drag.lost"
      >
        <DiceCube :value="state.dice[id] ?? 1" :faces="dieFaces?.[id]" />
      </button>
    </div>
    <div class="roll-controls">
      <div id="rolls" :aria-label="`남은 굴리기 ${3 - state.rolls}회`">
        <i
          v-for="n in 3"
          :key="n"
          :class="{ available: n <= 3 - state.rolls }"
        />
      </div>
      <button
        id="roll"
        aria-label="주사위 굴리기"
        :disabled="!rollEnabled"
        @click="$emit('roll')"
      >
        <GameIcon name="roll" />
      </button>
    </div>
  </section>
  <Teleport to="body"
    ><div
      v-if="view"
      class="drag-die"
      aria-hidden="true"
      :style="{
        left: `${view.x}px`,
        top: `${view.y}px`,
        width: `${view.width}px`,
        height: `${view.height}px`,
      }"
    >
      <DiceFace :value="state.dice[view.id] ?? 1" /></div
  ></Teleport>
</template>
