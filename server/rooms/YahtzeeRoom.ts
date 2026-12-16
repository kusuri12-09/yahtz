import { RoomChat } from "../../shared/chat";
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
export const roomCodes = new Map<string, string>();

export class YahtzeeRoom extends Room<{ state: RoomState }> {
  override maxClients = MAX_PLAYERS;
  override state = new RoomState();
  private match!: Match;
  private chat = new RoomChat();
  private readonly rates = new Map<string, { start: number; count: number }>();
  private allocateCode(): string {
    let code: string;
    do {
      code = String(randomInt(100000, 1000000));
    } while (roomCodes.has(code) || code === this.match?.state.code);
    roomCodes.set(code, this.roomId);
    return code;
  }
  override onCreate(): void {
    let code: string;
    do {
      code = String(randomInt(100000, 1000000));
    } while (roomCodes.has(code));
    roomCodes.set(code, this.roomId);
    this.match = new Match(code, () => randomInt(1, 7) as DieValue);
    this.patchRate = 30;
    this.onMessage("chat:sync", (client) => {
      if (this.match.state.players.some((p) => p.id === client.sessionId))
        client.send("chat:history", this.chat.history);
    });
    this.onMessage("chat:send", (client, raw: unknown) => {
      try {
        const player = this.match.state.players.find(
          (p) => p.id === client.sessionId,
        );
        if (!player) throw new Error("방 참가자가 아닙니다.");
        const result = this.chat.accept(raw, player, Date.now());
        if (result.duplicate) client.send("chat:message", result.message);
        else this.broadcast("chat:message", result.message);
      } catch (error) {
        client.send(
          "chat:problem",
          error instanceof Error ? error.message : "채팅 전송에 실패했습니다.",
        );
      }
    });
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
        const previousPhase = this.match.state.phase;
        this.match.command(client.sessionId, parsed.data, now);
        if (parsed.data.type === "settings")
          this.maxClients = this.match.state.settings.maxPlayers;
        if (parsed.data.type === "kick") {
          const targetId = parsed.data.playerId;
          const target = this.clients.find(
            (value) => value.sessionId === targetId,
          );
          target?.send(
            "problem",
            "방장에 의해 내보내졌습니다. 코드로 다시 입장할 수 있습니다.",
          );
          void target?.leave(4005);
        }
        if (
          parsed.data.type === "rematch" &&
          previousPhase === "finished" &&
          this.match.state.phase === "waiting"
        ) {
          const old = this.match.state.code;
          this.match.state.code = this.allocateCode();
          roomCodes.delete(old);
        }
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
      if (
        this.locked &&
        this.match.state.players.length < this.match.state.settings.maxPlayers
      )
        void this.unlock();
    } else if (!this.locked) void this.lock();
  }
  override onJoin(client: Client, options: unknown): void {
    if (
      this.match.state.players.length > 0 &&
      (typeof options !== "object" ||
        options === null ||
        !("code" in options) ||
        options.code !== this.match.state.code)
    )
      throw new Error("사용할 수 없는 입장 코드입니다.");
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
    if (
      !this.match.state.players.some((value) => value.id === client.sessionId)
    )
      return;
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
    roomCodes.delete(this.match.state.code);
  }
}
