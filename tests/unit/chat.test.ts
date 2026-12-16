import { describe, expect, it } from "vitest";
import { RoomChat, chatSendSchema, chatEntries } from "../../shared/chat";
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

describe("chat replies and grouping", () => {
  it("derives reply snapshots from room history and rejects unknown references", () => {
    const chat = new RoomChat();
    const original = chat.accept(input("original"), player, 1000).message;
    const response = chat.accept(
      {
        ...input("reply"),
        replyTo: original.id,
        reply: { nickname: "forged" },
      },
      { ...player, id: "p2" },
      1001,
    ).message;
    expect(response.reply).toEqual({
      id: original.id,
      playerId: player.id,
      nickname: player.nickname,
      content: original.content,
    });
    expect(() =>
      chat.accept({ ...input("bad"), replyTo: "missing" }, player, 1002),
    ).toThrow(/최근 기록/);
  });
  it("groups only consecutive messages within an anchored minute", () => {
    const chat = new RoomChat();
    chat.accept(input("1"), player, 1000);
    chat.accept(input("2"), player, 40000);
    chat.accept(input("3"), player, 61000);
    chat.accept(input("4"), { ...player, id: "p2" }, 62000);
    chat.accept(input("5"), player, 63000);
    expect(chatEntries(chat.history).map((entry) => entry.showMeta)).toEqual([
      true,
      false,
      true,
      true,
      true,
    ]);
  });
});
