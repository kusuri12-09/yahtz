import { test, expect } from "@playwright/test";

test("0초에서 시스템 굴림을 함께 보고 종료 후 자동 기록한다", async ({
  browser,
}) => {
  test.setTimeout(100000);
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
  ]);
  try {
    const pages = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    const [host, guest] = pages;
    for (const [index, page] of pages.entries()) {
      await page.goto(test.info().project.use.baseURL!);
      await page.locator("#online").click();
      await page
        .locator("#entry-nickname")
        .fill(index ? "관전고래" : "자동수달");
    }
    await host!.locator("#create-room").click();
    const code = await host!.locator("#room-code").innerText();
    await guest!.locator("#entry-code").fill(code);
    await guest!.locator("#join-room").click();
    await expect(host!.locator(".player")).toHaveCount(2);
    await host!.locator("#room-settings").click();
    await host!.locator("#turn-seconds").selectOption("60");
    await host!.locator("#save-room-settings").click();
    for (const page of pages) await page.locator("#ready").click();
    await host!.locator("#start-game").click();
    await expect(host!.locator(".turn-clock")).toHaveText("0", {
      timeout: 65000,
    });
    for (const page of pages) {
      await expect(page.locator("#dice .die").first()).not.toHaveClass(
        /settled/,
      );
      await expect(page.locator(".turn-clock")).toHaveText("0");
      await expect(page.locator(".player.current .player-name")).toHaveText(
        "자동수달",
      );
      await expect(page.locator("#roll")).toBeDisabled();
    }
    await expect(host!.locator("#dice .die").first()).toHaveClass(/settled/);
    await expect(host!.locator(".turn-clock")).toHaveText("0");
    await expect(host!.locator(".player.current .player-name")).toHaveText(
      "자동수달",
    );
    await host!.waitForTimeout(1000);
    await expect(host!.locator(".player.current .player-name")).toHaveText(
      "자동수달",
    );
    await host!.screenshot({
      path: test.info().outputPath("timeout-auto-roll.png"),
    });
    for (const page of pages) {
      await expect(page.locator(".player.current .player-name")).toHaveText(
        "관전고래",
        { timeout: 5000 },
      );
      await expect
        .poll(async () =>
          Number(
            await page.locator(".player").first().locator("strong").innerText(),
          ),
        )
        .toBeGreaterThan(0);
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
