<script setup lang="ts">
import { nextTick, useTemplateRef } from "vue";
import { useGame } from "./composables/useGame";
import DiceBoard from "./components/DiceBoard.vue";
import ScoreSheet from "./components/ScoreSheet.vue";
import GameIcon from "./components/GameIcon.vue";

const {
  state,
  busy,
  best,
  dark,
  total,
  done,
  rollEnabled,
  turn,
  lastCategory,
  hold,
  sort,
  select,
  beginRoll,
  finishRoll,
  reset,
} = useGame();
const board = useTemplateRef<InstanceType<typeof DiceBoard>>("board");
const settings = useTemplateRef<HTMLDialogElement>("settings");
async function roll(): Promise<void> {
  if (!beginRoll()) return;
  if (await board.value?.roll()) finishRoll();
}
async function restart(): Promise<void> {
  board.value?.reset();
  reset();
  settings.value?.close();
  await nextTick();
  board.value?.reset();
}
function closeBackdrop(event: MouseEvent): void {
  if (event.target !== settings.value || !settings.value) return;
  const r = settings.value.getBoundingClientRect();
  if (
    event.clientX < r.left ||
    event.clientX > r.right ||
    event.clientY < r.top ||
    event.clientY > r.bottom
  )
    settings.value.close();
}
</script>
<template>
  <main aria-label="요트다이스" :class="{ complete: done }">
    <nav>
      <button
        id="theme"
        class="icon-button"
        aria-label="테마 전환"
        @click="dark = !dark"
      >
        <GameIcon :name="dark ? 'moon' : 'sun'" /></button
      ><button
        id="settings"
        class="icon-button"
        aria-label="설정"
        aria-haspopup="dialog"
        @click="settings?.showModal()"
      >
        <GameIcon name="settings" />
      </button>
    </nav>
    <header>
      <svg class="mark" viewBox="0 0 86 72" aria-hidden="true">
        <path d="M40 4v44H9z" fill="currentColor" />
        <path d="M46 15v33h26z" fill="#edac45" />
        <path d="M6 54h73L65 68H23z" fill="currentColor" />
      </svg>
      <div class="scores">
        <div :aria-label="`총점 ${total.total}`">
          <GameIcon name="score" /><strong id="total">{{ total.total }}</strong>
        </div>
        <div :aria-label="`최고 점수 ${best}`">
          <GameIcon name="trophy" /><strong id="best">{{ best }}</strong>
        </div>
      </div>
    </header>
    <div class="game-layout">
      <div class="table-area">
        <section class="toolbar">
          <span id="turn">{{ turn }} <span>/ 12</span></span>
        </section>
        <DiceBoard
          ref="board"
          :state="state"
          :busy="busy"
          :done="done"
          :roll-enabled="rollEnabled"
          @hold="hold"
          @sort="sort"
          @roll="roll"
        />
      </div>
      <ScoreSheet
        :state="state"
        :busy="busy"
        :last-category="lastCategory"
        :done="done"
        @select="select"
      />
    </div>
  </main>
  <dialog
    id="settings-modal"
    ref="settings"
    aria-label="설정"
    @click="closeBackdrop"
  >
    <div class="settings-actions">
      <button
        id="restart"
        class="icon-button"
        aria-label="새 게임"
        @click="restart"
      >
        <GameIcon name="restart" /></button
      ><button
        id="close-settings"
        class="icon-button"
        aria-label="설정 닫기"
        @click="settings?.close()"
      >
        <GameIcon name="close" />
      </button>
    </div>
  </dialog>
</template>
