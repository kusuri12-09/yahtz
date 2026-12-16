<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";

const visible = ref(true);
let timer: ReturnType<typeof setTimeout>;
onMounted(() => {
  timer = setTimeout(() => {
    visible.value = false;
  }, 3600);
});
onUnmounted(() => clearTimeout(timer));
</script>

<template>
  <div v-if="visible" class="result-fireworks" aria-hidden="true">
    <span
      v-for="burst in 5"
      :key="burst"
      class="result-burst"
      :style="{
        left: `${15 + ((burst * 29) % 72)}%`,
        top: `${18 + ((burst * 17) % 35)}%`,
        '--delay': `${(burst - 1) * 380}ms`,
      }"
    >
      <i
        v-for="spark in 20"
        :key="spark"
        :style="{
          '--angle': `${spark * 18}deg`,
          '--distance': `${75 + (spark % 4) * 22}px`,
          '--spark-color': ['#ffd166', '#edac45', '#f5e8bf', '#83d6c3'][
            spark % 4
          ],
        }"
      />
    </span>
  </div>
</template>

<style scoped>
.result-fireworks {
  position: fixed;
  inset: 0;
  z-index: 30;
  pointer-events: none;
  overflow: hidden;
}
.result-burst {
  position: absolute;
  width: 0;
  height: 0;
}
.result-burst i {
  position: absolute;
  width: 5px;
  height: 12px;
  border-radius: 3px;
  background: var(--spark-color);
  box-shadow: 0 0 8px var(--spark-color);
  opacity: 0;
  animation: result-spark 1.65s ease-out var(--delay) both;
}
@keyframes result-spark {
  0% {
    opacity: 0;
    transform: rotate(var(--angle)) translateY(0) scale(0.3);
  }
  12% {
    opacity: 1;
  }
  65% {
    opacity: 0.8;
  }
  100% {
    opacity: 0;
    transform: rotate(var(--angle)) translateY(calc(-1 * var(--distance)))
      scale(0.2);
  }
}
@media (prefers-reduced-motion: reduce) {
  .result-fireworks {
    display: none;
  }
}
</style>
