<script setup lang="ts">
defineProps<{
  name:
    | "sun"
    | "moon"
    | "settings"
    | "restart"
    | "close"
    | "sort"
    | "roll"
    | "score"
    | "trophy";
}>();
const paths = {
  sun: "M12 3v2m0 14v2M3 12h2m14 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  moon: "M20 13A9 9 0 0 1 11 4a9 9 0 1 0 9 9Z",
  settings:
    "m9 3-.5 2-2 .9-1.8-.5-2 3.4 1.5 1.5v2.4L2.7 14l2 3.4 1.8-.5 2 .9.5 2.2h4l.5-2.2 2-.9 1.8.5 2-3.4-1.5-1.3v-2.4L19.8 9l-2-3.4-1.8.5-2-.9-.5-2.2z",
  restart: "M20 7v5h-5M20 12a8 8 0 1 0-2 5M20 12l-5-5",
  close: "m6 6 12 12M6 18 18 6",
  sort: "M6 4v16m-3-3 3 3 3-3M12 5h3m-3 7h5m-5 7h8",
  score: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h4",
  trophy:
    "M8 3h8v7a4 4 0 0 1-8 0zM8 5H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4m-4 2v6m-4 0h8",
};
</script>
<template>
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <template v-if="name === 'roll'">
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <g fill="currentColor" stroke="none">
        <circle cx="8" cy="8" r="1.3" />
        <circle cx="16" cy="8" r="1.3" />
        <circle cx="12" cy="12" r="1.3" />
        <circle cx="8" cy="16" r="1.3" />
        <circle cx="16" cy="16" r="1.3" />
      </g>
    </template>
    <template v-else>
      <path :d="paths[name]" />
      <circle v-if="name === 'settings'" cx="11.3" cy="11.5" r="3" />
    </template>
  </svg>
</template>
