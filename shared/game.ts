export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;
export type DieId = 0 | 1 | 2 | 3 | 4;
export type Slot = DieId | null;
export interface GameState {
  dice: DieValue[];
  held: boolean[];
  rackSlots: Slot[];
  rolls: number;
  scores: (number | null)[];
}
export const DIE_IDS: readonly DieId[] = [0, 1, 2, 3, 4];
export const CATEGORY_NAMES = [
  "에이스",
  "듀얼",
  "트리플",
  "쿼드",
  "펜타",
  "헥사",
  "초이스",
  "포카드",
  "풀하우스",
  "스몰 스트레이트",
  "라지 스트레이트",
  "요트",
] as const;

export function score(dice: readonly DieValue[], category: number): number {
  const count = (value: number) => dice.filter((die) => die === value).length;
  const groups = [1, 2, 3, 4, 5, 6].map(count);
  const sum = dice.reduce<number>((a, b) => a + b, 0);
  const unique = new Set<number>(dice);
  if (category >= 0 && category < 6)
    return count(category + 1) * (category + 1);
  switch (category) {
    case 6:
      return sum;
    case 7:
      return Math.max(...groups) >= 4 ? sum : 0;
    case 8:
      return groups.includes(3) && groups.includes(2) ? sum : 0;
    case 9:
      return [
        [1, 2, 3, 4],
        [2, 3, 4, 5],
        [3, 4, 5, 6],
      ].some((run) => run.every((value) => unique.has(value)))
        ? 15
        : 0;
    case 10:
      return unique.size === 5 && (!unique.has(1) || !unique.has(6)) ? 30 : 0;
    case 11:
      return groups.includes(5) ? 50 : 0;
    default:
      throw new RangeError("Invalid category");
  }
}

export function totals(scores: readonly (number | null)[]): {
  upper: number;
  bonus: number;
  total: number;
} {
  const upper = scores
    .slice(0, 6)
    .reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const bonus = upper >= 63 ? 35 : 0;
  return {
    upper,
    bonus,
    total: scores.reduce<number>((sum, value) => sum + (value ?? 0), 0) + bonus,
  };
}

export function newGame(): GameState {
  return {
    dice: [1, 2, 3, 4, 5],
    held: Array<boolean>(5).fill(false),
    rackSlots: Array<Slot>(5).fill(null),
    rolls: 0,
    scores: Array<number | null>(12).fill(null),
  };
}
export function isComplete(state: GameState): boolean {
  return state.scores.every((value) => value !== null);
}
export function canRoll(state: GameState): boolean {
  return state.rolls < 3 && !isComplete(state) && !state.held.every(Boolean);
}

export function achievedCategories(state: GameState): number[] {
  if (!state.rolls || isComplete(state)) return [];
  return [7, 8, 9, 10, 11].filter(
    (category) =>
      state.scores[category] === null && score(state.dice, category) > 0,
  );
}

export function holdAllDice(state: GameState): GameState {
  if (!state.rolls || isComplete(state)) return state;
  return sortRack({
    ...state,
    held: DIE_IDS.map(() => true),
    rackSlots: [...DIE_IDS],
  });
}

export function holdDie(
  state: GameState,
  id: DieId,
  held: boolean,
  slot?: number,
): GameState {
  if (!state.rolls || isComplete(state)) return state;
  const rackSlots = state.rackSlots.map((value) =>
    value === id ? null : value,
  );
  if (held) {
    const target = slot ?? rackSlots.indexOf(null);
    if (
      !Number.isInteger(target) ||
      target < 0 ||
      target >= 5 ||
      rackSlots[target] !== null
    )
      return state;
    rackSlots[target] = id;
  }
  return {
    ...state,
    rackSlots,
    held: state.held.map((value, index) => (index === id ? held : value)),
  };
}
export function sortRack(state: GameState): GameState {
  const sorted = state.rackSlots
    .filter((id): id is DieId => id !== null)
    .sort((a, b) => (state.dice[a] ?? 0) - (state.dice[b] ?? 0));
  return {
    ...state,
    rackSlots: Array.from({ length: 5 }, (_, index) => sorted[index] ?? null),
  };
}
export function recordScore(state: GameState, category: number): GameState {
  if (
    !state.rolls ||
    !Number.isInteger(category) ||
    category < 0 ||
    category >= 12 ||
    state.scores[category] !== null
  )
    return state;
  return {
    ...state,
    scores: state.scores.map((value, index) =>
      index === category ? score(state.dice, category) : value,
    ),
    rolls: 0,
    held: Array<boolean>(5).fill(false),
    rackSlots: Array<Slot>(5).fill(null),
  };
}
export function rollValues(
  state: GameState,
  random: () => number = Math.random,
): DieValue[] {
  return state.dice.map((value, id) =>
    state.held[id] ? value : ((Math.floor(random() * 6) + 1) as DieValue),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
export function isDieValue(value: unknown): value is DieValue {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 6
  );
}
function isDieId(value: unknown): value is DieId {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < 5
  );
}

// Accept previous localStorage saves, including holdOrder-only saves.
export function restoreGame(raw: unknown): GameState {
  if (!isRecord(raw)) return newGame();
  const { dice, held, rolls, scores } = raw;
  if (
    !Array.isArray(dice) ||
    dice.length !== 5 ||
    !dice.every(isDieValue) ||
    !Array.isArray(held) ||
    held.length !== 5 ||
    !held.every((value): value is boolean => typeof value === "boolean") ||
    typeof rolls !== "number" ||
    !Number.isInteger(rolls) ||
    rolls < 0 ||
    rolls > 3 ||
    !Array.isArray(scores) ||
    scores.length !== 12 ||
    !scores.every(
      (value) =>
        value === null ||
        (typeof value === "number" &&
          Number.isInteger(value) &&
          value >= 0 &&
          value <= 50),
    )
  )
    return newGame();
  const previous: unknown[] = Array.isArray(raw.rackSlots)
    ? raw.rackSlots
    : Array.isArray(raw.holdOrder)
      ? raw.holdOrder
      : [];
  const used = new Set<DieId>();
  const rackSlots = Array.from({ length: 5 }, (_, index): Slot => {
    const id = previous[index];
    if (!isDieId(id) || !held[id] || used.has(id)) return null;
    used.add(id);
    return id;
  });
  DIE_IDS.forEach((id) => {
    if (held[id] && !used.has(id)) rackSlots[rackSlots.indexOf(null)] = id;
  });
  return {
    dice: [...dice],
    held: [...held],
    rolls,
    scores: [...scores],
    rackSlots,
  };
}
