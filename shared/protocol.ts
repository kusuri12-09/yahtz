import { z } from "zod";
import { newSpecialState, specialStateSchema } from "./specialRules";
export const MAX_PLAYERS = 8;
export const TURN_SECONDS = [60, 90, 120, 180, 300] as const;
export const roomSettingsSchema = z.object({
  turnSeconds: z.union([
    z.literal(60),
    z.literal(90),
    z.literal(120),
    z.literal(180),
    z.literal(300),
  ]),
  maxPlayers: z.number().int().min(2).max(MAX_PLAYERS),
  specialRules: z.boolean().default(false),
  specialChance: z
    .union([z.literal(1), z.literal(0.3), z.literal(0.5), z.literal(0.7)])
    .default(1),
});

export const nicknameSchema = z
  .string()
  .trim()
  .max(20)
  .regex(/^[^\p{C}]*$/u);
const dieId = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
const dieValue = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);
const scores = z
  .array(z.number().finite().min(0).max(1000).nullable())
  .length(12);
export const commandSchema = z.intersection(
  z.object({ requestId: z.string().min(1).max(64) }),
  z.discriminatedUnion("type", [
    z.object({ type: z.literal("ready"), ready: z.boolean() }),
    z.object({ type: z.literal("start") }),
    z.object({ type: z.literal("nickname"), nickname: nicknameSchema.min(1) }),
    z.object({ type: z.literal("rematch") }),
    z.object({ type: z.literal("settings"), settings: roomSettingsSchema }),
    z.object({ type: z.literal("kick"), playerId: z.string().min(1).max(128) }),
    z.object({
      type: z.literal("specialSelect"),
      action: z.enum(["delegate", "borrow"]),
      playerId: z.string().min(1).max(128),
      turnId: z.number().int(),
      rollId: z.number().int(),
    }),
    z.object({
      type: z.literal("specialRoll"),
      ids: z.array(dieId).min(1).max(5),
      turnId: z.number().int(),
      rollId: z.number().int(),
    }),
    z.object({
      type: z.literal("borrowTake"),
      picks: z
        .array(
          z.object({ source: dieId, target: dieId, slot: dieId.optional() }),
        )
        .max(5),
      turnId: z.number().int(),
      rollId: z.number().int(),
    }),
    z.object({
      type: z.literal("roll"),
      turnId: z.number().int().nonnegative(),
      rollId: z.number().int().nonnegative(),
    }),
    z.object({
      type: z.literal("hold"),
      turnId: z.number().int().nonnegative(),
      rollId: z.number().int().nonnegative(),
      id: dieId,
      held: z.boolean(),
      slot: z.number().int().min(0).max(4).optional(),
    }),
    z.object({
      type: z.literal("sort"),
      turnId: z.number().int().nonnegative(),
      rollId: z.number().int().nonnegative(),
    }),
    z.object({
      type: z.literal("holdAll"),
      turnId: z.number().int().nonnegative(),
      rollId: z.number().int().nonnegative(),
    }),
    z.object({
      type: z.literal("score"),
      turnId: z.number().int().nonnegative(),
      rollId: z.number().int().nonnegative(),
      category: z.number().int().min(0).max(11),
    }),
    z.object({
      type: z.literal("move"),
      turnId: z.number().int().nonnegative(),
      rollId: z.number().int().nonnegative(),
      id: dieId,
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
    }),
  ]),
);
export type Command = z.infer<typeof commandSchema>;
type StripRequest<T> = T extends unknown ? Omit<T, "requestId"> : never;
export type CommandInput = StripRequest<Command>;

export const snapshotSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  phase: z.enum(["waiting", "playing", "finished"]),
  hostId: z.string(),
  settings: roomSettingsSchema.default({
    turnSeconds: 90,
    maxPlayers: 8,
    specialRules: false,
    specialChance: 1,
  }),
  special: specialStateSchema.default(newSpecialState),
  players: z
    .array(
      z.object({
        id: z.string(),
        nickname: z.string().max(20),
        seat: z
          .number()
          .int()
          .min(0)
          .max(MAX_PLAYERS - 1),
        ready: z.boolean(),
        connected: z.boolean(),
        forfeited: z.boolean(),
        scores,
        adjustment: z.number().finite().default(0),
        lastCategory: z.number().int().min(-1).max(11),
      }),
    )
    .max(MAX_PLAYERS),
  activeId: z.string(),
  turnId: z.number().int(),
  rollId: z.number().int(),
  dice: z.array(dieValue).length(5),
  held: z.array(z.boolean()).length(5),
  rackSlots: z.array(dieId.nullable()).length(5),
  rolls: z.number().int().min(0).max(3),
  positions: z
    .array(
      z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
    )
    .length(5),
  roll: z
    .object({
      id: z.number().int(),
      startsAt: z.number(),
      endsAt: z.number(),
      dice: z.array(dieValue).length(5),
      held: z.array(z.boolean()).length(5),
    })
    .nullable(),
  deadline: z.number(),
  turnAdvanceAt: z.number().default(0),
  serverTime: z.number(),
  ranking: z
    .array(
      z.object({
        playerId: z.string(),
        rank: z.number().int(),
        total: z.number(),
        forfeited: z.boolean(),
      }),
    )
    .max(MAX_PLAYERS),
});
export type RoomSnapshot = z.infer<typeof snapshotSchema>;
export type Player = RoomSnapshot["players"][number];
export const RANDOM_NICKNAMES = [
  "느긋한수달",
  "행운의고래",
  "구르는감자",
  "졸린펭귄",
  "반짝이는여우",
  "용감한오리",
  "산책하는곰",
  "춤추는고양이",
  "웃는돌고래",
  "빠른토끼",
  "노란병아리",
  "파란해파리",
] as const;
