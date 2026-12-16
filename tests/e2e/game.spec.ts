import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

async function roll(page: Page): Promise<void> {
  await page.locator("#roll").click();
  await expect(page.locator("#dice .die").first()).toBeEnabled();
  await expect(page.locator("#dice .die").first()).toHaveClass(/settled/);
}
async function drag(
  page: Page,
  source: Locator,
  target: Locator,
): Promise<void> {
  const from = await source.boundingBox(),
    to = await target.boundingBox();
  if (!from || !to) throw new Error("Missing drag bounds");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 12,
  });
  await page.mouse.up();
}
test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("초기 화면과 설정 버튼이 갱신 후에도 유지된다", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await expect(page).toHaveTitle("yahtzee");
  await expect(page.locator("#rack-slots .rack-slot")).toHaveCount(5);
  await expect(page.locator("#sheet .category")).toHaveCount(12);
  await roll(page);
  await page.locator("#dice .die").nth(0).click();
  await page.locator("#dice .die").nth(1).click();
  await page.locator("#sort-rack").click();
  await expect(page.locator("#rack #sort-rack")).toHaveCount(1);
  await page.locator("#settings").click();
  await expect(page.locator("#settings-modal")).toBeVisible();
  await page.locator("#restart").click();
  await expect(page.locator("#rolls .available")).toHaveCount(3);
  expect(errors).toEqual([]);
});
test("드래그한 슬롯과 빈칸을 유지하고 정렬할 때만 모은다", async ({ page }) => {
  await roll(page);
  const dice = page.locator("#dice .die"),
    slots = page.locator("#rack-slots .rack-slot");
  await dice.nth(0).click();
  await dice.nth(1).click();
  await drag(page, dice.nth(2), slots.nth(3));
  await expect(slots.nth(2)).not.toHaveClass(/occupied/);
  await expect(slots.nth(3)).toHaveAttribute("data-die", "2");
  await slots.nth(0).click();
  await expect(slots.nth(1)).toHaveAttribute("data-die", "1");
  await expect(slots.nth(3)).toHaveAttribute("data-die", "2");
  await page.locator("#sort-rack").click();
  await expect(slots.nth(0)).toHaveClass(/occupied/);
  await expect(slots.nth(1)).toHaveClass(/occupied/);
  await expect(slots.nth(2)).not.toHaveClass(/occupied/);
  const values = await slots
    .locator(".face")
    .evaluateAll((faces) =>
      faces.map((face) => face.querySelectorAll(".pip").length),
    );
  expect(values).toEqual([...values].sort((a, b) => a - b));
});
test("보드 드래그는 잔상이 없고 내려놓은 위치에 머문다", async ({ page }) => {
  await roll(page);
  const source = page.locator("#dice .die").nth(4),
    from = await source.boundingBox(),
    board = await page.locator("#dice").boundingBox();
  if (!from || !board) throw new Error("Missing bounds");
  const x = board.x + board.width * 0.5,
    y = board.y + board.height * 0.7;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await expect(source).toHaveCSS("opacity", "0");
  await expect(page.locator(".drag-die")).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator(".drag-die")).toHaveCount(0);
  const dropped = await source.boundingBox();
  expect(dropped).not.toBeNull();
  expect(Math.abs((dropped?.x ?? 0) + from.width / 2 - x)).toBeLessThan(2);
  expect(Math.abs((dropped?.y ?? 0) + from.height / 2 - y)).toBeLessThan(2);
});
test("진행과 테마를 새로고침 후 복원한다", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await roll(page);
  await page.locator("#dice .die").nth(3).click();
  await page.locator("#theme").click();
  const label = await page
    .locator('#rack-slots [data-die="3"]')
    .getAttribute("aria-label");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator('#rack-slots [data-die="3"]')).toHaveAttribute(
    "aria-label",
    label ?? "",
  );
  await expect(page.locator("#rack-slots .occupied")).toHaveCount(1);
});

test("브라우저 테마를 실시간으로 따르고 직접 선택한 테마는 유지한다", async ({
  page,
}) => {
  await page.evaluate(() => localStorage.setItem("yacht-dark", "false"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.locator("#theme").click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
test("12개 족보를 기록하면 종료되고 새 게임을 시작할 수 있다", async ({
  page,
}) => {
  for (let category = 0; category < 12; category++) {
    await roll(page);
    await page.locator("#sheet .category").nth(category).click();
  }
  await expect(page.locator("main")).toHaveClass("complete");
  await expect(page.locator("#roll")).toBeDisabled();
  await page.locator("#settings").click();
  await page.locator("#restart").click();
  await expect(page.locator("main")).not.toHaveClass("complete");
  await expect(page.locator("#sheet .filled")).toHaveCount(0);
});
test("화면 너비에 관계없이 배치대 내부에 버튼과 슬롯이 들어간다", async ({
  page,
}) => {
  for (const [width = 390, height = 667] of [
    [390, 667],
    [320, 568],
    [844, 390],
    [786, 732],
    [1280, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator("#rack-slots .rack-slot")).toHaveCount(5);
    const fits = await page.locator("#rack").evaluate((rack) => {
      const box = rack.getBoundingClientRect();
      return [...rack.querySelectorAll("button")].every((button) => {
        const r = button.getBoundingClientRect();
        return (
          r.left >= box.left &&
          r.right <= box.right + 1 &&
          r.top >= box.top &&
          r.bottom <= box.bottom + 1
        );
      });
    });
    expect(fits).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      await page
        .locator("main")
        .evaluate((main) => main.scrollHeight <= main.clientHeight),
    ).toBe(true);
    expect(
      await page
        .locator(".category, footer, #roll, #rack")
        .evaluateAll((elements) =>
          elements.every((element) => {
            const r = element.getBoundingClientRect();
            return (
              r.top >= 0 &&
              r.bottom <= innerHeight &&
              r.left >= 0 &&
              r.right <= innerWidth
            );
          }),
        ),
    ).toBe(true);
  }
});

test("세 번 굴리면 제한되고 고정한 눈은 유지된다", async ({ page }) => {
  await roll(page);
  await page.locator("#dice .die").nth(3).click();
  const label = await page
    .locator('#rack-slots [data-die="3"]')
    .getAttribute("aria-label");
  await roll(page);
  await roll(page);
  await expect(page.locator("#roll")).toBeDisabled();
  await expect(page.locator('#rack-slots [data-die="3"]')).toHaveAttribute(
    "aria-label",
    label ?? "",
  );
  await expect(page.locator("#rolls .available")).toHaveCount(0);
});

test("회전 직전 결과와 정지한 눈이 같고 주사위가 겹치지 않는다", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.locator("#roll").click();
  const valuesBefore = await page
    .locator("#dice .die")
    .evaluateAll((dice) =>
      dice.map(
        (die) =>
          die.querySelector(".cube-side")?.querySelectorAll(".pip").length,
      ),
    );
  await expect(page.locator("#dice .die").first()).toHaveClass(/settled/);
  const valuesAfter = await page
    .locator("#dice .die")
    .evaluateAll((dice) =>
      dice.map(
        (die) =>
          die.querySelector(".cube-side")?.querySelectorAll(".pip").length,
      ),
    );
  expect(valuesAfter).toEqual(valuesBefore);
  const boxes = await page.locator("#dice .die").evaluateAll((dice) =>
    dice.map((die) => {
      const r = die.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    }),
  );
  boxes.forEach((a, i) =>
    boxes
      .slice(i + 1)
      .forEach((b) =>
        expect(
          a.right <= b.left ||
            b.right <= a.left ||
            a.bottom <= b.top ||
            b.bottom <= a.top,
        ).toBe(true),
      ),
  );
});

test("멈추기 직전에는 결과 면을 유지하고 다른 면으로 다시 돌지 않는다", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const result = await page.evaluate(async () => {
    const start = performance.now();
    document.querySelector<HTMLButtonElement>("#roll")?.click();
    return new Promise<{
      samples: number;
      aligned: boolean;
      stableFaces: boolean;
    }>((resolve) => {
      let samples = 0,
        aligned = true,
        stableFaces = true,
        previous = "";
      function sample() {
        const dice = [...document.querySelectorAll<HTMLElement>("#dice .die")];
        if (performance.now() - start > 1200) {
          const values = dice
            .map(
              (die) =>
                die.querySelector(".cube-side")?.querySelectorAll(".pip")
                  .length,
            )
            .join(",");
          if (previous && previous !== values) stableFaces = false;
          previous = values;
          samples++;
          dice.forEach((die) => {
            const cube = die.querySelector<HTMLElement>(".cube");
            if (!cube) {
              aligned = false;
              return;
            }
            const m = new DOMMatrix(getComputedStyle(cube).transform);
            if (
              Math.abs(m.m11 - 1) > 0.001 ||
              Math.abs(m.m22 - 1) > 0.001 ||
              Math.abs(m.m33 - 1) > 0.001 ||
              Math.abs(m.m12) > 0.001 ||
              Math.abs(m.m13) > 0.001 ||
              Math.abs(m.m23) > 0.001
            )
              aligned = false;
          });
        }
        if (performance.now() - start > 2200) {
          resolve({ samples, aligned, stableFaces });
          return;
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
  });
  expect(result.samples).toBeGreaterThan(3);
  expect(result.aligned).toBe(true);
  expect(result.stableFaces).toBe(true);
});

test("굴리는 중 새 게임을 해도 이전 애니메이션이 상태를 덮지 않는다", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.locator("#roll").click();
  await page.locator("#settings").click();
  await page.locator("#restart").click();
  await expect(page.locator("#dice .die").first()).toBeDisabled();
  await expect(page.locator("#rolls .available")).toHaveCount(3);
  // Wait beyond the old animation deadline to detect stale completion callbacks.
  await page.waitForTimeout(2000);
  await expect(page.locator("#rolls .available")).toHaveCount(3);
  await expect(page.locator("#total")).toHaveText("0");
});

test("굴리는 중에는 미기록 점수와 접근성 이름에서 결과를 숨긴다", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.locator("#roll").click();
  await expect(page.locator("#sheet .category.preview .dash")).toHaveCount(12);
  await expect(page.locator("#sheet .category.preview > strong")).toHaveCount(
    0,
  );
  expect(
    await page
      .locator("#sheet .category.preview")
      .evaluateAll((rows) =>
        rows.every(
          (row) => !/\d+점/.test(row.getAttribute("aria-label") ?? ""),
        ),
      ),
  ).toBe(true);
  await expect(page.locator("#sheet .category.preview > strong")).toHaveCount(
    12,
  );
});
