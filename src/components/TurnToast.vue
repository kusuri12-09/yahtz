<script setup lang="ts">
import { onUnmounted, ref, watch } from "vue";
import GameIcon from "./GameIcon.vue";
const props = defineProps<{
  notice: { key: string; nickname: string } | null;
  blocked: boolean;
}>();
const visible = ref(false);
let timer: ReturnType<typeof setTimeout>;
watch(
  () => props.notice?.key,
  () => {
    clearTimeout(timer);
    visible.value = !!props.notice;
    timer = setTimeout(() => (visible.value = false), 3500);
  },
);
onUnmounted(() => clearTimeout(timer));
</script>
<template>
  <Transition name="turn-notice"
    ><div
      v-if="visible && notice && !blocked"
      :key="notice.key"
      class="turn-notice"
      role="status"
    >
      <span class="turn-notice-icon"><GameIcon name="roll" /></span
      ><span
        ><strong>{{ notice.nickname }}</strong> 님의 차례</span
      ><i /></div
  ></Transition>
</template>
<style scoped>
.turn-notice {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100vw - 140px);
  padding: 10px 20px 10px 10px;
  border-radius: 28px;
  background: var(--bg);
  color: var(--ink);
  border: 1px solid var(--accent);
  box-shadow: 0 5px 24px #0002;
  font-size: 14px;
  overflow: hidden;
}
.turn-notice > span:last-of-type {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.turn-notice-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--accent);
  color: #50493f;
}
.turn-notice svg {
  width: 19px;
  height: 19px;
}
.turn-notice i {
  position: absolute;
  bottom: 0;
  left: 12px;
  right: 12px;
  height: 2px;
  background: var(--accent);
  transform-origin: left;
  animation: turn-duration 3.5s linear forwards;
}
@keyframes turn-duration {
  to {
    transform: scaleX(0);
  }
}
.turn-notice-enter-active,
.turn-notice-leave-active {
  transition:
    opacity 0.2s,
    margin-bottom 0.2s;
}
.turn-notice-enter-from,
.turn-notice-leave-to {
  opacity: 0;
  margin-bottom: -8px;
}
@media (prefers-reduced-motion: reduce) {
  .turn-notice i {
    animation: none;
  }
  .turn-notice-enter-active,
  .turn-notice-leave-active {
    transition: none;
  }
}
</style>
