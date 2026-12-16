import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { MAX_PLAYERS } from "../../shared/protocol";

async function guest(
  browser: Browser,
  name: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    reducedMotion: "no-preference",
    baseURL: test.info().project.use.baseURL ?? "http://127.0.0.1:5173",
  });
  const page = await context.newPage();
  await page.goto("/");
  await page.locator("#online").click();
  await page.locator("#entry-nickname").fill(name);
  return { context, page };
}
test("여덟 브라우저가 연결하고 호스트 시작 후 상대의 굴리기를 함께 본다", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const guests: { context: BrowserContext; page: Page }[] = [];
  try {
    const host = await guest(browser, "방장수달");
    guests.push(host);
    await host.page.locator("#create-room").click();
    const code = await host.page.locator("#room-code").innerText();
    expect(code).toMatch(/^\d{6}$/);
    for (let i = 1; i < MAX_PLAYERS; i++) {
      const other = await guest(browser, `손님${i}`);
      guests.push(other);
      await other.page.locator("#entry-code").fill(code);
      await other.page.locator("#join-room").click();
      await expect(other.page.locator(".players .player")).toHaveCount(i + 1);
    }
    await expect(host.page.locator(".players .player")).toHaveCount(
      MAX_PLAYERS,
    );
    const overflow = await guest(browser, "아홉째");
    guests.push(overflow);
    await overflow.page.locator("#entry-code").fill(code);
    await overflow.page.locator("#join-room").click();
    await expect(overflow.page.locator(".problem")).toBeVisible();
    await expect(overflow.page.locator("#room-code")).toHaveCount(0);
    for (const { page } of guests.slice(0, MAX_PLAYERS))
      await page.locator("#ready").click();
    await expect(host.page.locator("#start-game")).toBeEnabled();
    for (const { page } of guests.slice(0, MAX_PLAYERS)) {
      await expect(page.locator(".lobby-actions")).toBeVisible();
      await expect(page.locator(".game-layout")).toBeHidden();
    }
    await expect(guests[1]!.page.locator("#start-game")).toHaveCount(0);
    await host.page.locator("#start-game").click();
    const other = guests[1];
    if (!other) throw new Error("Missing guest");
    await expect(host.page.locator("#roll")).toBeEnabled();
    for (const [width = 390, height = 667] of [
      [390, 667],
      [320, 568],
      [844, 390],
      [786, 732],
    ]) {
      await host.page.setViewportSize({ width, height });
      expect(
        await host.page
          .locator("main")
          .evaluate((main) => main.scrollHeight <= main.clientHeight),
      ).toBe(true);
      expect(
        await host.page
          .locator(".player, .category, footer, #roll")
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
    await expect(other.page.locator("#roll")).toBeDisabled();
    await host.page.locator("#roll").click();
    for (const { page } of guests.slice(0, MAX_PLAYERS))
      await expect(page.locator("#dice .die").first()).not.toHaveClass(
        /settled/,
      );
    for (const { page } of guests.slice(0, MAX_PLAYERS))
      await expect(page.locator("#dice .die").first()).toHaveClass(/settled/);
    const values = await host.page
      .locator("#dice .die")
      .evaluateAll((dice) => dice.map((die) => die.getAttribute("aria-label")));
    for (const { page } of guests.slice(1, MAX_PLAYERS))
      expect(
        await page
          .locator("#dice .die")
          .evaluateAll((dice) =>
            dice.map((die) => die.getAttribute("aria-label")),
          ),
      ).toEqual(values);
    await host.page.locator("#dice .die").nth(3).click();
    await expect(other.page.locator('#rack-slots [data-die="3"]')).toHaveCount(
      1,
    );
    await host.page.locator("#hold-all").click();
    await expect(other.page.locator(".rack-slot.occupied")).toHaveCount(5);
    await host.page.locator("#sheet .category").nth(6).click();
    await expect(other.page.locator("#roll")).toBeEnabled();
    await expect(host.page.locator("#roll")).toBeDisabled();
    await other.page.reload();
    // The room code is only displayed in the lobby; verify the restored game instead.
    await expect(other.page.locator("main")).toHaveClass(/online/);
    await expect(other.page.locator("#roll")).toBeEnabled();
    await expect(other.page.locator(".players .player")).toHaveCount(
      MAX_PLAYERS,
    );
  } finally {
    for (const guest of guests) await guest.context.close();
  }
});

test("초대 링크와 설정의 로컬 닉네임으로 입장한다", async ({ browser }) => {
  const host = await guest(browser, "초대수달");
  const other = await browser.newContext();
  try {
    await host.page.locator("#create-room").click();
    const code = await host.page.locator("#room-code").innerText();
    const page = await other.newPage();
    await page.goto(`${test.info().project.use.baseURL}/?room=${code}`);
    await expect(page.locator("#online-modal")).toBeVisible();
    await expect(page.locator("#entry-code")).toHaveValue(code);
    await page.locator("#entry-nickname").fill("링크고래");
    await page.locator("#join-room").click();
    await expect(
      page.locator(".player-name").filter({ hasText: "링크고래" }),
    ).toHaveCount(1);
    await page.locator("#leave-room").click();
    await page.locator("#settings").click();
    await expect(page.locator("#nickname")).toHaveValue("링크고래");
  } finally {
    await host.context.close();
    await other.close();
  }
});
