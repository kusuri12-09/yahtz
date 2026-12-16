import { expect, test } from "@playwright/test";

test("실제 방에서 스페셜 룰을 켜고 담당자와 함께 한 턴을 진행한다", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const baseURL = test.info().project.use.baseURL ?? "http://127.0.0.1:5173";
  const contexts = await Promise.all([
    browser.newContext({ baseURL }),
    browser.newContext({ baseURL }),
  ]);
  try {
    const host = await contexts[0]!.newPage();
    const guest = await contexts[1]!.newPage();
    for (const [page, name] of [
      [host, "방장"],
      [guest, "손님"],
    ] as const) {
      await page.goto("/");
      await page.locator("#online").click();
      await page.locator("#entry-nickname").fill(name);
    }
    await host.locator("#create-room").click();
    const code = await host.locator("#room-code").innerText();
    await guest.locator("#entry-code").fill(code);
    await guest.locator("#join-room").click();
    await expect(host.locator(".player")).toHaveCount(2);
    await host.locator("#room-settings").click();
    await host.locator("#special-enabled").check();
    await host.locator("#special-chance").selectOption("1");
    await host.locator("#save-room-settings").click();
    await host.locator("#ready").click();
    await guest.locator("#ready").click();
    await host.locator("#start-game").click();
    await expect(host.locator(".special-title")).toBeVisible();
    await expect(guest.locator(".special-title")).toHaveText(
      await host.locator(".special-title").innerText(),
    );
    for (let i = 0; i < 50; i++) {
      const score = host.locator("#sheet .category").nth(6);
      if (
        (await score.isEnabled()) &&
        !(await host.locator("#special-event").isVisible())
      ) {
        await score.click();
        break;
      }
      if (await host.locator("#special-target").isVisible()) {
        await host.locator("#special-target").selectOption({ label: "손님" });
        await host.locator("#special-call").click();
      } else if (
        (await host.locator("#call-delegate").isVisible()) &&
        (await host.locator("#call-delegate").isEnabled())
      ) {
        await host.locator("#call-delegate").click();
      } else if (
        (await host.locator("#borrow-take").isVisible()) &&
        (await host.locator("#borrow-take").isEnabled())
      ) {
        await host.locator(".borrow-source").first().click();
        await host.locator(".borrow-destination").first().click();
        await host.locator("#borrow-take").click();
      } else {
        for (const page of [host, guest]) {
          const eventRoll = page.locator("#special-roll");
          if ((await eventRoll.isVisible()) && (await eventRoll.isEnabled()))
            await eventRoll.click();
        }
        if (
          (await host.locator("#roll").isEnabled()) &&
          !(await host.locator("#special-event").isVisible())
        )
          await host.locator("#roll").click();
      }
      await host.waitForTimeout(200);
    }
    await expect(host.locator(".player.current .player-name")).toHaveText(
      "손님",
    );
    await expect(host.locator(".problem")).toHaveCount(0);
    await expect(guest.locator(".problem")).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
