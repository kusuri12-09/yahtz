import { snapshotSchema } from "../../shared/protocol";
import type { OnlineRoom } from "./roomTransport";
import { checkRoomResponse } from "./problems";

export class WorkersRoom implements OnlineRoom {
  sessionId = "";
  reconnectionToken = "";
  state = { snapshot: "" };
  private socket: WebSocket | null = null;
  private stopped = false;
  private retryStart = 0;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private readonly states = new Set<(state: { snapshot: string }) => void>();
  private readonly messages = new Map<
    string,
    Set<(message: unknown) => void>
  >();
  private readonly drops = new Set<() => void>();
  private readonly reconnects = new Set<() => void>();
  private readonly leaves = new Set<(code: number) => void>();
  private readonly errors = new Set<(code: number, message?: string) => void>();
  private constructor(
    public roomId: string,
    private readonly endpoint: string,
    private readonly nickname: string,
  ) {}

  static async join(
    endpoint: string,
    code: string,
    nickname: string,
    token?: string,
  ): Promise<WorkersRoom> {
    const room = new WorkersRoom(code, endpoint, nickname);
    if (token) room.reconnectionToken = token;
    await room.connect();
    return room;
  }
  private connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const url = new URL(
        `/api/${this.roomId.length === 64 ? "sessions" : "rooms"}/${this.roomId}/connect`,
        this.endpoint,
      );
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url);
      this.socket = socket;
      let welcomed = false,
        settled = false;
      const timeout = setTimeout(() => {
        socket.close();
        if (!settled) {
          settled = true;
          reject(new Error("연결 시간이 초과되었습니다."));
        }
      }, 10000);
      const fail = (message: string) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(new Error(message));
        }
      };
      socket.onopen = () =>
        socket.send(
          JSON.stringify({
            type: "hello",
            nickname: this.nickname,
            ...(this.reconnectionToken
              ? { token: this.reconnectionToken.split(":").at(-1) }
              : {}),
          }),
        );
      socket.onmessage = (event) => {
        if (event.data === "pong") return;
        try {
          const raw: unknown = JSON.parse(String(event.data));
          if (typeof raw !== "object" || raw === null || !("type" in raw))
            return;
          if (
            raw.type === "welcome" &&
            "sessionId" in raw &&
            typeof raw.sessionId === "string" &&
            "token" in raw &&
            typeof raw.token === "string" &&
            "snapshot" in raw
          ) {
            const snapshot = snapshotSchema.parse(raw.snapshot);
            const isReconnect = this.sessionId !== "";
            if ("roomId" in raw && typeof raw.roomId === "string")
              this.roomId = raw.roomId;
            this.sessionId = raw.sessionId;
            this.reconnectionToken = `${this.roomId}:${raw.token}`;
            this.state = { snapshot: JSON.stringify(snapshot) };
            welcomed = true;
            settled = true;
            clearTimeout(timeout);
            this.retryStart = 0;
            this.attempt = 0;
            this.states.forEach((callback) => callback(this.state));
            if (isReconnect) this.reconnects.forEach((callback) => callback());
            clearInterval(this.heartbeat);
            this.heartbeat = setInterval(() => {
              if (socket.readyState === WebSocket.OPEN) socket.send("ping");
            }, 25000);
            resolve();
          } else if (
            (raw.type === "chat:message" ||
              raw.type === "chat:history" ||
              raw.type === "chat:problem") &&
            "payload" in raw
          ) {
            this.messages
              .get(raw.type)
              ?.forEach((callback) => callback(raw.payload));
          } else if (raw.type === "state" && "snapshot" in raw) {
            this.state = {
              snapshot: JSON.stringify(snapshotSchema.parse(raw.snapshot)),
            };
            this.states.forEach((callback) => callback(this.state));
          } else if (
            (raw.type === "problem" || raw.type === "rejected") &&
            "message" in raw &&
            typeof raw.message === "string"
          ) {
            if (raw.type === "rejected") fail(raw.message);
            else
              this.messages
                .get("problem")
                ?.forEach((callback) => callback(raw.message));
          }
        } catch {
          this.errors.forEach((callback) =>
            callback(4002, "서버 응답을 읽을 수 없습니다."),
          );
          fail("서버 응답을 읽을 수 없습니다.");
          socket.close();
        }
      };
      socket.onerror = () =>
        fail(
          "네트워크 오류: 게임 서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.",
        );
      socket.onclose = (event) => {
        clearTimeout(timeout);
        clearInterval(this.heartbeat);
        if (!welcomed) {
          fail(
            "방 연결이 종료되어 입장하지 못했습니다. 방이 종료되었거나 서버에 연결할 수 없는 상태입니다. 초대 코드와 인터넷 연결을 확인해 주세요.",
          );
          return;
        }
        if (this.stopped) return;
        if (event.code === 4005) {
          this.stopped = true;
          this.leaves.forEach((callback) => callback(4005));
          return;
        }
        this.drops.forEach((callback) => callback());
        this.retryStart ||= Date.now();
        this.retry();
      };
    });
  }
  private retry(): void {
    if (this.stopped) return;
    if (Date.now() - this.retryStart >= 60000) {
      this.stopped = true;
      this.leaves.forEach((callback) => callback(1006));
      return;
    }
    this.timer = setTimeout(
      () => {
        void this.connect().catch(() => this.retry());
      },
      Math.min(3000, 300 * 2 ** this.attempt++),
    );
  }
  onStateChange(callback: (state: { snapshot: string }) => void): void {
    this.states.add(callback);
  }
  onMessage(
    type: "problem" | "chat:message" | "chat:history" | "chat:problem",
    callback: (message: unknown) => void,
  ): void {
    const listeners = this.messages.get(type) ?? new Set();
    listeners.add(callback);
    this.messages.set(type, listeners);
  }
  onDrop(callback: () => void): void {
    this.drops.add(callback);
  }
  onReconnect(callback: () => void): void {
    this.reconnects.add(callback);
  }
  onLeave(callback: (code: number) => void): void {
    this.leaves.add(callback);
  }
  onError(callback: (code: number, message?: string) => void): void {
    this.errors.add(callback);
  }
  send(type: "command" | "chat:send" | "chat:sync", payload: unknown): void {
    if (this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(
        JSON.stringify(type === "command" ? payload : { type, payload }),
      );
  }
  async leave(consented = true): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    clearInterval(this.heartbeat);
    if (consented && this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify({ type: "leave" }));
    this.socket?.close(1000);
    this.leaves.forEach((callback) => callback(1000));
  }
  removeAllListeners(): void {
    this.states.clear();
    this.messages.clear();
    this.drops.clear();
    this.reconnects.clear();
    this.leaves.clear();
    this.errors.clear();
  }
}

export class WorkersClient {
  constructor(private readonly endpoint: string) {}
  async create(
    _name: string,
    options: { nickname: string },
  ): Promise<OnlineRoom> {
    const response = await fetch(new URL("/api/rooms", this.endpoint), {
      method: "POST",
    });
    await checkRoomResponse(response);
    const result: unknown = await response.json();
    if (
      typeof result !== "object" ||
      result === null ||
      !("code" in result) ||
      typeof result.code !== "string"
    )
      throw new Error("잘못된 입장 코드입니다.");
    return this.joinById(result.code, options);
  }
  joinById(code: string, options: { nickname: string }): Promise<OnlineRoom> {
    return WorkersRoom.join(this.endpoint, code, options.nickname);
  }
  reconnect(token: string): Promise<OnlineRoom> {
    const [code, session] = token.split(":");
    if (!code || !session)
      return Promise.reject(new Error("재접속 정보가 없습니다."));
    return WorkersRoom.join(this.endpoint, code, "", session);
  }
}
