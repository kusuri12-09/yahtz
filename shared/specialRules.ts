import { z } from "zod";
import { canRoll, score, totals } from "./game";
import type { DieValue } from "./game";
import type { RoomSnapshot } from "./protocol";

// Keep the supplied titles and descriptions verbatim; mechanics live separately.
export const SPECIAL_RULES = [
  {
    id: "fixed",
    title: "주사위 한 칸 고정",
    description:
      "주사위를 던지기 전, 특정 숫자로 주사위 하나가 고정됩니다. 고정된 주사위는 임의로 굴릴 수 없으며, 고정 숫자는 참여자마다 다릅니다.",
  },
  {
    id: "weighted",
    title: "숫자 확률 업",
    description:
      "1~5개의 주사위 중 특정 3칸이 대상 숫자로 교체됩니다. 대상 숫자는 3칸을 초과해서 차지할 수 없습니다. 대상 숫자는 참여자마다 다릅니다.",
  },
  {
    id: "delegate",
    title: "대신 굴리기",
    description:
      "자신의 턴일 때, 참여자 한 명을 선택합니다. 3페이즈 내에 선택한 참여자를 호출해서 대신 주사위를 굴리게 할 수 있습니다. 선택된 참여자는 배치대에 올라간 주사위는 건드릴 수 없습니다. 대신 굴리기를 한 번도 사용하지 않을 경우, 할당된 3 페이즈가 끝난 이후 임의의 참여자가 선출되며, 해당 참여자가 배치대 여부와 관계없이 해당 턴 참여자의 주사위를 선택해서 굴릴 수 있습니다.",
  },
  {
    id: "together",
    title: "함께 굴리기",
    description:
      "첫 페이즈에서 해당 턴의 참여자를 포함한 모든 참여자 중 5명이 랜덤으로 선출됩니다. 선출된 참여자는 주사위를 1개씩 할당받아 던질 수 있습니다. 참여자가 5명 미만일 경우 모두 선출되며, 주사위 수량은 인당 1개 이상으로, 남는 것 없이 할당됩니다.",
  },
  {
    id: "extreme",
    title: "모 아니면 도",
    description:
      "요트의 점수가 100점으로 할당됩니다. 요트가 아닌 다른 점수는 주사위 결과에 관계없이 무조건 1점으로 할당됩니다.",
  },
  {
    id: "borrow",
    title: "주사위 좀 빌릴게",
    description:
      "해당 턴의 참여자가 자신을 제외한 참여자 중 한 명을 선출해 5개의 주사위를 굴리게 합니다. 선택된 참여자가 굴린 주사위 중 원하는 주사위 숫자를 자신의 주사위로 가져울 수 있습니다. 가져올 수 있는 주사위 개수는 제한이 없으며, 선택된 참여자가 굴린 주사위는 별도 이벤트로 취급되며, 해당 턴의 참여자의 주사위 결과에 영향을 주지 않습니다.",
  },
  {
    id: "blessing",
    title: "축복",
    description:
      "이번 턴의 점수가 랜덤으로 2배로 들어가거나 0.5배로 들어갑니다!",
  },
  {
    id: "updown",
    title: "업다운",
    description:
      "시스템이 굴린 주사위의 합보다 참가자의 최종 주사위 합이 더 크면(작으면) 점수가 10~30점 추가됩니다.",
  },
  {
    id: "allin",
    title: "올인!",
    description:
      "주사위 합이 가장 큰(작은) 사람이 해당 라운드에서 참여자들이 획득한 점수를 가져갑니다!",
  },
] as const;
export const ruleIdSchema = z.enum([
  "fixed",
  "weighted",
  "delegate",
  "together",
  "extreme",
  "borrow",
  "blessing",
  "updown",
  "allin",
]);
export type RuleId = z.infer<typeof ruleIdSchema>;
const die = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);
const dieIndex = z.number().int().min(0).max(4);
export const specialStateSchema = z.object({
  calls: z
    .record(
      z.string(),
      z.object({
        targetId: z.string(),
        status: z.enum(["calling", "done", "forced"]),
      }),
    )
    .default({}),
  round: z.number().int().min(0).max(12),
  rule: ruleIdSchema.nullable(),
  completed: z
    .array(
      z.object({
        playerId: z.string(),
        sum: z.number().int().min(5).max(30),
        points: z.number().nonnegative().default(0),
        category: z.number().int().min(0).max(11).optional(),
      }),
    )
    .max(8),
  targets: z.record(
    z.string(),
    z.object({
      target: die,
      lockedDie: dieIndex,
      faces: z.array(z.array(die).length(6)).length(5),
      multiplier: z.union([z.literal(2), z.literal(0.5)]),
      systemDice: z.array(die).length(5),
    }),
  ),
  direction: z.enum(["high", "low"]),
  bonus: z.number().int().min(10).max(30),
  turn: z.object({
    step: z.enum([
      "normal",
      "delegate",
      "forcedDelegate",
      "together",
      "chooseBorrow",
      "borrow",
      "borrowPick",
    ]),
    actorId: z.string(),
    delegated: z.boolean(),
    borrowed: z.boolean(),
    borrowUsed: z.boolean().default(false),
    borrowedAll: z.boolean().default(false),
    owners: z.array(z.string()).max(5),
    thrown: z.array(z.boolean()).length(5),
    deadline: z.number(),
    borrowedDice: z.array(die).max(5),
    borrowEndsAt: z.number(),
  }),
  settlement: z
    .object({
      round: z.number().int(),
      winners: z.array(z.string()).max(8),
      winningSum: z.number().int().min(5).max(30).optional(),
      pool: z.number().nonnegative(),
    })
    .nullable(),
});
export type SpecialState = z.infer<typeof specialStateSchema>;
export const normalSpecialTurn = (): SpecialState["turn"] => ({
  step: "normal",
  actorId: "",
  delegated: false,
  borrowed: false,
  borrowUsed: false,
  borrowedAll: false,
  owners: [],
  thrown: Array<boolean>(5).fill(false),
  deadline: 0,
  borrowedDice: [],
  borrowEndsAt: 0,
});
export const newSpecialState = (): SpecialState => ({
  calls: {},
  round: 0,
  rule: null,
  completed: [],
  targets: {},
  direction: "high",
  bonus: 10,
  turn: normalSpecialTurn(),
  settlement: null,
});
export function playerTotal(player: {
  scores: readonly (number | null)[];
  adjustment?: number;
}): number {
  return Math.max(0, totals(player.scores).total + (player.adjustment ?? 0));
}
export function specialScore(
  dice: readonly DieValue[],
  category: number,
  special: SpecialState,
  playerId: string,
): number {
  const base = score(dice, category);
  if (special.rule === "extreme")
    return category === 11 ? (base > 0 ? 100 : 0) : 1;
  const target = special.targets[playerId];
  if (special.rule === "blessing")
    return Math.ceil(base * (target?.multiplier ?? 1));
  if (special.rule === "updown" && target) {
    const sum = dice.reduce<number>((a, b) => a + b, 0);
    const system = target.systemDice.reduce((a, b) => a + b, 0);
    return (
      base +
      ((special.direction === "high" ? sum > system : sum < system)
        ? special.bonus
        : 0)
    );
  }
  return base;
}
export function canManageDice(room: RoomSnapshot, id: string): boolean {
  return (
    room.phase === "playing" &&
    room.activeId === id &&
    room.special.turn.step === "normal"
  );
}
export function canRollFor(room: RoomSnapshot, id: string): boolean {
  if (room.phase !== "playing") return false;
  const turn = room.special.turn;
  if (turn.step === "together")
    return turn.owners.some((owner, i) => owner === id && !turn.thrown[i]);
  if (turn.step !== "normal" && turn.step !== "delegate") return false;
  if (id !== (turn.step === "delegate" ? turn.actorId : room.activeId))
    return false;
  const player = room.players.find((p) => p.id === room.activeId);
  return !!player && canRoll({ ...room, scores: player.scores });
}
export function canRecord(room: RoomSnapshot, id: string): boolean {
  return (
    canManageDice(room, id) &&
    (room.special.rule !== "delegate" || room.special.turn.delegated)
  );
}
