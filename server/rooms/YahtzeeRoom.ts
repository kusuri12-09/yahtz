import { randomInt } from "node:crypto";
import { Room } from "@colyseus/core";
import type { Client } from "@colyseus/core";
import { schema, t } from "@colyseus/schema";
import {
  commandSchema,
  MAX_PLAYERS,
  nicknameSchema,
} from "../../shared/protocol";
import type { DieValue } from "../../shared/game";
import { Match } from "../match";

export const RoomState = schema({ snapshot: t.string() });
export type RoomState = InstanceType<typeof RoomState>;
const codes = new Set<string>();

export class YahtzeeRoom extends Room<{ state: RoomState }> {
  override maxClients = MAX_PLAYERS;
  override state = new RoomState();
  private match!: Match;
  private readonly rates = new Map<string, { start: number; count: number }>();
  override onCreate(): void {
    let code: string;
    do {
      code = String(randomInt(100000, 1000000));
    } while (codes.has(code));
    codes.add(code);
    this.roomId = code;
    this.match = new Match(code, () => randomInt(1, 7) as DieValue);
    this.patchRate = 30;
    this.onMessage("command", (client, raw: unknown) => {
      const now = Date.now(),
        rate = this.rates.get(client.sessionId) ?? { start: now, count: 0 };
      if (now - rate.start > 1000) {
        rate.start = now;
        rate.count = 0;
      }
      this.rates.set(client.sessionId, rate);
      if (++rate.count > 30) {
        client.send("problem", "입력이 너무 빠릅니다.");
        return;
      }
      const parsed = commandSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("problem", "잘못된 요청입니다.");
        return;
      }
      try {
        this.match.command(client.sessionId, parsed.data, now);
        this.publish();
      } catch (error: unknown) {
        client.send(
          "problem",
          error instanceof Error ? error.message : "요청을 처리할 수 없습니다.",
        );
      }
    });
    this.clock.setInterval(() => {
      if (this.match.tick(Date.now())) this.publish();
    }, 100);
    this.publish();
  }
  private publish(): void {
    // A bounded room snapshot keeps protocol/versioning independent of Schema classes.
    this.state.snapshot = JSON.stringify(this.match.snapshot(Date.now()));
    if (this.match.state.phase === "waiting") {
      if (this.locked && this.match.state.players.length < MAX_PLAYERS)
        void this.unlock();
    } else if (!this.locked) void this.lock();
  }
  override onJoin(client: Client, options: unknown): void {
    const input =
      typeof options === "object" && options !== null && "nickname" in options
        ? options.nickname
        : "";
    const nickname = nicknameSchema.safeParse(input);
    if (!nickname.success)
      throw new Error("닉네임은 제어 문자 없이 20자 이내로 입력해 주세요.");
    this.match.join(client.sessionId, nickname.data, Math.random());
    this.publish();
  }
  override onDrop(client: Client): void {
    this.match.connected(client.sessionId, false, Date.now());
    this.allowReconnection(client, 60);
    this.publish();
  }
  override onReconnect(client: Client): void {
    this.match.connected(client.sessionId, true, Date.now());
    this.publish();
  }
  override onLeave(client: Client): void {
    this.rates.delete(client.sessionId);
    if (
      this.match.state.players.some((player) => player.id === client.sessionId)
    )
      this.match.leave(client.sessionId, Date.now());
    this.publish();
  }
  override onDispose(): void {
    codes.delete(this.roomId);
  }
}
