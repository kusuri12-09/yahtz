<script setup lang="ts">
import { computed } from "vue";
import {
  achievedCategories,
  CATEGORY_NAMES,
  score,
  totals,
} from "../../shared/game";
import type { GameState } from "../../shared/game";
import DiceFace from "./DiceFace.vue";
const props = defineProps<{
  state: GameState;
  busy: boolean;
  rolling: boolean;
  lastCategory: number;
  done: boolean;
  previewValues?: number[] | undefined;
  hasResult?: boolean;
  yachtOnlyHighlight?: boolean;
  blessingEffect?: { category: number; multiplier: number; key: number } | null;
}>();
defineEmits<{ select: [category: number] }>();
const total = computed(() => totals(props.state.scores));
const formatScore = (value: number) =>
  Number(value.toFixed(2)).toLocaleString();
const achieved = computed(() =>
  props.rolling
    ? []
    : achievedCategories(
        props.hasResult ? { ...props.state, rolls: 1 } : props.state,
      ).filter((id) => !props.yachtOnlyHighlight || id === 11),
);
const categories = computed(() =>
  CATEGORY_NAMES.map((name, id) => {
    const recorded = props.state.scores[id] ?? null;
    return {
      id,
      name,
      filled: recorded !== null,
      value:
        recorded ??
        (!props.rolling && (props.state.rolls || props.hasResult)
          ? (props.previewValues?.[id] ?? score(props.state.dice, id))
          : null),
    };
  }),
);
</script>
<template>
  <aside class="score-area" aria-label="점수판">
    <section id="sheet" aria-label="족보">
      <button
        v-for="category in categories"
        :key="category.id"
        class="category"
        :class="{
          filled: category.filled,
          preview: !category.filled,
          last: category.id === lastCategory,
          achieved: achieved.includes(category.id),
          'yacht-achieved': category.id === 11 && achieved.includes(11),
        }"
        :aria-label="`${category.name}${category.value === null ? '' : `, ${category.value}점`}${category.filled ? ', 기록됨' : ''}${achieved.includes(category.id) ? ', 달성' : ''}`"
        :disabled="
          category.filled || (!state.rolls && !hasResult) || busy || done
        "
        @click="$emit('select', category.id)"
      >
        <span
          v-if="blessingEffect?.category === category.id"
          :key="blessingEffect.key"
          class="blessing-score-effect"
          role="status"
          >×{{ blessingEffect.multiplier }}</span
        >
        <span class="symbol" aria-hidden="true">
          <DiceFace v-if="category.id < 6" :value="category.id + 1" />
          <span v-else-if="category.id === 6" class="sum">Σ</span>
          <template v-else-if="category.id === 7"
            ><DiceFace :value="4" /><span class="mult">×4</span></template
          >
          <template v-else-if="category.id === 8"
            ><DiceFace :value="3" mini /><DiceFace :value="2" mini
          /></template>
          <span v-else-if="category.id === 9" class="sequence">1234</span>
          <span v-else-if="category.id === 10" class="sequence">12345</span>
          <template v-else
            ><DiceFace :value="5" /><span class="mult">×5</span></template
          >
        </span>
        <span v-if="category.value === null" class="dash" /><strong v-else>{{
          formatScore(category.value)
        }}</strong>
      </button>
    </section>
    <footer>
      <div class="bonus" :class="{ earned: total.bonus > 0 }">
        <span>Σ</span><span id="upper">{{ formatScore(total.upper) }} / 63</span
        ><span id="bonus">+35</span>
      </div>
      <div class="progress">
        <i :style="{ width: `${Math.min((total.upper / 63) * 100, 100)}%` }" />
      </div>
    </footer>
  </aside>
</template>
