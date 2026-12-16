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
    expect(restored.state.deadline).toBe(122000);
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
  it("턴 제한 시간이 지나면 자동으로 기록하고 진행한다", () => {
    const match = started();
    expect(match.tick(1999)).toBe(false);
    expect(match.tick(2000)).toBe(true);
    expect(match.state.activeId).toBe("1");
    expect(match.state.players[0]?.scores[0]).toBe(0);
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
