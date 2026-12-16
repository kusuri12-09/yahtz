import { describe, expect, it } from "vitest";
import { Match } from "../../server/match";
import { SpecialRound } from "../../server/specialRound";
import {
  commandSchema,
  roomSettingsSchema,
  snapshotSchema,
} from "../../shared/protocol";
import type { CommandInput } from "../../shared/protocol";
import type { DieValue } from "../../shared/game";
import {
  SPECIAL_RULES,
  canRollFor,
  playerTotal,
} from "../../shared/specialRules";
import type { RuleId } from "../../shared/specialRules";

let sequence = 0;
function send(match: Match, id: string, input: CommandInput, now = 1000): void {
  match.command(
    id,
    commandSchema.parse({ ...input, requestId: String(++sequence) }),
    now,
  );
  if (input.type === "score") match.tick(now + 500);
}
const scope = (m: Match) => ({
  turnId: m.state.turnId,
  rollId: m.state.rollId,
});
function setup(rule: RuleId, count = 2) {
  let face: DieValue = 2;
  const random = () =>
    (SPECIAL_RULES.findIndex((r) => r.id === rule) + 0.1) /
    SPECIAL_RULES.length;
  const match = new Match("123456", () => face, 0, 90_000, random);
  for (let i = 0; i < count; i++) match.join(String(i), String(i), 0);
  send(match, "0", {
    type: "settings",
    settings: roomSettingsSchema.parse({
      turnSeconds: 90,
      maxPlayers: 8,
      specialRules: true,
      specialChance: 1,
    }),
  });
  for (let i = 0; i < count; i++)
    send(match, String(i), { type: "ready", ready: true });
  send(match, "0", { type: "start" });
  expect(match.state.special.rule).toBe(rule);
  return {
    match,
    face: (value: DieValue) => {
      face = value;
    },
  };
}
const roll = (m: Match, id = m.state.activeId) =>
  send(m, id, { type: "roll", ...scope(m) });
const record = (m: Match, category = 6) =>
  send(m, m.state.activeId, { type: "score", category, ...scope(m) });

describe("라운드 스페셜 룰", () => {
  it("올인 승자의 시그마 8점은 상대 요트 50점을 포함한 58점으로 기록한다", () => {
    const { match: m } = setup("allin");
    roll(m);
    m.state.dice = [1, 1, 1, 2, 3];
    record(m, 6);
    roll(m);
    m.state.dice = [2, 2, 2, 2, 2];
    record(m, 11);
    expect(m.state.players[0]!.scores[6]).toBe(58);
    expect(m.state.players[1]!.scores[11]).toBe(0);
    expect(playerTotal(m.state.players[0]!)).toBe(58);
    expect(playerTotal(m.state.players[1]!)).toBe(0);
    expect(snapshotSchema.safeParse(m.snapshot(1000)).success).toBe(true);
  });
  it("올인으로 빼앗긴 라운드의 족보는 0점으로 표시하고 총점은 한 번만 차감한다", () => {
    const { match: m, face } = setup("allin");
    m.state.players[0]!.scores[3] = 1;
    roll(m);
    m.state.dice = [1, 1, 2, 2, 2];
    record(m, 0);
    face(1);
    roll(m);
    record(m, 11);
    expect(m.state.players[0]!.scores[0]).toBe(0);
    expect(m.state.players[0]!.scores[3]).toBe(1);
    expect(playerTotal(m.state.players[0]!)).toBe(1);
    expect(playerTotal(m.state.players[1]!)).toBe(52);
    expect(m.state.special.settlement?.pool).toBe(52);
  });
  it("빌려온 주사위는 내부 번호와 무관하게 선택한 빈 배치대 4·5번에 들어간다", () => {
    const { match: m } = setup("borrow");
    m.state.rolls = 1;
    m.state.rackSlots = [0, 2, 4, null, null];
    m.state.held = [true, false, true, false, true];
    send(m, "0", {
      type: "specialSelect",
      action: "borrow",
      playerId: "1",
      ...scope(m),
    });
    send(m, "1", { type: "specialRoll", ids: [0, 1, 2, 3, 4], ...scope(m) });
    send(m, "0", {
      type: "borrowTake",
      picks: [
        { source: 0, target: 3, slot: 4 },
        { source: 1, target: 1, slot: 3 },
      ],
      ...scope(m),
    });
    expect(m.state.rackSlots).toEqual([0, 2, 4, 1, 3]);
  });
  it("함께 굴리기는 30초를 기다리고 누군가 던지면 다시 30초를 준다", () => {
    const { match: m } = setup("together", 3);
    expect(m.state.special.turn.deadline).toBe(31000);
    const actors = [...new Set(m.state.special.turn.owners)];
    send(m, actors[0]!, { type: "roll", ...scope(m) }, 20000);
    expect(m.state.special.turn.deadline).toBe(50000);
    expect(m.tick(31000)).toBe(false);
    send(m, actors[1]!, { type: "roll", ...scope(m) }, 45000);
    expect(m.state.special.turn.deadline).toBe(75000);
    expect(m.tick(50000)).toBe(false);
    expect(m.tick(75000)).toBe(true);
    expect(m.state.special.turn.step).toBe("normal");
    expect(m.state.special.turn.deadline).toBe(0);
  });

  it("빌려오기는 턴 중 원할 때 선택하며 사용하지 않아도 기록할 수 있다", () => {
    const { match: m } = setup("borrow");
    expect(m.state.special.turn.step).toBe("normal");
    expect(m.state.special.turn.deadline).toBe(0);
    roll(m);
    record(m);
    expect(m.state.activeId).toBe("1");
    roll(m);
    send(m, "1", {
      type: "specialSelect",
      action: "borrow",
      playerId: "0",
      ...scope(m),
    });
    expect(m.state.special.turn.step).toBe("borrow");
    expect(m.state.rolls).toBe(1);
  });
  it("5개 모두 빌려온 결과는 정규 굴리기 없이 기록할 수 있다", () => {
    const { match: m, face } = setup("borrow");
    send(m, "0", {
      type: "specialSelect",
      action: "borrow",
      playerId: "1",
      ...scope(m),
    });
    face(6);
    send(m, "1", { type: "specialRoll", ids: [0, 1, 2, 3, 4], ...scope(m) });
    send(m, "0", {
      type: "borrowTake",
      picks: ([0, 1, 2, 3, 4] as const).map((id) => ({
        source: id,
        target: id,
      })),
      ...scope(m),
    });
    expect(m.state.rolls).toBe(0);
    expect(m.state.special.turn.borrowedAll).toBe(true);
    record(m, 11);
    expect(m.state.players[0]!.scores[11]).toBe(50);
  });
  it("ON/OFF와 확률을 검증하고 라운드 안에서는 룰을 유지한다", () => {
    const m = new Match(
      "123456",
      () => 1,
      0,
      90_000,
      () => 0.9,
    );
    for (const id of ["0", "1"]) m.join(id, id, 0);
    send(m, "0", {
      type: "settings",
      settings: roomSettingsSchema.parse({
        turnSeconds: 60,
        maxPlayers: 2,
        specialRules: true,
        specialChance: 0.3,
      }),
    });
    for (const id of ["0", "1"]) send(m, id, { type: "ready", ready: true });
    send(m, "0", { type: "start" });
    expect(m.state.special.rule).toBeNull();
    roll(m);
    record(m);
    expect(m.state.special.round).toBe(1);
    roll(m);
    record(m);
    expect(m.state.special.round).toBe(2);
    expect(
      roomSettingsSchema.safeParse({
        turnSeconds: 90,
        maxPlayers: 8,
        specialChance: 0.4,
      }).success,
    ).toBe(false);
  });
  it("고정된 주사위는 재굴리기와 고정 해제가 불가능하며 참가자별 숫자를 유지한다", () => {
    const { match: m, face } = setup("fixed");
    const first = m.state.special.targets["0"]!;
    expect(m.state.dice[first.lockedDie]).toBe(first.target);
    face(6);
    roll(m);
    expect(m.state.dice[first.lockedDie]).toBe(first.target);
    expect(() =>
      send(m, "0", {
        type: "hold",
        id: first.lockedDie as 0,
        held: false,
        ...scope(m),
      }),
    ).toThrow();
    expect(() =>
      send(m, "0", {
        type: "move",
        id: first.lockedDie as 0,
        x: 0.2,
        y: 0.3,
        ...scope(m),
      }),
    ).toThrow();
    record(m);
    const second = m.state.special.targets["1"]!;
    expect(second.target).not.toBe(first.target);
    expect(m.state.dice[second.lockedDie]).toBe(second.target);
  });
  it("확률 업의 선택된 주사위는 6면 중 정확히 3면만 대상 숫자다", () => {
    let selectedOutcomes = 0;
    for (const value of [1, 2, 3, 4, 5, 6] as const) {
      const { match: m, face } = setup("weighted");
      const target = m.state.special.targets["0"]!;
      const selected = target.faces.findIndex(
        (faces) => faces.filter((v) => v === target.target).length === 3,
      );
      expect(selected).toBeGreaterThanOrEqual(0);
      expect(
        target.faces.every(
          (faces) => faces.filter((v) => v === target.target).length <= 3,
        ),
      ).toBe(true);
      face(value);
      roll(m);
      if (m.state.dice[selected] === target.target) selectedOutcomes++;
    }
    expect(selectedOutcomes).toBe(3);
  });
  it("자발적인 대신 굴리기는 배치대를 보존하고 호출한 페이즈를 소비한다", () => {
    const { match: m, face } = setup("delegate");
    roll(m);
    send(m, "0", { type: "hold", id: 0, held: true, ...scope(m) });
    send(m, "0", {
      type: "specialSelect",
      action: "delegate",
      playerId: "1",
      ...scope(m),
    });
    expect(canRollFor(m.state, "1")).toBe(true);
    expect(() =>
      send(m, "1", { type: "hold", id: 0, held: false, ...scope(m) }),
    ).toThrow();
    expect(() => roll(m, "0")).toThrow();
    face(6);
    roll(m, "1");
    expect(m.state.dice).toEqual([2, 6, 6, 6, 6]);
    expect(m.state.rolls).toBe(2);
    expect(m.state.special.turn.delegated).toBe(true);
    record(m);
    expect(m.state.activeId).toBe("1");
  });
  it("미사용 시 네 번째 추가 굴리기에서 배치대 주사위도 바꿀 수 있다", () => {
    const { match: m, face } = setup("delegate");
    roll(m);
    send(m, "0", { type: "hold", id: 0, held: true, ...scope(m) });
    roll(m);
    roll(m);
    expect(m.state.special.turn.step).toBe("forcedDelegate");
    face(5);
    expect(() =>
      send(m, "0", { type: "specialRoll", ids: [0], ...scope(m) }),
    ).toThrow();
    send(m, "1", { type: "specialRoll", ids: [0], ...scope(m) });
    expect(m.state.dice[0]).toBe(5);
    expect(m.state.held[0]).toBe(false);
    expect(m.state.rolls).toBe(3);
    expect(() => roll(m)).toThrow();
    record(m);
  });
  it("함께 굴리기는 5개를 빠짐없이 배분하고 완료 후에만 1페이즈가 끝난다", () => {
    const { match: m } = setup("together", 8);
    const owners = m.state.special.turn.owners;
    expect(owners).toHaveLength(5);
    expect(new Set(owners).size).toBe(5);
    expect(owners).toContain("0");
    const outsider = m.state.players.find((p) => !owners.includes(p.id))!;
    expect(() => roll(m, outsider.id)).toThrow();
    for (const id of owners.slice(0, 4)) roll(m, id);
    expect(m.state.rolls).toBe(0);
    expect(() => record(m)).toThrow();
    roll(m, owners[4]!);
    expect(m.state.rolls).toBe(1);
    expect(m.state.special.turn.step).toBe("normal");
    const two = setup("together").match;
    expect(
      two.state.special.turn.owners.filter((id) => id === "0").length +
        two.state.special.turn.owners.filter((id) => id === "1").length,
    ).toBe(5);
  });
  it("모 아니면 도는 요트만 100점이고 다른 족보는 결과와 무관하게 1점이다", () => {
    const { match: m, face } = setup("extreme");
    face(6);
    roll(m);
    record(m, 0);
    expect(m.state.players[0]!.scores[0]).toBe(1);
    roll(m);
    record(m, 11);
    expect(m.state.players[1]!.scores[11]).toBe(100);
    expect(snapshotSchema.safeParse(m.snapshot(1000)).success).toBe(true);
  });
  it("빌려오는 주사위는 별도 결과이며 확정 때만 반영하고 정규 굴리기는 소비하지 않는다", () => {
    const { match: m, face } = setup("borrow");
    const before = [...m.state.dice];
    send(m, "0", {
      type: "specialSelect",
      action: "borrow",
      playerId: "1",
      ...scope(m),
    });
    face(6);
    send(m, "1", { type: "specialRoll", ids: [0, 1, 2, 3, 4], ...scope(m) });
    expect(m.state.dice).toEqual(before);
    expect(m.state.rolls).toBe(0);
    expect(() =>
      send(m, "0", {
        type: "borrowTake",
        picks: [
          { source: 0, target: 0 },
          { source: 1, target: 0 },
        ],
        ...scope(m),
      }),
    ).toThrow();
    send(m, "0", {
      type: "borrowTake",
      picks: [
        { source: 0, target: 2 },
        { source: 1, target: 4 },
      ],
      ...scope(m),
    });
    expect(m.state.dice).toEqual([1, 2, 6, 4, 6]);
    expect(m.state.held).toEqual([false, false, true, false, true]);
    expect(m.state.rolls).toBe(0);
    send(m, "0", { type: "hold", id: 2, held: false, ...scope(m) });
    expect(m.state.rolls).toBe(0);
    face(3);
    roll(m);
    expect(m.state.dice).toEqual([3, 3, 3, 3, 6]);
    expect(m.state.rolls).toBe(1);
  });
  it("축복의 0.5배는 올림하며 2배도 기록된다", () => {
    const { match: m, face } = setup("blessing");
    face(1);
    roll(m);
    record(m, 0);
    expect(m.state.players[0]!.scores[0]).toBe(3);
    m.state.special.targets["1"]!.multiplier = 2;
    roll(m);
    record(m, 0);
    expect(m.state.players[1]!.scores[0]).toBe(10);
  });
  it("업다운 기준 주사위는 라운드 전체가 공유하고 다음 라운드에 갱신한다", () => {
    const { match: m } = setup("updown", 3);
    let draws = 0;
    m.state.special.round = 0;
    new SpecialRound(
      m.state,
      () => ((draws++ % 6) + 1) as DieValue,
      () =>
        (SPECIAL_RULES.findIndex((r) => r.id === "updown") + 0.1) /
        SPECIAL_RULES.length,
      0,
    ).beginTurn(1000);
    const reference = [...m.state.special.targets["0"]!.systemDice];
    expect(reference).toEqual([1, 2, 3, 4, 5]);
    for (let i = 0; i < 3; i++) {
      expect(m.state.special.targets[String(i)]!.systemDice).toEqual(reference);
      const restored = Match.restore(m.persist(), () => 2);
      expect(restored.state.special.targets[String(i)]!.systemDice).toEqual(
        reference,
      );
      roll(m);
      record(m);
    }
    expect(m.state.special.round).toBe(2);
    for (const params of Object.values(m.state.special.targets))
      expect(params.systemDice).toEqual([2, 2, 2, 2, 2]);
  });

  it("업다운은 엄격한 대소 관계에만 추가 점수를 주고 동점은 제외한다", () => {
    const { match: m, face } = setup("updown");
    const bonus = m.state.special.bonus;
    expect(m.state.special.direction).toBe("low");
    face(1);
    roll(m);
    record(m, 0);
    expect(m.state.players[0]!.scores[0]).toBe(5 + bonus);
    face(2);
    roll(m);
    record(m, 1);
    expect(m.state.players[1]!.scores[1]).toBe(10);
  });
  it("올인은 해당 라운드 점수만 이전하고 이전 누적 점수와 족보는 보존한다", () => {
    const { match: m, face } = setup("allin");
    m.state.players[0]!.scores[0] = 10;
    m.state.players[1]!.scores[0] = 20;
    face(1);
    roll(m);
    record(m);
    expect(m.state.special.round).toBe(1);
    face(2);
    roll(m);
    record(m);
    expect(m.state.special.round).toBe(2);
    expect(playerTotal(m.state.players[0]!)).toBe(25);
    expect(playerTotal(m.state.players[1]!)).toBe(20);
    expect(m.state.players[1]!.scores[0]).toBe(20);
    expect(m.state.special.settlement?.winners).toEqual(["0"]);
  });
  it("올인의 동점 분배에서 소수 점수와 총점을 보존한다", () => {
    const { match: m, face } = setup("allin", 3);
    m.state.players.forEach((p, i) => {
      p.scores[6] = (i + 1) * 10;
    });
    face(1);
    for (let i = 0; i < 3; i++) {
      roll(m);
      m.state.dice = i === 0 ? [1, 2, 3, 4, 5] : [2, 2, 3, 4, 4];
      record(m, 0);
    }
    m.state.players.forEach((p, i) =>
      expect(playerTotal(p)).toBeCloseTo((i + 1) * 10 + 1 / 3),
    );
    expect(m.state.special.settlement?.pool).toBe(1);
    expect(
      m.state.players.reduce((sum, p) => sum + playerTotal(p), 0),
    ).toBeCloseTo(61);
  });

  it("이벤트는 복구 후에도 유지되며 담당자가 응답하지 않으면 자동 진행한다", () => {
    const { match: m } = setup("together");
    const restored = Match.restore(m.persist(), () => 4);
    expect(snapshotSchema.safeParse(restored.snapshot(1000)).success).toBe(
      true,
    );
    expect(restored.nextDeadline(1000)).toBe(31000);
    expect(restored.tick(31000)).toBe(true);
    expect(restored.state.rolls).toBe(1);
    expect(restored.state.dice).toEqual([4, 4, 4, 4, 4]);
    const borrow = setup("borrow").match;
    expect(borrow.state.special.turn.step).toBe("normal");
    send(borrow, "0", {
      type: "specialSelect",
      action: "borrow",
      playerId: "1",
      ...scope(borrow),
    });
    borrow.tick(31000);
    expect(borrow.state.special.turn.step).toBe("borrowPick");
    borrow.tick(61000);
    expect(borrow.state.special.turn.step).toBe("normal");
    expect(borrow.state.dice).toEqual([1, 2, 3, 4, 5]);
  });
});

it("시간 초과 자동 기록에도 특수 규칙의 점수가 적용된다", () => {
  const { match: m } = setup("extreme");
  m.state.rolls = 3;
  m.state.dice = [6, 6, 6, 6, 6];
  expect(m.tick(m.state.deadline)).toBe(true);
  expect(m.state.players[0]!.scores[11]).toBe(100);
});

it("만료 후 대리 굴림이 자동 실행되면 정규 자동 굴림을 중복하지 않는다", () => {
  const { match: m } = setup("delegate");
  m.tick(91000);
  expect(m.state.special.turn.step).toBe("forcedDelegate");
  m.tick(121000);
  expect(m.state.rollId).toBe(1);
  expect(m.state.activeId).toBe("0");
  expect(m.tick(121001)).toBe(false);
  m.tick(123000);
  expect(m.state.rollId).toBe(1);
  expect(m.state.activeId).toBe("1");
  expect(m.state.players[0]!.scores[11]).toBe(50);
});
