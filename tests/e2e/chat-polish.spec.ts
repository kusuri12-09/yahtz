import { test, expect } from "@playwright/test";
import { newGame } from "../../shared/game";

test("채팅 묶음, 답장, 닉네임 변경, 미리보기와 턴 알림", async ({
  browser,
}) => {
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
  ]);
  try {
    const [host, guest] = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    for (const [index, page] of [host!, guest!].entries()) {
      await page.goto(test.info().project.use.baseURL!);
      await page.locator("#online").click();
      await page.locator("#entry-nickname").fill(index ? "고래" : "수달");
    }
    await host!.locator("#create-room").click();
    const code = await host!.locator("#room-code").innerText();
    await guest!.locator("#entry-code").fill(code);
    await guest!.locator("#join-room").click();
    await expect(guest!.locator(".player")).toHaveCount(2);
    await host!.getByRole("button", { name: "방 채팅", exact: true }).click();
    for (const text of ["첫 메시지", "두 번째 메시지"]) {
      await host!.getByRole("textbox", { name: "채팅 메시지" }).fill(text);
      await host!
        .getByRole("button", { name: "메시지 전송", exact: true })
        .click();
    }
    await expect(guest!.locator(".chat-preview")).toHaveCount(2);
    await expect(guest!.locator(".chat-preview").first()).toContainText(
      "첫 메시지",
    );
    await expect(host!.locator(".chat-author")).toHaveCount(1);
    await guest!.getByRole("button", { name: "방 채팅", exact: true }).click();
    await expect(guest!.locator(".chat-previews")).toHaveCount(0);
    await guest!.locator(".chat-message").first().hover();
    await guest!
      .getByRole("button", { name: "수달님의 메시지에 답장" })
      .first()
      .click();
    await expect(guest!.locator(".chat-reply-draft")).toContainText(
      "첫 메시지",
    );
    await guest!
      .getByRole("textbox", { name: "채팅 메시지" })
      .fill("답장이에요");
    await guest!
      .getByRole("button", { name: "메시지 전송", exact: true })
      .click();
    await expect(host!.locator(".chat-quote")).toContainText("첫 메시지");
    await expect(host!.locator(".chat-author")).toHaveCount(2);
    await guest!.locator("#theme").click();
    await expect(guest!.locator(".mine .chat-text")).toHaveCSS(
      "color",
      "rgb(23, 23, 23)",
    );
    await guest!.getByRole("textbox", { name: "채팅 메시지" }).focus();
    await expect(
      guest!.getByRole("textbox", { name: "채팅 메시지" }),
    ).toHaveCSS("outline-style", "none");
    await guest!
      .getByRole("button", { name: "이모티콘 선택", exact: true })
      .click();
    await expect(guest!.locator(".emoji-picker button").first()).not.toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    await expect
      .poll(() =>
        guest!
          .locator(".emoji-picker img")
          .evaluateAll((images) =>
            images.every(
              (image) =>
                (image as HTMLImageElement).complete &&
                (image as HTMLImageElement).naturalWidth > 0,
            ),
          ),
      )
      .toBe(true);
    await guest!.screenshot({ path: test.info().outputPath("chat-dark.png") });
    for (const page of [host!, guest!])
      await page.getByRole("button", { name: "채팅 닫기" }).click();
    for (const page of [host!, guest!]) await page.locator("#ready").click();
    await host!.locator("#start-game").click();
    await expect(guest!.locator(".turn-notice")).toContainText(
      "수달 님의 차례",
    );
    await host!.getByRole("button", { name: "설정", exact: true }).click();
    await host!.locator("#nickname").fill("새수달");
    await host!.locator("#save-nickname").click();
    await expect(guest!.locator(".player-name").first()).toHaveText("새수달");
    await host!.locator("#close-settings").click();
    await expect(host!.locator("#roll")).toBeEnabled();
    await guest!.getByRole("button", { name: "방 채팅", exact: true }).click();
    await guest!.getByRole("button", { name: "채팅 닫기" }).click();
    await host!.getByRole("button", { name: "방 채팅", exact: true }).click();
    await host!
      .getByRole("textbox", { name: "채팅 메시지" })
      .fill("새 이름 확인");
    await host!.getByRole("textbox", { name: "채팅 메시지" }).press("Enter");
    await expect(guest!.locator(".chat-preview")).toHaveCount(1);
    await expect(guest!.locator(".chat-preview")).toContainText("새수달");
    await expect(guest!.locator(".chat-preview")).toHaveCount(0, {
      timeout: 10000,
    });
    await guest!.getByRole("button", { name: "방 채팅", exact: true }).click();
    await guest!
      .getByRole("textbox", { name: "채팅 메시지" })
      .fill("내 메시지는 미리보기 제외");
    await guest!.getByRole("textbox", { name: "채팅 메시지" }).press("Enter");
    await guest!.getByRole("button", { name: "채팅 닫기" }).click();
    await expect(guest!.locator(".chat-preview")).toHaveCount(0);
    await host!.getByRole("button", { name: "채팅 닫기" }).click();
    await guest!.locator("#online").click();
    await guest!
      .getByRole("button", { name: "방 나가기", exact: true })
      .last()
      .click();
    await expect(host!.locator(".player.forfeited")).toHaveCount(1);
    expect(
      await host!
        .locator(".player.forfeited")
        .evaluate((element) => getComputedStyle(element, "::after").content),
    ).toBe('""');
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("기록된 점수 배경과 상단 아이콘 중앙 정렬", async ({ page }) => {
  await page.goto(test.info().project.use.baseURL!);
  await page.evaluate(
    (game) => localStorage.setItem("yacht-game", JSON.stringify(game)),
    {
      ...newGame(),
      scores: [1, 2, 3, null, null, null, null, null, null, 15, null, null],
      lastCategory: 9,
    },
  );
  await page.reload();
  const colors = () =>
    page
      .locator(".category.filled")
      .evaluateAll((elements) =>
        elements.map((element) => getComputedStyle(element).backgroundColor),
      );
  expect(new Set(await colors()).size).toBe(1);
  await page.locator("#theme").click();
  expect(new Set(await colors()).size).toBe(1);
  expect(
    await page.locator("nav .icon-button").evaluateAll((buttons) =>
      buttons.every((button) => {
        const icon = button.querySelector("svg")!.getBoundingClientRect(),
          bounds = button.getBoundingClientRect();
        return (
          Math.abs(icon.x + icon.width / 2 - bounds.x - bounds.width / 2) < 1 &&
          Math.abs(icon.y + icon.height / 2 - bounds.y - bounds.height / 2) < 1
        );
      }),
    ),
  ).toBe(true);
  await page.screenshot({ path: test.info().outputPath("score-dark.png") });
});

test("설정 모달은 닉네임 입력과 우측 닫기 버튼의 너비를 확보한다", async ({
  page,
}) => {
  await page.goto(test.info().project.use.baseURL!);
  for (const width of [1280, 431, 320]) {
    await page.setViewportSize({ width, height: 720 });
    await page.getByRole("button", { name: "설정", exact: true }).click();
    const modal = await page.locator("#settings-modal").boundingBox();
    const input = await page.locator("#nickname").boundingBox();
    const close = await page.locator("#close-settings").boundingBox();
    expect(modal!.width).toBeGreaterThanOrEqual(Math.min(360, width - 32) - 1);
    expect(modal!.x).toBeGreaterThanOrEqual(0);
    expect(input!.width).toBeGreaterThan(100);
    expect(close!.width).toBe(40);
    expect(close!.x + close!.width).toBeLessThanOrEqual(
      modal!.x + modal!.width - 19,
    );
    await page.locator("#nickname").fill("닉네임 확인");
    await expect(page.locator("#close-settings")).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath(`settings-${width}.png`),
    });
    await page.locator("#close-settings").click();
    await expect(page.locator("#settings-modal")).not.toBeVisible();
  }
});
