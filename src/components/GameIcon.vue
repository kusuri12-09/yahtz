<script setup lang="ts">
defineProps<{
  name:
    | "sun"
    | "moon"
    | "settings"
    | "restart"
    | "close"
    | "sort"
    | "holdAll"
    | "roll"
    | "score"
    | "trophy"
    | "crown"
    | "users"
    | "plus"
    | "join"
    | "link"
    | "leave"
    | "check"
    | "play"
    | "edit"
    | "warning"
    | "sparkles"
    | "lock"
    | "send"
    | "reply";
}>();
const paths = {
  send: "m3 11 18-8-8 18-2-8-8-2Zm8 2L21 3",
  reply: "m9 5-6 6 6 6m-6-6h11a6 6 0 0 1 6 6v3",
  crown: "m3 6 5 4 4-7 4 7 5-4-2 12H5zM5 21h14",
  lock: "M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
  sparkles:
    "m12 2 2.5 6.5L21 11l-6.5 2.5L12 20l-2.5-6.5L3 11l6.5-2.5zM20 2v4m-2-2h4M4 18v4m-2-2h4",
  holdAll: "M4 13v7h16v-7M12 3v12m-4-4 4 4 4-4M5 6h2m10 0h2",
  users:
    "M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M17 4a3 3 0 0 1 0 6m1 4a4 4 0 0 1 3 4v2",
  plus: "M12 5v14M5 12h14",
  join: "M14 3h6v18h-6M3 12h12m-4-4 4 4-4 4",
  link: "M10 13a5 5 0 0 0 7 .1l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.1l-3 3a5 5 0 0 0 7 7l2-2",
  leave: "M10 3H4v18h6m3-9h8m-4-4 4 4-4 4",
  check: "m5 12 4 4L19 6",
  play: "m8 4 12 8-12 8z",
  edit: "m15 4 5 5M4 20l4-1L21 6l-5-5L3 14z",
  warning: "m12 3 10 18H2zM12 9v4m0 4h.01",
  sun: "M12 3v2m0 14v2M3 12h2m14 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  moon: "M20 13A9 9 0 0 1 11 4a9 9 0 1 0 9 9Z",
  settings:
    "m10 3-.5 2-2 .9-1.8-.5-2 3.4 1.5 1.5v2.4L3.7 14l2 3.4 1.8-.5 2 .9.5 2.2h4l.5-2.2 2-.9 1.8.5 2-3.4-1.5-1.3v-2.4L20.8 9l-2-3.4-1.8.5-2-.9-.5-2.2z",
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
      <circle v-if="name === 'settings'" cx="12" cy="11.5" r="3" />
    </template>
  </svg>
</template>
