import { expect, test } from "@playwright/test";

test("방 설정, 내보내기 후 재입장과 재경기 코드 교체", async ({ browser }) => {
  test.setTimeout(90_000);
  const contexts = await Promise.all(
    Array.from({ length: 3 }, () =>
      browser.newContext({
        baseURL: test.info().project.use.baseURL ?? "http://127.0.0.1:5173",
      }),
    ),
  );
  try {
    const [host, guest, extra] = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    if (!host || !guest || !extra) throw new Error("Missing pages");
    for (const [page, name] of [
      [host, "방장"],
      [guest, "손님"],
      [extra, "추가"],
    ] as const) {
      await page.goto("/");
      await page.locator("#online").click();
      await page.locator("#entry-nickname").fill(name);
    }
    await host.locator("#create-room").click();
    const oldCode = await host.locator("#room-code").innerText();
    await guest.locator("#entry-code").fill(oldCode);
    await guest.locator("#join-room").click();
    await expect(guest.locator(".player")).toHaveCount(2);
    await expect(guest.locator("#room-settings")).toHaveCount(0);
    await guest.locator("#ready").click();
    await host.locator("#room-settings").click();
    await expect(host.locator("#special-chance")).toBeDisabled();
    await host.locator("#special-enabled").check();
    await expect(host.locator("#special-chance")).toBeEnabled();
    await host.locator("#special-chance").selectOption("0.7");
    await host.locator("#special-enabled").uncheck();
    const saveRight = await host
      .locator("#save-room-settings")
      .evaluate((button) => button.getBoundingClientRect().right);
    const fieldRight = await host
      .locator("#max-players")
      .evaluate((input) => input.getBoundingClientRect().right);
    expect(Math.abs(saveRight - fieldRight)).toBeLessThan(1);
    await host.locator("#turn-seconds").selectOption("60");
    await host.locator("#max-players").fill("2");
    await host.locator("#save-room-settings").click();
    await expect(guest.locator("#ready")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(guest.locator(".player-count")).toHaveText("2 / 2");
    await extra.locator("#entry-code").fill(oldCode);
    await extra.locator("#join-room").click();
    await expect(extra.locator(".problem")).toBeVisible();
    await expect(extra.locator("#room-code")).toHaveCount(0);
    await host.locator(".player").filter({ hasText: "손님" }).click();
    await host.locator("#kick-player").click();
    await expect(guest.locator("#room-code")).toHaveCount(0);
    await expect(host.locator(".player")).toHaveCount(1);
    expect(
      await guest.evaluate(() =>
        sessionStorage.getItem("yacht-online-session"),
      ),
    ).toBeNull();
    await guest.locator("#online").click();
    await guest.locator("#entry-code").fill(oldCode);
    await guest.locator("#join-room").click();
    await expect(guest.locator(".player")).toHaveCount(2);
    await host.locator("#ready").click();
    await guest.locator("#ready").click();
    await host.locator("#start-game").click();
    await expect(host.locator(".turn-clock")).toHaveText(/^(60|59|58)$/);
    await expect(host.locator("#room-settings")).toHaveCount(0);
    await guest.locator("#leave-room").click();
    await expect(host.locator("#rematch")).toBeVisible();
    await host.locator("#rematch").click();
    await expect(host.locator("#room-code")).not.toHaveText(oldCode);
    const newCode = await host.locator("#room-code").innerText();
    expect(newCode).toMatch(/^\d{6}$/);
    await expect(host).toHaveURL(new RegExp(`room=${newCode}`));
    await host.reload();
    await expect(host.locator("#room-code")).toHaveText(newCode);
    await expect(host.locator(".player-count")).toHaveText("1 / 2");
    await host.locator("#room-settings").click();
    await expect(host.locator("#turn-seconds")).toHaveValue("60");
    await host
      .getByRole("button", { name: "방 설정 닫기", exact: true })
      .click();
    await extra.locator("#join-room").click();
    await expect(extra.locator(".problem")).toBeVisible();
    await expect(extra.locator("#room-code")).toHaveCount(0);
    await extra.locator("#entry-code").fill(newCode);
    await extra.locator("#join-room").click();
    await expect(extra.locator("#room-code")).toHaveText(newCode);
    await expect(host.locator(".player")).toHaveCount(2);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
