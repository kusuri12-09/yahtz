import { RoomChat } from "../shared/chat";
import type { ChatMessage } from "../shared/chat";
import { DurableObject } from "cloudflare:workers";
import { z } from "zod";
import { Match } from "../server/match";
import type { PersistedMatch } from "../server/match";
import type { DieValue } from "../shared/game";
import { commandSchema, nicknameSchema } from "../shared/protocol";

interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<GameRoom>;
}
interface Session {
  id: string;
  token: string;
  expiresAt: number;
}
interface SavedRoom {
  chat?: ChatMessage[];
  match: PersistedMatch;
  sessions: Session[];
  updatedAt: number;
}
interface Attachment {
  id: string | null;
  entryCode: string | null;
  joinedAt: number;
  rateStart: number;
  count: number;
}
const helloSchema = z.object({
  type: z.literal("hello"),
  nickname: nicknameSchema.default(""),
  token: z.string().max(100).optional(),
});
const randomDie = (): DieValue => {
  const values = new Uint32Array(1);
  // Rejection sampling avoids modulo bias for six possible results.
  do {
    crypto.getRandomValues(values);
  } while ((values[0] ?? 0) >= 4_294_967_292);
  return (((values[0] ?? 0) % 6) + 1) as DieValue;
};
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
const sameOrigin = (request: Request) =>
  !request.headers.get("Origin") ||
  request.headers.get("Origin") === new URL(request.url).origin;
const directory = (env: Env) =>
  env.ROOMS.get(env.ROOMS.idFromName("room-code-directory"));
async function allocateCode(env: Env, target: string): Promise<string> {
  const response = await directory(env).fetch(
    new Request(`https://directory/allocate?target=${target}`, {
      method: "POST",
    }),
  );
  if (!response.ok) throw new Error("방 코드를 만들 수 없습니다.");
  return ((await response.json()) as { code: string }).code;
}
async function releaseCode(
  env: Env,
  code: string,
  target: string,
): Promise<void> {
  await directory(env).fetch(
    new Request(`https://directory/release?code=${code}&target=${target}`, {
      method: "POST",
    }),
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health" || url.pathname === "/api/health")
      return json({ ok: true, transport: "workers" });
    if (url.pathname.startsWith("/api/")) {
      if (!sameOrigin(request))
        return json({ error: "허용되지 않은 출처입니다." }, 403);
      if (url.pathname === "/api/rooms" && request.method === "POST") {
        const id = env.ROOMS.newUniqueId();
        const code = await allocateCode(env, id.toString());
        const room = env.ROOMS.get(id);
        const response = await room.fetch(
          new Request(`https://room/init?code=${code}`, { method: "POST" }),
        );
        if (response.ok) return json({ code }, 201);
        await releaseCode(env, code, id.toString());
        return json(
          { error: "방을 만들 수 없습니다. 다시 시도해 주세요." },
          503,
        );
      }
      const code = /^\/api\/rooms\/(\d{6})\/connect$/.exec(url.pathname)?.[1];
      if (
        code &&
        request.headers.get("Upgrade")?.toLowerCase() === "websocket"
      ) {
        const resolved = await directory(env).fetch(
          new Request(`https://directory/resolve?code=${code}`),
        );
        // Rooms created before the code directory used their code as the DO name.
        if (!resolved.ok)
          return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
        const { target } = (await resolved.json()) as { target: string };
        return env.ROOMS.get(env.ROOMS.idFromString(target)).fetch(request);
      }
      const sessionRoom = /^\/api\/sessions\/([a-f0-9]{64})\/connect$/.exec(
        url.pathname,
      )?.[1];
      if (
        sessionRoom &&
        request.headers.get("Upgrade")?.toLowerCase() === "websocket"
      )
        return env.ROOMS.get(env.ROOMS.idFromString(sessionRoom)).fetch(
          request,
        );
      return json({ error: "요청을 찾을 수 없습니다." }, 404);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

export class GameRoom extends DurableObject<Env> {
  private match: Match | null = null;
  private sessions: Session[] = [];
  private chat = new RoomChat();
  private updatedAt = Date.now();
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<SavedRoom>("room");
      if (saved) {
        this.match = Match.restore(saved.match, randomDie);
        this.sessions = saved.sessions;
        this.chat = new RoomChat(saved.chat ?? []);
        this.updatedAt = saved.updatedAt;
      }
    });
  }
  private attachment(socket: WebSocket): Attachment {
    return socket.deserializeAttachment() as Attachment;
  }
  private send(socket: WebSocket, message: unknown): void {
    try {
      socket.send(JSON.stringify(message));
    } catch {
      /* Close events handle disconnected sessions. */
    }
  }
  private async save(): Promise<void> {
    if (!this.match) return;
    this.updatedAt = Date.now();
    await this.ctx.storage.put("room", {
      match: this.match.persist(),
      sessions: this.sessions,
      chat: this.chat.history,
      updatedAt: this.updatedAt,
    } satisfies SavedRoom);
    const times = this.sessions
      .filter((session) => session.expiresAt > 0)
      .map((session) => session.expiresAt);
    if (this.match.state.phase === "playing")
      times.push(this.match.nextDeadline(Date.now()));
    for (const socket of this.ctx.getWebSockets()) {
      const a = this.attachment(socket);
      if (a.id === null) times.push(a.joinedAt + 10000);
    }
    if (!this.ctx.getWebSockets().length && !this.sessions.length)
      times.push(this.updatedAt + 600000);
    if (times.length)
      await this.ctx.storage.setAlarm(
        Math.max(Date.now() + 20, Math.min(...times)),
      );
    else await this.ctx.storage.deleteAlarm();
  }
  private broadcast(): void {
    if (!this.match) return;
    const snapshot = this.match.snapshot(Date.now());
    for (const socket of this.ctx.getWebSockets())
      if (this.attachment(socket).id !== null)
        this.send(socket, { type: "state", snapshot });
  }
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (this.ctx.id.equals(this.env.ROOMS.idFromName("room-code-directory"))) {
      const target = url.searchParams.get("target") ?? "";
      const code = url.searchParams.get("code") ?? "";
      if (
        url.pathname === "/allocate" &&
        request.method === "POST" &&
        /^[a-f0-9]{64}$/.test(target)
      ) {
        return this.ctx.blockConcurrencyWhile(async () => {
          for (let attempt = 0; attempt < 32; attempt++) {
            const candidate = String(
              100000 +
                ((crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) % 900000),
            );
            if (await this.ctx.storage.get(`code:${candidate}`)) continue;
            await this.ctx.storage.put(`code:${candidate}`, target);
            return json({ code: candidate });
          }
          return json({ error: "방 코드가 부족합니다." }, 503);
        });
      }
      if (/^\d{6}$/.test(code)) {
        const current = await this.ctx.storage.get<string>(`code:${code}`);
        if (url.pathname === "/resolve")
          return current ? json({ target: current }) : json({}, 404);
        if (
          url.pathname === "/release" &&
          request.method === "POST" &&
          current === target
        ) {
          await this.ctx.storage.delete(`code:${code}`);
          return json({ ok: true });
        }
      }
      return json({}, 404);
    }
    if (url.pathname === "/init" && request.method === "POST") {
      if (this.match) return json({ error: "이미 사용 중인 코드입니다." }, 409);
      const code = url.searchParams.get("code") ?? "";
      if (!/^\d{6}$/.test(code))
        return json({ error: "잘못된 코드입니다." }, 400);
      this.match = new Match(code, randomDie);
      await this.save();
      return json({ code });
    }
    if (!this.match) return json({ error: "방을 찾을 수 없습니다." }, 404);
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return json({ error: "WebSocket 연결이 필요합니다." }, 426);
    if (this.ctx.getWebSockets().length >= 16)
      return json({ error: "연결이 너무 많습니다." }, 429);
    const pair = new WebSocketPair();
    const client = pair[0],
      server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      id: null,
      entryCode:
        /^\/api\/rooms\/(\d{6})\/connect$/.exec(url.pathname)?.[1] ?? null,
      joinedAt: Date.now(),
      rateStart: Date.now(),
      count: 0,
    } satisfies Attachment);
    await this.save();
    return new Response(null, { status: 101, webSocket: client });
  }
  override async webSocketMessage(
    socket: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    if (!this.match) {
      socket.close(4004, "방을 찾을 수 없습니다.");
      return;
    }
    if (typeof message !== "string" || message.length > 4096) {
      socket.close(4002, "잘못된 메시지입니다.");
      return;
    }
    const a = this.attachment(socket),
      now = Date.now();
    if (now - a.rateStart >= 1000) {
      a.rateStart = now;
      a.count = 0;
    }
    if (++a.count > 30) {
      socket.serializeAttachment(a);
      this.send(socket, { type: "problem", message: "입력이 너무 빠릅니다." });
      return;
    }
    socket.serializeAttachment(a);
    let raw: unknown;
    try {
      raw = JSON.parse(message) as unknown;
    } catch {
      this.send(socket, { type: "problem", message: "잘못된 요청입니다." });
      return;
    }
    if (
      a.id &&
      typeof raw === "object" &&
      raw !== null &&
      "type" in raw &&
      (raw.type === "chat:send" || raw.type === "chat:sync")
    ) {
      const player = this.match.state.players.find((p) => p.id === a.id);
      if (!player || !player.connected) return;
      if (raw.type === "chat:sync") {
        this.send(socket, { type: "chat:history", payload: this.chat.history });
        return;
      }
      try {
        const result = this.chat.accept(
          "payload" in raw ? raw.payload : null,
          player,
          now,
        );
        await this.save();
        if (result.duplicate)
          this.send(socket, { type: "chat:message", payload: result.message });
        else
          for (const target of this.ctx.getWebSockets()) {
            if (this.attachment(target).id !== null)
              this.send(target, {
                type: "chat:message",
                payload: result.message,
              });
          }
      } catch (error) {
        this.send(socket, {
          type: "chat:problem",
          payload:
            error instanceof Error
              ? error.message
              : "채팅 전송에 실패했습니다.",
        });
      }
      return;
    }
    try {
      if (a.id === null) {
        const hello = helloSchema.parse(raw);
        if (!hello.token && a.entryCode !== this.match.state.code)
          throw new Error("사용할 수 없는 입장 코드입니다.");
        let session: Session;
        if (hello.token) {
          const existing = this.sessions.find(
            (value) =>
              value.token === hello.token &&
              (!value.expiresAt || value.expiresAt > now),
          );
          if (!existing) throw new Error("재접속 시간이 만료되었습니다.");
          session = existing;
          for (const old of this.ctx.getWebSockets()) {
            if (old !== socket && this.attachment(old).id === session.id) {
              old.serializeAttachment({ ...this.attachment(old), id: null });
              old.close(4001, "다른 연결로 복구되었습니다.");
            }
          }
          session.token = crypto.randomUUID();
          session.expiresAt = 0;
          this.match.connected(session.id, true, now);
        } else {
          session = {
            id: crypto.randomUUID(),
            token: crypto.randomUUID(),
            expiresAt: 0,
          };
          this.match.join(session.id, hello.nickname, Math.random());
          this.sessions.push(session);
        }
        a.id = session.id;
        socket.serializeAttachment(a);
        await this.save();
        this.send(socket, {
          type: "welcome",
          sessionId: session.id,
          token: session.token,
          roomId: this.ctx.id.toString(),
          code: this.match.state.code,
          snapshot: this.match.snapshot(now),
        });
      } else if (
        typeof raw === "object" &&
        raw !== null &&
        "type" in raw &&
        raw.type === "leave"
      ) {
        this.sessions = this.sessions.filter((session) => session.id !== a.id);
        this.match.leave(a.id, now);
        a.id = null;
        socket.serializeAttachment(a);
        await this.save();
        this.broadcast();
        socket.close(1000, "방에서 나갔습니다.");
        return;
      } else {
        const command = commandSchema.parse(raw);
        const previousPhase = this.match.state.phase;
        const beforeRematch =
          command.type === "rematch" ? this.match.persist() : null;
        this.match.command(a.id, command, now);
        if (command.type === "kick") {
          this.sessions = this.sessions.filter(
            (session) => session.id !== command.playerId,
          );
          for (const target of this.ctx.getWebSockets()) {
            const info = this.attachment(target);
            if (info.id !== command.playerId) continue;
            this.send(target, {
              type: "problem",
              message:
                "방장에 의해 내보내졌습니다. 코드로 다시 입장할 수 있습니다.",
            });
            target.serializeAttachment({ ...info, id: null });
            target.close(4005, "방장에 의해 내보내졌습니다.");
          }
        }
        if (
          command.type === "rematch" &&
          previousPhase === "finished" &&
          this.match.state.phase === "waiting"
        ) {
          this.sessions = this.sessions.filter((session) =>
            this.match?.state.players.some(
              (player) => player.id === session.id,
            ),
          );
          const old = this.match.state.code;
          try {
            this.match.state.code = await allocateCode(
              this.env,
              this.ctx.id.toString(),
            );
          } catch (error) {
            if (beforeRematch)
              this.match = Match.restore(beforeRematch, randomDie);
            throw error;
          }
          await this.save();
          await releaseCode(this.env, old, this.ctx.id.toString());
        }
        await this.save();
      }
      this.broadcast();
    } catch (error: unknown) {
      const message =
        error instanceof z.ZodError
          ? "잘못된 요청입니다."
          : error instanceof Error
            ? error.message
            : "요청에 실패했습니다.";
      this.send(socket, {
        type: a.id === null ? "rejected" : "problem",
        message,
      });
      if (a.id === null) socket.close(4003, "입장할 수 없습니다.");
    }
  }
  override async webSocketClose(socket: WebSocket): Promise<void> {
    const a = this.attachment(socket);
    if (a.id && this.match) {
      const session = this.sessions.find((value) => value.id === a.id);
      if (session) {
        session.expiresAt = Date.now() + 60000;
        this.match.connected(a.id, false, Date.now());
      }
    }
    await this.save();
    this.broadcast();
  }
  override async webSocketError(socket: WebSocket): Promise<void> {
    await this.webSocketClose(socket);
  }
  override async alarm(): Promise<void> {
    if (!this.match) return;
    const now = Date.now();
    if (
      !this.sessions.length &&
      !this.ctx.getWebSockets().length &&
      now - this.updatedAt >= 599000
    ) {
      await releaseCode(
        this.env,
        this.match.state.code,
        this.ctx.id.toString(),
      );
      this.match = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    for (const socket of this.ctx.getWebSockets()) {
      const a = this.attachment(socket);
      if (a.id === null && now - a.joinedAt >= 10000)
        socket.close(4002, "입장 시간이 만료되었습니다.");
    }
    for (const session of this.sessions.filter(
      (value) => value.expiresAt && value.expiresAt <= now,
    )) {
      this.match.leave(session.id, now);
      this.sessions = this.sessions.filter((value) => value.id !== session.id);
    }
    this.match.tick(now);
    await this.save();
    this.broadcast();
  }
}
