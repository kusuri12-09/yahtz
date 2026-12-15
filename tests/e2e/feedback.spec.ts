import { expect, test } from "@playwright/test";
import { newGame } from "../../shared/game";
import type { DieValue } from "../../shared/game";

test("달성한 미사용 족보를 강조하고 전체 올리기는 정렬한다", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(
    (game) => localStorage.setItem("yacht-game", JSON.stringify(game)),
    {
      ...newGame(),
      dice: [3, 2, 3, 2, 3] as DieValue[],
      rolls: 1,
    },
  );
  await page.reload();
  await expect(page.locator(".category.achieved")).toHaveCount(1);
  await expect(page.locator(".category.achieved")).toHaveAttribute(
    "aria-label",
    /풀하우스.*달성/,
  );
  await page.locator("#dice .die").nth(0).click();
  await page.locator("#hold-all").click();
  await expect(page.locator(".rack-slot.occupied")).toHaveCount(5);
  expect(
    await page
      .locator(".rack-slot .face")
      .evaluateAll((faces) =>
        faces.map((face) => face.querySelectorAll(".pip").length),
      ),
  ).toEqual([2, 2, 3, 3, 3]);
  await expect(page.locator("#roll")).toBeDisabled();
  await page.locator(".rack-slot").first().click();
  await expect(page.locator("#roll")).toBeEnabled();
  await page.locator(".category").nth(8).click();
  await expect(page.locator(".category.achieved")).toHaveCount(0);
});

test("요트 연출은 정지 후 한 번 재생하며 다시 조작할 수 있다", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0.9;
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.locator("#roll").click();
  await expect(page.locator(".category.achieved")).toHaveCount(0);
  await expect(page.locator(".yacht-celebration")).toBeVisible();
  await expect(page.locator(".category.yacht-achieved")).toHaveCount(1);
  await page.locator("#hold-all").click();
  await expect(page.locator(".yacht-celebration")).toHaveCount(0, {
    timeout: 4000,
  });
  await page.locator(".rack-slot").first().click();
  await expect(page.locator(".yacht-celebration")).toHaveCount(0);
  await page.locator(".category").nth(11).click();
  await expect(page.locator(".category").nth(11)).toHaveClass(/filled/);
});

test("마지막 점수 기록 후 최종 점수와 재시작을 제공한다", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(
    (game) => localStorage.setItem("yacht-game", JSON.stringify(game)),
    {
      ...newGame(),
      rolls: 1,
      dice: [6, 6, 6, 6, 6] as DieValue[],
      scores: [...Array<number>(11).fill(0), null],
    },
  );
  await page.reload();
  await page.locator(".category").nth(11).click();
  await expect(page.locator("#final-score")).toHaveText("50");
  await page.reload();
  await expect(page.locator("#final-score")).toHaveText("50");
  await page.locator("#retry").click();
  await expect(page.locator(".local-result")).toHaveCount(0);
  await expect(page.locator(".category.filled")).toHaveCount(0);
  await expect(page.locator("#roll")).toBeEnabled();
});
