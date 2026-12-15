import { describe, expect, it } from "vitest";
import { achievedCategories, holdAllDice, newGame } from "../../shared/game";
import type { DieValue } from "../../shared/game";

describe("족보 달성 안내", () => {
  it.each<[DieValue[], number[]]>([
    [[2, 2, 2, 2, 5], [7]],
    [[2, 2, 3, 3, 3], [8]],
    [[1, 2, 3, 4, 6], [9]],
    [
      [1, 2, 3, 4, 5],
      [9, 10],
    ],
    [
      [6, 6, 6, 6, 6],
      [7, 11],
    ],
  ])("%j의 달성 족보를 판정한다", (dice, expected) => {
    expect(achievedCategories({ ...newGame(), dice, rolls: 1 })).toEqual(
      expected,
    );
  });
  it("굴리기 전과 이미 기록한 족보는 표시하지 않는다", () => {
    expect(achievedCategories(newGame())).toEqual([]);
    const game = { ...newGame(), rolls: 1 };
    game.scores[9] = 15;
    expect(achievedCategories(game)).toEqual([10]);
  });
});

it("기존 고정을 포함해 모든 주사위를 숫자순으로 올리고 원본은 유지한다", () => {
  const game = {
    ...newGame(),
    dice: [6, 2, 2, 5, 1] as DieValue[],
    rolls: 2,
    held: [true, false, false, false, false],
    rackSlots: [null, null, 0, null, null] as ReturnType<
      typeof newGame
    >["rackSlots"],
  };
  const result = holdAllDice(game);
  expect(result.held).toEqual([true, true, true, true, true]);
  expect(result.rackSlots).toEqual([4, 1, 2, 3, 0]);
  expect(result.rolls).toBe(2);
  expect(game.rackSlots).toEqual([null, null, 0, null, null]);
  expect(holdAllDice(newGame())).toEqual(newGame());
});
