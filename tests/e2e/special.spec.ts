import { expect, test } from "@playwright/test";
import type {
  Browser,
  BrowserContext,
  Page,
  WebSocketRoute,
} from "@playwright/test";
import { Match } from "../../server/match";
import { commandSchema, roomSettingsSchema } from "../../shared/protocol";
import { SPECIAL_RULES } from "../../shared/specialRules";
import type { RuleId } from "../../shared/specialRules";

// Deterministic server-model fixture. No forced-rule switch exists in the app.
async function fixture(browser: Browser, rule: RuleId, count = 2) {
  const match = new Match(
    "123456",
    () => 6,
    100,
    90_000,
    () => (SPECIAL_RULES.findIndex((r) => r.id === rule) + 0.1) / 9,
  );
  for (const id of Array.from({ length: count }, (_, i) => String(i)))
    match.join(id, id === "0" ? "방장" : "손님", 0);
  match.command(
    "0",
    {
      type: "settings",
      settings: roomSettingsSchema.parse({
        turnSeconds: 90,
        maxPlayers: 8,
        specialRules: true,
      }),
      requestId: "settings",
    },
    Date.now(),
  );
  for (const id of Array.from({ length: count }, (_, i) => String(i)))
    match.command(
      id,
      { type: "ready", ready: true, requestId: `ready${id}` },
      Date.now(),
    );
  match.command("0", { type: "start", requestId: "start" }, Date.now());
  const contexts: BrowserContext[] = [];
  const pages: Page[] = [];
  const sockets = new Set<WebSocketRoute>();
  const baseURL = test.info().project.use.baseURL ?? "http://127.0.0.1:8787";
  for (const id of ["0", "1"]) {
    const context = await browser.newContext({
      baseURL,
      reducedMotion: "reduce",
    });
    contexts.push(context);
    const page = await context.newPage();
    await page.route("**/api/rooms", (route) =>
      route.fulfill({ json: { code: "123456" } }),
    );
    await page.routeWebSocket("**/api/rooms/123456/connect", (socket) => {
      socket.onMessage((data) => {
        const message = String(data);
        if (message === "ping") {
          socket.send("pong");
          return;
        }
        const raw = JSON.parse(message) as { type: string };
        if (raw.type === "hello") {
          sockets.add(socket);
          socket.send(
            JSON.stringify({
              type: "welcome",
              sessionId: id,
              token: "test-token",
              snapshot: match.snapshot(Date.now()),
            }),
          );
          return;
        }
        if (raw.type === "leave") return;
        try {
          match.command(id, commandSchema.parse(raw), Date.now());
          for (const target of sockets)
            target.send(
              JSON.stringify({
                type: "state",
                snapshot: match.snapshot(Date.now()),
              }),
            );
        } catch (error) {
          socket.send(
            JSON.stringify({ type: "problem", message: String(error) }),
          );
        }
      });
      socket.onClose(() => {
        sockets.delete(socket);
      });
    });
    pages.push(page);
    await page.goto("/");
    await page.locator("#online").click();
    await page.locator("#create-room").click();
    await expect(page.locator("#online-modal .modal-room-code")).toHaveText(
      "123456",
    );
  }
  return {
    match,
    host: pages[0]!,
    guest: pages[1]!,
    close: () => Promise.all(contexts.map((c) => c.close())),
  };
}

test.beforeEach(() => {
  test.skip(
    test.info().project.use.baseURL === "http://127.0.0.1:5173",
    "Workers transport fixture",
  );
});

test("룰 목록에는 제공한 제목과 설명을 그대로 표시한다", async ({ page }) => {
  await page.goto("/");
  await page.locator("#special-rules-list").click();
  for (const rule of SPECIAL_RULES) {
    const article = page.locator(".rule-description").filter({
      has: page.getByRole("heading", { name: rule.title, exact: true }),
    });
    await expect(article.locator("p")).toHaveText(rule.description);
  }
});

test("스페셜 룰이 있는 8인 화면도 모바일에서 조작부가 화면 안에 들어간다", async ({
  browser,
}) => {
  const f = await fixture(browser, "weighted", 8);
  try {
    for (const [width = 320, height = 568] of [
      [320, 568],
      [786, 732],
      [844, 390],
    ]) {
      await f.host.setViewportSize({ width, height });
      expect(
        await f.host
          .locator(".player, .special-panel, #rack, #roll, .category, footer")
          .evaluateAll((elements) =>
            elements.every((el) => {
              const r = el.getBoundingClientRect();
              return (
                r.top >= 0 &&
                r.bottom <= innerHeight &&
                r.left >= 0 &&
                r.right <= innerWidth
              );
            }),
          ),
      ).toBe(true);
      await expect
        .poll(() =>
          f.host.locator("#dice .die").evaluateAll((dice) => {
            const boxes = dice
              .filter((die) => !(die as HTMLElement).hidden)
              .map((die) => die.getBoundingClientRect());
            return boxes.every((a, i) =>
              boxes
                .slice(i + 1)
                .every(
                  (b) =>
                    a.right <= b.left + 1 ||
                    b.right <= a.left + 1 ||
                    a.bottom <= b.top + 1 ||
                    b.bottom <= a.top + 1,
                ),
            );
          }),
        )
        .toBe(true);
      expect(
        await f.host.locator(".category").evaluateAll((rows) =>
          rows.every((row) => {
            const symbol = row
              .querySelector(".symbol")!
              .getBoundingClientRect();
            const box = row.getBoundingClientRect();
            return symbol.top >= box.top && symbol.bottom <= box.bottom + 1;
          }),
        ),
      ).toBe(true);
    }
    await f.host.setViewportSize({ width: 320, height: 568 });
    await f.host.screenshot({ path: ".wrangler/special-mobile.png" });
  } finally {
    await f.close();
  }
});

for (const rule of [
  "fixed",
  "weighted",
  "extreme",
  "blessing",
  "updown",
  "allin",
] as const) {
  test(`${rule}: 공통 룰 표시와 주사위·점수 기록`, async ({ browser }) => {
    const f = await fixture(browser, rule);
    try {
      await expect(f.host.locator(".special-title")).toContainText(
        SPECIAL_RULES.find((r) => r.id === rule)!.title,
      );
      await expect(
        f.host.getByRole("button", { name: "상세", exact: true }),
      ).toHaveCount(1);
      await expect(f.host.locator(".special-status")).toHaveCount(0);
      if (rule === "updown") {
        await f.host.getByRole("button", { name: "상세", exact: true }).click();
        await expect(f.host.locator(".updown-die")).toHaveCount(5);
        const condition = f.host.locator(".updown-condition");
        await expect(condition).toContainText("기준 합계");
        await expect(condition).toContainText("작으면");
        await expect(condition).not.toContainText("크면");
        expect(
          await f.host.locator(".updown-die").evaluateAll((dice) =>
            dice.every((die) => {
              const r = die.getBoundingClientRect();
              return (
                r.width === 48 &&
                r.height === 48 &&
                getComputedStyle(die).backgroundColor !== "rgba(0, 0, 0, 0)"
              );
            }),
          ),
        ).toBe(true);
        await f.host.screenshot({ path: ".wrangler/updown-fixed.png" });
        await f.host.getByRole("button", { name: "이벤트 창 닫기" }).click();
      }
      await expect(f.guest.locator(".special-title")).toHaveText(
        await f.host.locator(".special-title").innerText(),
      );
      if (rule === "fixed") {
        const locked = f.match.state.special.targets["0"]!.lockedDie;
        await expect(
          f.host.locator(`.rack-slot[data-die="${locked}"]`),
        ).toBeDisabled();
      }
      await f.host.locator("#roll").click();
      await expect(f.host.locator("#sheet .category").nth(6)).toBeEnabled();
      if (rule === "blessing") {
        const base = f.match.state.dice.reduce<number>(
          (sum, value) => sum + value,
          0,
        );
        await expect(
          f.host.locator("#sheet .category").nth(6).locator("strong"),
        ).toHaveText(String(base));
        await expect(f.host.locator(".blessing-score-effect")).toHaveCount(0);
      }

      if (rule === "weighted") {
        await f.host.getByRole("button", { name: "상세", exact: true }).click();
        const table = f.host.locator(".weighted-rule-table");
        await expect(table.locator("tr")).toHaveCount(3);
        await expect(table).toContainText("확률 업 숫자");
        await expect(table).toContainText("적용 주사위 개수");
        await expect(table).not.toContainText("%");
        await expect(f.host.locator("#special-event")).not.toContainText("·");
        await f.host.getByRole("button", { name: "이벤트 창 닫기" }).click();
        const faces = f.match.state.special.targets["0"]!.faces;
        for (let id = 0; id < 5; id++) {
          const shown = await f.host
            .locator(`#dice .die[data-die="${id}"] .cube-side .face`)
            .evaluateAll((elements) =>
              elements.map((el) => el.querySelectorAll(".pip").length),
            );
          expect(shown[0]).toBe(f.match.state.dice[id]);
          expect([...shown].sort()).toEqual([...faces[id]!].sort());
        }
      }
      if (rule === "extreme") {
        await expect(f.host.locator(".category.achieved")).toHaveCount(1);
        f.match.state.dice = [3, 3, 3, 2, 2];
        await f.host.locator("#dice .die").first().click();
        await expect(f.host.locator(".category.achieved")).toHaveCount(0);
      }
      const expected = f.match.state.dice.reduce<number>(
        (sum, n) => sum + n,
        0,
      );
      await f.host.locator("#sheet .category").nth(6).click();
      await expect(f.guest.locator("#roll")).toBeEnabled();
      if (rule === "allin") {
        await f.guest.locator("#roll").click();
        await expect(f.guest.locator("#sheet .category").nth(6)).toBeEnabled();
        await f.guest.locator("#sheet .category").nth(6).click();
        await expect(f.host.locator("#allin-settlement")).toBeVisible();
        await expect(f.guest.locator("#allin-settlement")).toBeVisible();
        await expect(f.host.locator(".special-settlement")).toHaveCount(0);
      } else if (rule === "extreme")
        expect(f.match.state.players[0]!.scores[6]).toBe(1);
      else if (rule === "blessing") {
        expect(f.match.state.players[0]!.scores[6]).toBe(
          Math.ceil(expected * 0.5),
        );
        await expect(f.host.locator(".blessing-score-effect")).toHaveText(
          "×0.5",
        );
      } else expect(f.match.state.players[0]!.scores[6]).not.toBeNull();
      expect(await f.host.locator(".problem").count()).toBe(0);
    } finally {
      await f.close();
    }
  });
}

test("선택한 참가자가 대신 굴리며 배치대를 조작할 수 없다", async ({
  browser,
}) => {
  const f = await fixture(browser, "delegate");
  try {
    await f.host.locator("#call-delegate").click();
    await f.host.locator("#special-target").selectOption("1");
    await f.host.locator("#special-call").click();
    await expect(f.guest.locator("#special-event")).toBeVisible();
    await expect(f.guest.locator("#sort-rack")).toBeDisabled();
    await f.guest.locator("#special-roll").click();
    await expect(f.host.locator("#sheet .category").nth(6)).toBeEnabled();
    expect(f.match.state.special.turn.delegated).toBe(true);
    await expect(f.host.locator(".special-panel")).toHaveClass(/event-done/);
    await f.host.getByRole("button", { name: "상세", exact: true }).click();
    await expect(f.host.locator(".call-history")).toContainText("방장");
    await expect(f.host.locator(".call-history")).toContainText("손님");
  } finally {
    await f.close();
  }
});

test("대리 미사용 추가 페이즈에서는 주사위를 직접 선택한다", async ({
  browser,
}) => {
  const f = await fixture(browser, "delegate");
  try {
    for (let i = 0; i < 3; i++) {
      await f.host.locator("#roll").click();
      await expect(f.host.locator("#rolls .available")).toHaveCount(2 - i);
      if (i === 1) {
        await expect(f.host.locator(".special-panel")).toHaveClass(
          /event-forced/,
        );
        await expect(f.host.locator(".event-badge")).toContainText(
          "마지막 기회",
        );
        await expect(f.guest.locator(".event-badge")).toContainText(
          "마지막 기회",
        );
      }
    }
    await expect(f.guest.locator("#special-event")).toBeVisible();
    await expect(f.guest.locator("#special-roll")).toBeDisabled();
    await f.guest.locator(".special-dice-list input").first().check();
    await f.guest.locator("#special-roll").click();
    await expect(f.host.locator("#sheet .category").nth(6)).toBeEnabled();
    expect(f.match.state.rolls).toBe(3);
  } finally {
    await f.close();
  }
});

test("함께 굴리기에서 각자 배정된 주사위를 굴린다", async ({ browser }) => {
  const f = await fixture(browser, "together");
  try {
    await expect(
      f.host.getByRole("button", { name: "이벤트 창 닫기" }),
    ).toBeDisabled();
    await f.host.keyboard.press("Escape");
    await expect(f.host.locator("#special-event")).toBeVisible();
    await f.host.locator("#special-roll").click();
    await expect(f.host.locator("#special-event")).toBeHidden();
    await f.guest.locator("#special-roll").click();
    await expect(f.host.locator("#sheet .category").nth(6)).toBeEnabled();
    expect(f.match.state.rolls).toBe(1);
    expect(f.match.state.special.turn.thrown.every(Boolean)).toBe(true);
  } finally {
    await f.close();
  }
});

test("별도 이벤트 주사위에서 원하는 것만 가져오고 첫 페이즈는 보존한다", async ({
  browser,
}) => {
  const f = await fixture(browser, "borrow");
  try {
    await expect(f.host.locator("#special-event")).toBeHidden();
    await f.host
      .locator(".special-panel")
      .getByRole("button", { name: "선택", exact: true })
      .click();
    await f.host.locator("#special-target").selectOption("1");
    await f.host.locator("#special-call").click();
    const before = [...f.match.state.dice];
    await f.guest.locator("#special-roll").click();
    await expect(f.host.locator(".borrow-source")).toHaveCount(5);
    await expect(f.host.locator(".borrow-destination .cube")).toHaveCount(5);
    await expect(f.host.locator(".borrow-comparison")).not.toContainText(
      "배치대",
    );
    await expect(
      f.host.getByRole("button", { name: "선택 초기화" }),
    ).toHaveCount(0);
    expect(f.match.state.dice).toEqual(before);
    await f.host.locator(".borrow-source").first().click();
    await f.host.locator(".borrow-destination").first().click();
    await f.host.locator("#borrow-take").click();
    await expect(f.host.locator('.rack-slot[data-die="0"]')).toBeVisible();
    expect(f.match.state.rolls).toBe(0);
    await f.host.locator("#roll").click();
    await expect(f.host.locator("#rolls .available")).toHaveCount(2);
    expect(f.match.state.dice[0]).toBe(6);
    expect(await f.host.locator(".problem").count()).toBe(0);
  } finally {
    await f.close();
  }
});

test("빌려온 두 주사위로 요트를 완성하면 모든 참여자에게 효과를 보여준다", async ({
  browser,
}) => {
  const f = await fixture(browser, "borrow");
  try {
    f.match.state.dice = [1, 3, 6, 6, 6];
    f.match.state.rolls = 1;
    await f.host
      .locator(".special-panel")
      .getByRole("button", { name: "선택", exact: true })
      .click();
    await f.host.locator("#special-target").selectOption("1");
    await f.host.locator("#special-call").click();
    await f.guest.locator("#special-roll").click();
    for (let i = 0; i < 2; i++) {
      await f.host.locator(".borrow-source").nth(i).click();
      await f.host.locator(".borrow-destination").nth(i).click();
    }
    await expect(f.host.locator(".yacht-celebration")).toHaveCount(0);
    await f.host.locator("#borrow-take").click();
    await expect(f.host.locator(".yacht-celebration")).toBeVisible();
    await expect(f.guest.locator(".yacht-celebration")).toBeVisible();
    expect(f.match.state.dice).toEqual([6, 6, 6, 6, 6]);
  } finally {
    await f.close();
  }
});

test("빌려온 5개를 모두 가져오면 정규 굴리기를 소비하지 않고 기록한다", async ({
  browser,
}) => {
  const f = await fixture(browser, "borrow");
  try {
    await expect(f.host.locator("#special-event")).toBeHidden();
    await f.host
      .locator(".special-panel")
      .getByRole("button", { name: "선택", exact: true })
      .click();
    await f.host.locator("#special-target").selectOption("1");
    await f.host.locator("#special-call").click();
    await f.guest.locator("#special-roll").click();
    for (let i = 0; i < 5; i++) {
      await f.host.locator(".borrow-source").nth(i).click();
      await f.host.locator(".borrow-destination").nth(i).click();
    }
    await f.host.locator("#borrow-take").click();
    await expect(f.host.locator("#rolls .available")).toHaveCount(3);
    await expect(f.host.locator("#sheet .category").nth(11)).toBeEnabled();
    await f.host.locator("#sheet .category").nth(11).click();
    expect(f.match.state.players[0]!.scores[11]).toBe(50);
  } finally {
    await f.close();
  }
});
