import { test, expect } from "@playwright/test";

test("첫 참가자가 나간 뒤 재시작하면 새 방장이 1번이고 입장자는 2번이다", async ({
  browser,
}) => {
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ]);
  try {
    const pages = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    const [host, successor, newcomer] = pages;
    for (const [index, page] of pages.entries()) {
      await page.goto(test.info().project.use.baseURL!);
      await page.locator("#online").click();
      await page
        .locator("#entry-nickname")
        .fill(["이전방장", "새방장", "새참가자"][index]!);
    }
    await host!.locator("#create-room").click();
    const code = await host!.locator("#room-code").innerText();
    await successor!.locator("#entry-code").fill(code);
    await successor!.locator("#join-room").click();
    await expect(host!.locator(".player")).toHaveCount(2);
    for (const page of [host!, successor!])
      await page.locator("#ready").click();
    await host!.locator("#start-game").click();
    await expect(host!.locator("#roll")).toBeEnabled();
    await host!.locator("#online").click();
    await host!
      .getByRole("button", { name: "방 나가기", exact: true })
      .last()
      .click();
    await expect(successor!.locator("#rematch")).toBeVisible();
    await successor!.locator("#rematch").click();
    await expect(successor!.locator(".player")).toHaveCount(1);
    await expect(successor!.locator(".seat")).toHaveText("1");
    const nextCode = await successor!.locator("#room-code").innerText();
    await newcomer!.locator("#entry-code").fill(nextCode);
    await newcomer!.locator("#join-room").click();
    for (const page of [successor!, newcomer!]) {
      await expect(page.locator(".seat")).toHaveText(["1", "2"]);
      await expect(page.locator(".player-name")).toHaveText([
        "새방장",
        "새참가자",
      ]);
      await expect(
        page.locator(".player").first().locator(".host-icon"),
      ).toHaveCount(1);
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
