import { describe, expect, it } from "vitest";
import { Match } from "../../server/match";
import {
  commandSchema,
  MAX_PLAYERS,
  snapshotSchema,
} from "../../shared/protocol";
import type { CommandInput } from "../../shared/protocol";
let request = 0;
function command(
  match: Match,
  id: string,
  input: CommandInput,
  now = 1000,
): void {
  match.command(id, { ...input, requestId: String(++request) }, now);
  if (input.type === "score") match.tick(now + 500);
}
function started(players = 2): Match {
  const match = new Match("123456", () => 6, 100, 1000);
  for (let i = 0; i < players; i++) {
    match.join(String(i), `참가자${i}`, 0.5);
    command(match, String(i), { type: "ready", ready: true });
  }
  command(match, "0", { type: "start" });
  return match;
}
const turn = (match: Match) => ({
  turnId: match.state.turnId,
  rollId: match.state.rollId,
});
describe("온라인 방", () => {
  it("방장만 설정할 수 있고 인원 제한과 다음 턴 시간이 적용된다", () => {
    const match = new Match("123456", () => 2);
    for (const id of ["0", "1", "2"]) match.join(id, id, 0);
    const settings = {
      turnSeconds: 60 as const,
      maxPlayers: 3,
      specialRules: false,
      specialChance: 1 as const,
    };
    expect(() => command(match, "1", { type: "settings", settings })).toThrow();
    expect(() =>
      command(match, "0", {
        type: "settings",
        settings: { ...settings, maxPlayers: 2 },
      }),
    ).toThrow();
    command(match, "1", { type: "ready", ready: true });
    command(match, "0", { type: "settings", settings });
    expect(match.state.players.every((player) => !player.ready)).toBe(true);
    expect(() => match.join("3", "", 0)).toThrow();
    for (const id of ["0", "1", "2"])
      command(match, id, { type: "ready", ready: true });
    command(match, "0", { type: "start" }, 2000);
    expect(match.state.deadline).toBe(62000);
    expect(() => command(match, "0", { type: "settings", settings })).toThrow();
    expect(() =>
      command(match, "0", { type: "kick", playerId: "1" }),
    ).toThrow();
    const restored = Match.restore(match.persist(), () => 2);
    restored.tick(62000);
    expect(restored.state.deadline).toBe(62000);
    expect(restored.state.roll?.endsAt).toBe(63850);
    restored.tick(65850);
    expect(restored.state.deadline).toBe(125850);
  });
  it("추방 권한을 검사하고 추방된 참가자의 코드 재입장을 허용한다", () => {
    const match = new Match("123456", () => 2);
    match.join("0", "방장", 0);
    match.join("1", "손님", 0);
    expect(() =>
      command(match, "1", { type: "kick", playerId: "0" }),
    ).toThrow();
    expect(() =>
      command(match, "0", { type: "kick", playerId: "0" }),
    ).toThrow();
    command(match, "0", { type: "kick", playerId: "1" });
    expect(match.state.players.map((player) => player.id)).toEqual(["0"]);
    expect(() => match.connected("1", true, 2000)).toThrow();
    match.join("new-session", "손님", 0);
    expect(match.state.players).toHaveLength(2);
  });
  it("허용되지 않은 방 설정을 거부한다", () => {
    for (const settings of [
      { turnSeconds: 30, maxPlayers: 8 },
      { turnSeconds: 60, maxPlayers: 9 },
      { turnSeconds: 90, maxPlayers: 2.5 },
    ])
      expect(
        commandSchema.safeParse({ type: "settings", requestId: "x", settings })
          .success,
      ).toBe(false);
  });
  it("최대 여덟 명과 무작위 닉네임을 지원하고 아홉 번째 입장을 거부한다", () => {
    const match = new Match("123456", () => 1);
    for (let i = 0; i < MAX_PLAYERS; i++) match.join(String(i), "", 0.2);
    expect(match.state.players[0]?.nickname).not.toBe("");
    expect(match.state.players.map((player) => player.seat)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(snapshotSchema.safeParse(match.snapshot(1000)).success).toBe(true);
    expect(() => match.join("8", "", 0.1)).toThrow();
  });
  it("전원이 준비해도 호스트의 명시적인 시작 요청 전에는 대기한다", () => {
    const match = new Match("123456", () => 1);
    for (let i = 0; i < MAX_PLAYERS; i++) {
      match.join(String(i), "", 0.2);
      command(match, String(i), { type: "ready", ready: true });
    }
    expect(match.tick(100_000)).toBe(false);
    expect(match.state.phase).toBe("waiting");
    expect(() => command(match, "1", { type: "start" })).toThrow();
    command(match, "0", { type: "start" });
    expect(match.state.phase).toBe("playing");
  });
  it("준비와 방장 권한을 검사한다", () => {
    const match = new Match("123456", () => 1);
    match.join("0", "가", 0);
    match.join("1", "나", 0);
    expect(() => command(match, "0", { type: "start" })).toThrow();
    command(match, "0", { type: "ready", ready: true });
    command(match, "1", { type: "ready", ready: true });
    expect(() => command(match, "1", { type: "start" })).toThrow();
    command(match, "0", { type: "start" });
    expect(match.state.phase).toBe("playing");
  });
  it("다른 플레이어의 조작과 연출 중 입력을 거부한다", () => {
    const match = started();
    expect(() =>
      command(match, "1", { type: "roll", ...turn(match) }),
    ).toThrow();
    command(match, "0", { type: "roll", ...turn(match) });
    expect(match.state.dice).toEqual([6, 6, 6, 6, 6]);
    expect(() =>
      command(
        match,
        "0",
        { type: "score", category: 11, ...turn(match) },
        1050,
      ),
    ).toThrow();
    command(match, "0", { type: "score", category: 11, ...turn(match) }, 1101);
    expect(match.state.players[0]?.scores[11]).toBe(50);
    expect(match.state.activeId).toBe("1");
  });
  it("오래된 턴과 중복 요청으로 두 번 굴릴 수 없다", () => {
    const match = started();
    const before = turn(match);
    const roll = { type: "roll" as const, ...before, requestId: "same" };
    match.command("0", roll, 1000);
    match.command("0", roll, 1200);
    expect(match.state.rolls).toBe(1);
    expect(() =>
      command(match, "0", { type: "roll", ...before }, 1200),
    ).toThrow();
  });
  it("방을 복구해도 상태와 중복 요청 기록을 유지한다", () => {
    const match = started();
    const roll = {
      type: "roll" as const,
      ...turn(match),
      requestId: "persisted",
    };
    match.command("0", roll, 1000);
    const restored = Match.restore(match.persist(), () => 1);
    restored.command("0", roll, 1500);
    expect(restored.state.rolls).toBe(1);
    expect(restored.state.dice).toEqual([6, 6, 6, 6, 6]);
  });
  it("배치대 슬롯과 보드 위치를 서버에 반영한다", () => {
    const match = started();
    command(match, "0", { type: "roll", ...turn(match) });
    command(
      match,
      "0",
      { type: "hold", id: 2, held: true, slot: 3, ...turn(match) },
      1200,
    );
    expect(match.state.rackSlots).toEqual([null, null, null, 2, null]);
    command(
      match,
      "0",
      { type: "move", id: 2, x: 0.4, y: 0.6, ...turn(match) },
      1200,
    );
    expect(match.state.held[2]).toBe(false);
    expect(match.state.positions[2]).toEqual({ x: 0.4, y: 0.6 });
  });
  it("연결 유예 후 기권과 방장 이전을 처리한다", () => {
    const match = started(3);
    match.connected("0", false, 1000);
    expect(match.state.hostId).toBe("1");
    expect(match.state.deadline).toBe(61000);
    match.connected("0", true, 2000);
    expect(match.state.players[0]?.connected).toBe(true);
    match.leave("0", 3000);
    expect(match.state.activeId).toBe("1");
    match.leave("1", 3001);
    expect(match.state.phase).toBe("finished");
    expect(match.state.ranking[0]?.playerId).toBe("2");
  });
  it("0초에서 자동 굴림을 공개하고 애니메이션 종료 후 최고 총점을 기록한다", () => {
    const match = started();
    expect(match.tick(1999)).toBe(false);
    expect(match.tick(2000)).toBe(true);
    expect(match.state.deadline).toBe(2000);
    expect(match.state.activeId).toBe("0");
    expect(match.state.rolls).toBe(1);
    expect(match.state.roll).toMatchObject({
      startsAt: 2000,
      endsAt: 2100,
      dice: [6, 6, 6, 6, 6],
    });
    expect(
      match.state.players[0]!.scores.every((value) => value === null),
    ).toBe(true);
    expect(match.tick(2099)).toBe(false);
    expect(match.tick(2100)).toBe(false);
    expect(match.tick(4099)).toBe(false);
    expect(match.state.activeId).toBe("0");
    expect(
      match.state.players[0]!.scores.every((value) => value === null),
    ).toBe(true);
    expect(match.tick(4100)).toBe(true);
    expect(match.state.activeId).toBe("1");
    expect(match.state.players[0]?.scores[11]).toBe(50);
    expect(match.state.players[0]?.scores[0]).toBeNull();
  });
  it("모든 플레이어가 열두 족보를 채우면 종료하고 재경기를 준비한다", () => {
    const match = new Match("123456", () => 6, 0, 1000000);
    for (const id of ["0", "1", "2", "3"]) {
      match.join(id, `참가자${id}`, 0);
      command(match, id, { type: "ready", ready: true });
    }
    command(match, "0", { type: "start" });
    for (let category = 0; category < 12; category++)
      for (const id of ["0", "1", "2", "3"]) {
        command(match, id, { type: "roll", ...turn(match) });
        command(match, id, { type: "score", category, ...turn(match) });
      }
    expect(match.state.phase).toBe("finished");
    expect(match.state.ranking.map((value) => value.rank)).toEqual([
      1, 1, 1, 1,
    ]);
    command(match, "0", { type: "rematch" });
    expect(match.state.phase).toBe("waiting");
    expect(match.state.players.every((value) => !value.ready)).toBe(true);
  });
  it("잘못된 메시지는 실행 전에 거부한다", () => {
    expect(
      commandSchema.safeParse({
        type: "move",
        requestId: "a",
        turnId: 1,
        rollId: 1,
        id: 7,
        x: 2,
        y: -0.1,
      }).success,
    ).toBe(false);
    expect(
      commandSchema.safeParse({
        type: "score",
        requestId: "a",
        turnId: 1,
        rollId: 1,
        category: 100,
      }).success,
    ).toBe(false);
  });
});

it("진행 중 닉네임 변경은 차례와 점수를 유지한다", () => {
  const match = started();
  const before = {
    turn: match.state.turnId,
    active: match.state.activeId,
    scores: [...match.state.players[1]!.scores],
  };
  command(match, "1", { type: "nickname", nickname: "바뀐고래" });
  expect(match.state.players[1]!.nickname).toBe("바뀐고래");
  expect(match.state.turnId).toBe(before.turn);
  expect(match.state.activeId).toBe(before.active);
  expect(match.state.players[1]!.scores).toEqual(before.scores);
  expect(
    commandSchema.safeParse({ type: "nickname", requestId: "n", nickname: " " })
      .success,
  ).toBe(false);
});

describe("시간 초과 자동 기록", () => {
  it("이미 굴렸어도 고정하지 않은 주사위만 정확히 한 번 추가로 굴린다", () => {
    const match = started();
    match.state.rolls = 1;
    match.state.dice = [2, 3, 1, 1, 1];
    match.state.held = [true, true, false, false, false];
    match.state.rackSlots = [0, 1, null, null, null];
    match.tick(2000);
    expect(match.state.rolls).toBe(2);
    expect(match.state.dice).toEqual([2, 3, 6, 6, 6]);
    expect(match.state.roll?.held).toEqual([true, true, false, false, false]);
    match.tick(2050);
    expect(match.state.rolls).toBe(2);
    match.tick(4100);
    expect(match.state.players[0]!.scores[6]).toBe(23);
    expect(match.state.activeId).toBe("1");
  });
  it.each(["세 번 소진", "모두 고정"])(
    "%s이면 재굴림 없이 현재 결과로 기록한다",
    (kind) => {
      const match = started();
      match.state.rolls = kind === "세 번 소진" ? 3 : 1;
      match.state.dice = [1, 2, 3, 4, 5];
      if (kind === "모두 고정") {
        match.state.held.fill(true);
        match.state.rackSlots = [0, 1, 2, 3, 4];
      }
      match.tick(2000);
      expect(match.state.rollId).toBe(0);
      expect(match.state.players[0]!.scores[10]).toBe(30);
      expect(match.state.activeId).toBe("1");
    },
  );
  it("상단 보너스 35점까지 합산한 총점으로 선택한다", () => {
    const match = started();
    match.state.rolls = 3;
    match.state.dice = [6, 6, 6, 6, 6];
    match.state.players[0]!.scores = [
      10,
      10,
      10,
      10,
      10,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ];
    match.tick(2000);
    expect(match.state.players[0]!.scores[5]).toBe(30);
    expect(match.state.players[0]!.scores[11]).toBeNull();
  });
  it("동점이면 먼저 표시되는 빈 족보를 선택하고 기존 점수를 보존한다", () => {
    const match = started();
    match.state.rolls = 3;
    match.state.dice = [1, 1, 1, 1, 1];
    match.state.players[0]!.scores[11] = 0;
    match.tick(2000);
    expect(match.state.players[0]!.scores[0]).toBe(5);
    expect(match.state.players[0]!.scores[6]).toBeNull();
    expect(match.state.players[0]!.scores[11]).toBe(0);
  });
  it("자동 굴림 중 복구·연결 끊김이 발생해도 중복 굴림이나 시간 연장이 없다", () => {
    const match = started();
    match.tick(2000);
    const restored = Match.restore(match.persist(), () => 1);
    expect(restored.nextDeadline(2050)).toBe(4100);
    restored.connected("0", false, 2050);
    expect(restored.state.deadline).toBe(2000);
    expect(restored.tick(2099)).toBe(false);
    expect(restored.tick(2100)).toBe(false);
    expect(restored.nextDeadline(2100)).toBe(4100);
    restored.tick(4100);
    expect(restored.state.rollId).toBe(1);
    expect(
      restored.state.players.find((player) => player.id === "0")!.scores[11],
    ).toBe(50);
    expect(restored.state.activeId).toBe("1");
  });
  it("만료 직전 수동 굴림은 완료를 기다린 뒤 자동 굴림을 한 번만 수행한다", () => {
    const match = started();
    command(match, "0", { type: "roll", ...turn(match) }, 1990);
    expect(match.tick(2000)).toBe(false);
    expect(match.tick(2090)).toBe(true);
    expect(match.state.rolls).toBe(2);
    expect(match.state.roll?.endsAt).toBe(2190);
    expect(() =>
      command(
        match,
        "0",
        { type: "score", category: 11, ...turn(match) },
        2091,
      ),
    ).toThrow();
    expect(match.tick(2190)).toBe(false);
    match.tick(4190);
    expect(match.state.players[0]!.scores[11]).toBe(50);
  });
});

it("수동 점수는 즉시 공개하고 0.5초간 조작을 막은 뒤 다음 턴으로 이동한다", () => {
  const match = started();
  command(match, "0", { type: "roll", ...turn(match) });
  match.command(
    "0",
    { type: "score", category: 11, ...turn(match), requestId: "manual-delay" },
    1100,
  );
  expect(match.state.players[0]!.scores[11]).toBe(50);
  expect(match.state.activeId).toBe("0");
  expect(match.state.turnAdvanceAt).toBe(1600);
  expect(match.nextDeadline(1100)).toBe(1600);
  expect(() =>
    match.command(
      "0",
      { type: "roll", ...turn(match), requestId: "blocked" },
      1200,
    ),
  ).toThrow(/다음 차례/);
  expect(match.tick(1599)).toBe(false);
  const restored = Match.restore(match.persist(), () => 1);
  expect(restored.tick(1599)).toBe(false);
  expect(restored.tick(1600)).toBe(true);
  expect(restored.state.activeId).toBe("1");
  expect(restored.state.turnAdvanceAt).toBe(0);
});

describe("참가자 순서와 번호", () => {
  it("방장이 나간 뒤 재시작하면 남은 방장은 1번이고 새 참가자는 마지막 번호다", () => {
    const match = started();
    match.leave("0", 1100);
    expect(match.state.phase).toBe("finished");
    expect(match.state.hostId).toBe("1");
    expect(match.state.players[0]!.id).toBe("1");
    expect(match.state.players[0]!.seat).toBe(0);
    command(match, "1", { type: "rematch" }, 1200);
    match.join("new", "새 참가자", 0);
    expect(
      match.state.players.map((player) => [player.id, player.seat]),
    ).toEqual([
      ["1", 0],
      ["new", 1],
    ]);
  });
  it("대기 중 가운데 참가자가 나가면 번호를 압축하고 새 참가자는 뒤에 추가한다", () => {
    const match = new Match("123456", () => 1);
    for (const id of ["a", "b", "c"]) match.join(id, id, 0);
    match.leave("b", 1000);
    match.join("d", "d", 0);
    expect(
      match.state.players.map((player) => [player.id, player.seat]),
    ).toEqual([
      ["a", 0],
      ["c", 1],
      ["d", 2],
    ]);
  });
  it("방장 이전 중에도 진행 중인 원형 턴 순서를 바꾸지 않는다", () => {
    const match = started(4);
    match.connected("0", false, 1100);
    expect(match.state.players.map((player) => player.id)).toEqual([
      "1",
      "2",
      "3",
      "0",
    ]);
    expect(match.state.activeId).toBe("0");
    match.connected("0", true, 1200);
    command(match, "0", { type: "roll", ...turn(match) }, 1300);
    command(match, "0", { type: "score", category: 11, ...turn(match) }, 1400);
    expect(match.state.activeId).toBe("1");
    expect(match.state.hostId).toBe("1");
    const saved = match.persist();
    saved.state.players.forEach((player, index) => (player.seat = 7 - index));
    const restored = Match.restore(saved, () => 1);
    expect(restored.state.players.map((player) => player.seat)).toEqual([
      0, 1, 2, 3,
    ]);
    expect(restored.state.players[0]!.id).toBe(restored.state.hostId);
  });
});
