import { z } from "zod";

export const EMOJIS = [
  { id: "greeting", label: "인사", file: "01-greeting" },
  { id: "giggle", label: "웃음", file: "02-giggle" },
  { id: "congratulations", label: "축하", file: "03-congratulations" },
  { id: "surprise", label: "놀람", file: "04-surprise" },
  { id: "tears", label: "슬픔", file: "05-tears" },
  { id: "anger", label: "화남", file: "06-anger" },
  { id: "thinking", label: "고민", file: "07-thinking" },
  { id: "good-luck", label: "행운 기원", file: "08-good-luck" },
] as const;
export const emojiIdSchema = z.enum(EMOJIS.map((emoji) => emoji.id));
export type EmojiId = z.infer<typeof emojiIdSchema>;
export const chatContentSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("text"),
    text: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^[^\p{C}]*$/u),
  }),
  z.object({ kind: z.literal("emoji"), emojiId: emojiIdSchema }),
]);
export const chatSendSchema = z.object({
  requestId: z.string().min(1).max(64),
  content: chatContentSchema,
  replyTo: z.string().min(1).max(128).optional(),
});
export const chatMessageSchema = chatSendSchema.extend({
  id: z.string(),
  seq: z.number().int().positive(),
  playerId: z.string(),
  nickname: z.string(),
  sentAt: z.number(),
  reply: z
    .object({
      id: z.string(),
      playerId: z.string(),
      nickname: z.string(),
      content: chatContentSchema,
    })
    .optional(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type ChatContent = z.infer<typeof chatContentSchema>;
export function emojiAsset(id: EmojiId): string {
  return `/emojis/${EMOJIS.find((emoji) => emoji.id === id)!.file}.png`;
}

/** Bounded room history also carries the recent deduplication/rate window. */
export class RoomChat {
  constructor(
    public history: ChatMessage[] = [],
    private seq = 0,
  ) {
    this.seq = Math.max(seq, ...history.map((message) => message.seq));
  }
  accept(
    raw: unknown,
    player: { id: string; nickname: string; connected: boolean },
    now: number,
  ): { message: ChatMessage; duplicate: boolean } {
    if (!player.connected)
      throw new Error("방에 연결된 참가자만 채팅할 수 있습니다.");
    const input = chatSendSchema.safeParse(raw);
    if (!input.success)
      throw new Error("채팅은 1~200자 또는 제공된 이모티콘으로 보내 주세요.");
    const previous = this.history.find(
      (message) =>
        message.playerId === player.id &&
        message.requestId === input.data.requestId,
    );
    if (previous) return { message: previous, duplicate: true };
    if (
      this.history.filter(
        (message) =>
          message.playerId === player.id && now - message.sentAt < 5000,
      ).length >= 5
    )
      throw new Error("채팅은 5초에 5번까지 보낼 수 있습니다.");
    const target = input.data.replyTo
      ? this.history.find((message) => message.id === input.data.replyTo)
      : undefined;
    if (input.data.replyTo && !target)
      throw new Error("답장할 메시지가 최근 기록에 없습니다.");
    const message: ChatMessage = {
      ...input.data,
      id: crypto.randomUUID(),
      seq: ++this.seq,
      playerId: player.id,
      nickname: player.nickname,
      sentAt: now,
      ...(target
        ? {
            reply: {
              id: target.id,
              playerId: target.playerId,
              nickname: target.nickname,
              content: target.content,
            },
          }
        : {}),
    };
    this.history = [...this.history, message].slice(-100);
    return { message, duplicate: false };
  }
}

export function chatEntries(messages: ChatMessage[]) {
  let groupStart = 0;
  return messages.map((message, index) => {
    const previous = messages[index - 1];
    const showMeta =
      !previous ||
      previous.playerId !== message.playerId ||
      previous.nickname !== message.nickname ||
      message.sentAt - groupStart >= 60000;
    if (showMeta) groupStart = message.sentAt;
    return { message, showMeta };
  });
}
export function chatSummary(content: ChatContent): string {
  return content.kind === "text"
    ? content.text
    : `[${EMOJIS.find((emoji) => emoji.id === content.emojiId)?.label ?? "이모티콘"}]`;
}
