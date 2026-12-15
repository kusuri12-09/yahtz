<script setup lang="ts">
import { computed } from "vue";
import DiceFace from "./DiceFace.vue";
import type { DieValue } from "../../shared/game";
import { orientFaces } from "../simulation/cubeFaces";
const props = defineProps<{
  value: DieValue;
  faces?: readonly DieValue[] | undefined;
}>();
const sides = computed(() => {
  if (props.faces?.length === 6) return orientFaces(props.faces, props.value);
  const remaining = [1, 2, 3, 4, 5, 6].filter(
    (value) => value !== props.value && value !== 7 - props.value,
  );
  const [right = 2, top = 3] = remaining;
  return [props.value, right, top, 7 - top, 7 - right, 7 - props.value];
});
</script>
<template>
  <span class="cube"
    ><span v-for="(side, index) in sides" :key="index" class="cube-side"
      ><DiceFace :value="side" /></span
  ></span>
</template>
