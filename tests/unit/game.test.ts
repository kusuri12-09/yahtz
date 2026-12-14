import { describe, expect, it } from "vitest";
import {
  canRoll,
  holdDie,
  isComplete,
  newGame,
  recordScore,
  restoreGame,
  rollValues,
  score,
  sortRack,
  totals,
} from "../../shared/game";

describe("점수 규칙", () => {
  it("상단과 초이스 점수를 계산한다", () => {
    expect(score([2, 2, 2, 5, 6], 1)).toBe(6);
    expect(score([2, 2, 2, 5, 6], 6)).toBe(17);
  });
  it("포카드와 풀하우스를 구분한다", () => {
    expect(score([4, 4, 4, 4, 6], 7)).toBe(22);
    expect(score([4, 4, 4, 2, 2], 8)).toBe(16);
    expect(score([4, 4, 4, 4, 4], 8)).toBe(0);
    expect(score([4, 4, 4, 2, 2], 7)).toBe(0);
  });
  it("스트레이트와 요트를 판정한다", () => {
    expect(score([1, 2, 3, 4, 4], 9)).toBe(15);
    expect(score([1, 2, 3, 4, 4], 10)).toBe(0);
    expect(score([1, 2, 3, 4, 5], 10)).toBe(30);
    expect(score([2, 3, 4, 5, 6], 10)).toBe(30);
    expect(score([1, 2, 3, 5, 6], 10)).toBe(0);
    expect(score([6, 6, 6, 6, 6], 11)).toBe(50);
    expect(score([6, 6, 6, 6, 5], 11)).toBe(0);
  });
  it("상단 63점 이상에만 보너스를 적용한다", () => {
    expect(totals(newGame().scores)).toEqual({ upper: 0, bonus: 0, total: 0 });
    expect(
      totals([3, 6, 9, 12, 15, 18, 30, null, null, null, null, 50]),
    ).toEqual({ upper: 63, bonus: 35, total: 178 });
    expect(totals([2, 6, 9, 12, 15, 18]).bonus).toBe(0);
  });
});
describe("게임 상태 전이", () => {
  it("빼낸 슬롯을 비워 두고 클릭하면 왼쪽 빈칸부터 채운다", () => {
    let state = { ...newGame(), rolls: 1 };
    for (const id of [0, 1, 2, 3] as const) state = holdDie(state, id, true);
    state = holdDie(state, 2, false);
    expect(state.rackSlots).toEqual([0, 1, null, 3, null]);
    state = holdDie(state, 4, true);
    expect(state.rackSlots).toEqual([0, 1, 4, 3, null]);
  });
  it("드래그한 슬롯을 사용하고 다른 주사위를 덮어쓰지 않는다", () => {
    const state = holdDie({ ...newGame(), rolls: 1 }, 2, true, 3);
    expect(state.rackSlots).toEqual([null, null, null, 2, null]);
    expect(holdDie(state, 1, true, 3)).toBe(state);
    expect(holdDie(state, 2, true, 4).rackSlots).toEqual([
      null,
      null,
      null,
      null,
      2,
    ]);
  });
  it("명시적인 정렬만 슬롯을 모으고 숫자순으로 정렬한다", () => {
    let state = { ...newGame(), rolls: 1 };
    state = holdDie(state, 4, true, 1);
    state = holdDie(state, 0, true, 4);
    expect(sortRack(state).rackSlots).toEqual([0, 4, null, null, null]);
    expect(state.rackSlots).toEqual([null, 4, null, null, 0]);
  });
  it("고정한 주사위는 굴리지 않는다", () => {
    const state = holdDie({ ...newGame(), rolls: 1 }, 0, true);
    expect(rollValues(state, () => 0.99)).toEqual([1, 6, 6, 6, 6]);
    expect(canRoll({ ...state, rolls: 3 })).toBe(false);
    expect(canRoll({ ...state, held: [true, true, true, true, true] })).toBe(
      false,
    );
  });
  it("족보를 재사용할 수 없고 다음 턴에 고정을 해제한다", () => {
    const state = holdDie({ ...newGame(), rolls: 1 }, 1, true);
    const next = recordScore(state, 6);
    expect(next.scores[6]).toBe(15);
    expect(next.rolls).toBe(0);
    expect(next.rackSlots).toEqual([null, null, null, null, null]);
    expect(recordScore({ ...next, rolls: 1 }, 6).scores[6]).toBe(15);
    expect(
      isComplete({ ...newGame(), scores: Array<number>(12).fill(0) }),
    ).toBe(true);
    expect(recordScore(newGame(), 0).scores[0]).toBe(null);
  });
});
describe("저장 데이터 호환", () => {
  it("이전 holdOrder 저장 형식을 복원한다", () => {
    const legacy = {
      ...newGame(),
      rolls: 2,
      held: [false, true, false, true, false],
      holdOrder: [3, 1],
      rackSlots: undefined,
    };
    expect(restoreGame(legacy).rackSlots).toEqual([3, 1, null, null, null]);
  });
  it("빈 슬롯은 유지하고 중복 슬롯은 정규화한다", () => {
    const state = {
      ...newGame(),
      rolls: 1,
      held: [true, true, false, false, false],
      rackSlots: [0, null, 0, null, 1],
    };
    expect(restoreGame(state).rackSlots).toEqual([0, null, null, null, 1]);
  });
  it("손상된 데이터는 새 게임으로 복구한다", () => {
    expect(restoreGame({ dice: ["6"], scores: [] })).toEqual(newGame());
    expect(restoreGame({ ...newGame(), rolls: 9 })).toEqual(newGame());
  });
});
