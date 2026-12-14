<script setup lang="ts">
defineProps<{ value: number; mini?: boolean }>();
const positions: readonly (readonly number[])[] = [
  [],
  [4],
  [0, 8],
  [0, 4, 8],
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [0, 2, 3, 5, 6, 8],
];
</script>
<template>
  <span class="face" :class="{ mini }" aria-hidden="true"
    ><i
      v-for="position in 9"
      :key="position"
      :class="{ pip: positions[value]?.includes(position - 1) }"
  /></span>
</template>
