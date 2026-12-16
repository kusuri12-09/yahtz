import { describe, expect, it } from "vitest";
import { RoomChat, chatSendSchema } from "../../shared/chat";
const player = { id: "p1", nickname: "수달", connected: true };
const input = (id: string) => ({
  requestId: id,
  content: { kind: "text", text: " 안녕 " },
});
describe("room chat", () => {
  it("validates text and allows only known emoji IDs", () => {
    for (const text of [" ", "x".repeat(201), "hello\u0000"])
      expect(
        chatSendSchema.safeParse({
          ...input("a"),
          content: { kind: "text", text },
        }).success,
      ).toBe(false);
    expect(
      chatSendSchema.safeParse({
        requestId: "a",
        content: { kind: "emoji", emojiId: "unknown" },
      }).success,
    ).toBe(false);
  });
  it("stamps identity, trims text and deduplicates by player/request", () => {
    const chat = new RoomChat();
    const first = chat.accept(
      { ...input("a"), playerId: "forged" },
      player,
      1000,
    );
    expect(first.message).toMatchObject({
      playerId: "p1",
      nickname: "수달",
      seq: 1,
      sentAt: 1000,
      content: { kind: "text", text: "안녕" },
    });
    expect(chat.accept(input("a"), player, 1001).duplicate).toBe(true);
    expect(chat.history).toHaveLength(1);
    expect(() =>
      chat.accept(input("b"), { ...player, connected: false }, 1001),
    ).toThrow();
  });
  it("shares rate limits across text and emoji, restores rate window and sequence", () => {
    const chat = new RoomChat();
    for (let i = 0; i < 5; i++) chat.accept(input(String(i)), player, 1000);
    const restored = new RoomChat(chat.history);
    expect(() =>
      restored.accept(
        { requestId: "emoji", content: { kind: "emoji", emojiId: "giggle" } },
        player,
        1001,
      ),
    ).toThrow(/5초/);
    expect(restored.accept(input("later"), player, 6001).message.seq).toBe(6);
  });
  it("bounds history at 100 messages", () => {
    const chat = new RoomChat();
    for (let i = 0; i < 110; i++)
      chat.accept(input(String(i)), player, i * 6000);
    expect(chat.history).toHaveLength(100);
    expect(
      new RoomChat(chat.history).accept(input("next"), player, 700000).message
        .seq,
    ).toBe(111);
  });
});
