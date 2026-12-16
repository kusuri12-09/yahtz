import { test, expect } from "@playwright/test";

test("room chat delivers text and all eight emoji, isolates rooms and restores history", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ]);
  try {
    const pages = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    for (const page of pages) {
      page.setDefaultTimeout(15000);
      page.setDefaultNavigationTimeout(15000);
    }
    const base = test.info().project.use.baseURL!;
    for (const [i, page] of pages.entries()) {
      await page.goto(base);
      await page.locator("#online").click();
      await page.locator("#entry-nickname").fill(`채팅${i}`);
    }
    const [host, guest, isolated] = pages;
    await host!.locator("#create-room").click();
    const code = await host!.locator("#room-code").innerText();
    await guest!.locator("#entry-code").fill(code);
    await guest!.locator("#join-room").click();
    await isolated!.locator("#create-room").click();
    for (const page of pages)
      await page.getByRole("button", { name: "방 채팅", exact: true }).click();
    const input = host!.getByRole("textbox", { name: "채팅 메시지" });
    await input.fill("<b>안녕 친구!</b>");
    await input.press("Enter");
    await expect(guest!.locator(".chat-text")).toHaveText("<b>안녕 친구!</b>");
    await expect(guest!.locator(".chat-text b")).toHaveCount(0);
    await expect(isolated!.locator(".chat-message")).toHaveCount(0);
    await input.fill("조합중");
    await input.dispatchEvent("compositionstart");
    await input.press("Enter");
    await expect(host!.locator(".chat-message")).toHaveCount(1);
    await input.dispatchEvent("compositionend");
    await input.fill("");
    const labels = [
      "인사",
      "웃음",
      "축하",
      "놀람",
      "슬픔",
      "화남",
      "고민",
      "행운 기원",
    ];
    for (const [i, label] of labels.entries()) {
      if (i === 4) await host!.waitForTimeout(5100);
      await host!
        .getByRole("button", { name: "이모티콘 선택", exact: true })
        .click();
      await host!
        .getByRole("button", { name: `${label} 이모티콘 보내기`, exact: true })
        .click();
      await expect(guest!.locator(".chat-emoji")).toHaveCount(i + 1);
    }
    await expect(guest!.locator(".player-reaction")).toHaveCount(1);
    await expect
      .poll(
        async () =>
          await guest!
            .locator(".chat-emoji")
            .evaluateAll((images) =>
              images.every(
                (image) =>
                  (image as HTMLImageElement).complete &&
                  (image as HTMLImageElement).naturalWidth > 0,
              ),
            ),
      )
      .toBe(true);
    await guest!.reload({ waitUntil: "domcontentloaded" });
    await expect(guest!.locator("#room-code")).toHaveText(code);
    await guest!.getByRole("button", { name: "방 채팅", exact: true }).click();
    await expect(guest!.locator(".chat-message")).toHaveCount(9);
    await expect(guest!.locator(".player-reaction")).toHaveCount(0);
    await host!.screenshot({
      path: test.info().outputPath("chat-desktop.png"),
    });
    await guest!.setViewportSize({ width: 320, height: 568 });
    await guest!.screenshot({
      path: test.info().outputPath("chat-mobile.png"),
    });
    const bounds = await guest!.locator(".chat-panel").boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
    await guest!.getByRole("button", { name: "채팅 닫기" }).click();
    await host!.getByRole("button", { name: "채팅 닫기" }).click();
    for (const page of [host!, guest!]) await page.locator("#ready").click();
    await host!.locator("#start-game").click();
    await expect(host!.locator("#roll")).toBeEnabled();
  } finally {
    await Promise.all(
      contexts.map((context) =>
        Promise.race([
          context.close(),
          new Promise((resolve) => setTimeout(resolve, 3000)),
        ]),
      ),
    );
  }
});
