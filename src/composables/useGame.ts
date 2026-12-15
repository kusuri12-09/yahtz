import { computed, onScopeDispose, ref, shallowRef, watch } from "vue";
import {
  canRoll,
  holdDie,
  holdAllDice,
  isComplete,
  newGame,
  recordScore,
  restoreGame,
  rollValues,
  sortRack,
  totals,
} from "../../shared/game";
import type { DieId } from "../../shared/game";

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
  } catch {
    return null;
  }
}
function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Storage may be disabled; the game still works. */
  }
}

export function useGame() {
  const state = shallowRef(restoreGame(read("yacht-game")));
  const busy = ref(false);
  const lastCategory = ref(-1);
  const savedBest = read("yacht-best");
  const best = ref(
    typeof savedBest === "number" &&
      Number.isFinite(savedBest) &&
      savedBest >= 0
      ? savedBest
      : 0,
  );
  // The old yacht-dark key was written on every visit, even without a choice.
  const savedTheme = read("yacht-theme");
  const themeOverride = ref<boolean | null>(
    typeof savedTheme === "boolean" ? savedTheme : null,
  );
  const colorScheme = matchMedia("(prefers-color-scheme: dark)");
  const systemDark = ref(colorScheme.matches);
  const updateSystemTheme = (event: MediaQueryListEvent) => {
    systemDark.value = event.matches;
  };
  colorScheme.addEventListener("change", updateSystemTheme);
  const dark = computed({
    get: () => themeOverride.value ?? systemDark.value,
    set: (value: boolean) => {
      themeOverride.value = value;
      save("yacht-theme", value);
    },
  });
  const total = computed(() => totals(state.value.scores));
  const done = computed(() => isComplete(state.value));
  const rollEnabled = computed(() => !busy.value && canRoll(state.value));
  const turn = computed(() =>
    Math.min(
      12,
      state.value.scores.filter((value) => value !== null).length + 1,
    ),
  );

  watch(state, (value) => save("yacht-game", value), {
    flush: "sync",
    immediate: true,
  });
  watch(
    total,
    (value) => {
      best.value = Math.max(best.value, value.total);
      save("yacht-best", best.value);
    },
    { immediate: true },
  );
  const previousTheme = document.documentElement.dataset.theme;
  watch(
    dark,
    (value) => {
      document.documentElement.dataset.theme = value ? "dark" : "light";
    },
    { immediate: true },
  );
  onScopeDispose(() => {
    colorScheme.removeEventListener("change", updateSystemTheme);
    if (previousTheme === undefined)
      delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = previousTheme;
  });

  function hold(id: DieId, held: boolean, slot?: number): void {
    if (!busy.value) state.value = holdDie(state.value, id, held, slot);
  }
  function sort(): void {
    if (!busy.value) state.value = sortRack(state.value);
  }
  function holdAll(): void {
    if (!busy.value) state.value = holdAllDice(state.value);
  }
  function select(category: number): void {
    if (busy.value) return;
    const next = recordScore(state.value, category);
    if (next !== state.value) {
      state.value = next;
      lastCategory.value = category;
    }
  }
  function beginRoll(): boolean {
    if (!rollEnabled.value) return false;
    busy.value = true;
    state.value = { ...state.value, dice: rollValues(state.value) };
    return true;
  }
  function finishRoll(): void {
    if (!busy.value) return;
    state.value = { ...state.value, rolls: state.value.rolls + 1 };
    busy.value = false;
  }
  function reset(): void {
    busy.value = false;
    lastCategory.value = -1;
    state.value = newGame();
  }
  return {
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
    holdAll,
    select,
    beginRoll,
    finishRoll,
    reset,
  };
}
