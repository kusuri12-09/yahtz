import { chatMessageSchema, chatSendSchema } from "../../shared/chat";
import type { ChatMessage, ChatContent } from "../../shared/chat";
import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { Client } from "@colyseus/sdk";
import type { OnlineRoom } from "../network/roomTransport";
import { WorkersClient } from "../network/workersRoom";
import { checkRoomResponse, connectionProblem } from "../network/problems";
import { snapshotSchema } from "../../shared/protocol";
import type { CommandInput, RoomSnapshot } from "../../shared/protocol";
import {
  canManageDice,
  canRollFor,
  canRecord,
} from "../../shared/specialRules";

const TOKEN_KEY = "yacht-online-session";
function storeSession(value: { token: string; code: string } | null): void {
  try {
    if (value) sessionStorage.setItem(TOKEN_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* Rejoining by code remains available. */
  }
}
export function useOnlineGame() {
  const messages = ref<ChatMessage[]>([]);
  const liveMessages = ref<ChatMessage[]>([]);
  const chatProblem = ref("");
  const reactions = ref<Record<string, ChatMessage>>({});
  function receiveChat(raw: unknown, live = false): void {
    const parsed = chatMessageSchema.safeParse(raw);
    if (!parsed.success || messages.value.some((m) => m.id === parsed.data.id))
      return;
    const message = parsed.data;
    if (live) liveMessages.value = [...liveMessages.value, message].slice(-5);
    messages.value = [...messages.value, message]
      .sort((a, b) => a.seq - b.seq)
      .slice(-100);
    if (
      live &&
      message.content.kind === "emoji" &&
      Date.now() - offset.value - message.sentAt < 4000
    )
      reactions.value = { ...reactions.value, [message.playerId]: message };
  }
  const snapshot = shallowRef<RoomSnapshot | null>(null);
  const sessionId = ref("");
  const status = ref<"offline" | "connecting" | "connected" | "reconnecting">(
    "offline",
  );
  const problem = ref("");
  const now = ref(Date.now());
  const offset = ref(0);
  let room: OnlineRoom | null = null;
  let ticker: ReturnType<typeof setInterval> | undefined;
  let disposed = false;
  const endpoint =
    import.meta.env.VITE_SERVER_URL ||
    (import.meta.env.DEV
      ? `${location.protocol}//${location.hostname}:2567`
      : location.origin);
  const workers = import.meta.env.VITE_TRANSPORT === "workers";
  const client = new Client(endpoint);
  const workersClient = new WorkersClient(
    import.meta.env.VITE_SERVER_URL || location.origin,
  );
  const serverNow = computed(() => now.value - offset.value);
  const me = computed(() =>
    snapshot.value?.players.find((player) => player.id === sessionId.value),
  );
  const activePlayer = computed(() =>
    snapshot.value?.players.find(
      (player) => player.id === snapshot.value?.activeId,
    ),
  );
  const busy = computed(
    () =>
      snapshot.value?.phase === "playing" &&
      !!snapshot.value.roll &&
      serverNow.value < snapshot.value.roll.endsAt,
  );
  const withinDeadline = computed(() => {
    const state = snapshot.value;
    if (!state || state.turnAdvanceAt) return false;
    const deadline = Math.max(
      state.deadline,
      state.special.turn.step !== "normal" ? state.special.turn.deadline : 0,
    );
    return serverNow.value < deadline;
  });
  const canAct = computed(
    () =>
      status.value === "connected" &&
      snapshot.value?.phase === "playing" &&
      withinDeadline.value &&
      canManageDice(snapshot.value, sessionId.value) &&
      !busy.value,
  );
  const isHost = computed(() => snapshot.value?.hostId === sessionId.value);
  const canRoll = computed(
    () =>
      status.value === "connected" &&
      !!snapshot.value &&
      !busy.value &&
      withinDeadline.value &&
      canRollFor(snapshot.value, sessionId.value),
  );
  const canScore = computed(
    () =>
      status.value === "connected" &&
      !!snapshot.value &&
      !busy.value &&
      withinDeadline.value &&
      canRecord(snapshot.value, sessionId.value),
  );
  const remaining = computed(() =>
    snapshot.value?.phase === "playing"
      ? Math.max(
          0,
          Math.ceil((snapshot.value.deadline - serverNow.value) / 1000),
        )
      : 0,
  );

  function saveToken(): void {
    if (room)
      storeSession({
        token: room.reconnectionToken,
        code: snapshot.value?.code ?? room.roomId,
      });
  }
  function bind(joined: OnlineRoom): void {
    if (disposed) {
      void joined.leave();
      return;
    }
    messages.value = [];
    liveMessages.value = [];
    reactions.value = {};
    chatProblem.value = "";
    room = joined;
    sessionId.value = joined.sessionId;
    status.value = "connected";
    saveToken();
    const receive = (state: { snapshot: string }) => {
      if (room !== joined || disposed || !state.snapshot) return;
      try {
        const parsed = snapshotSchema.parse(
          JSON.parse(state.snapshot) as unknown,
        );
        offset.value = Date.now() - parsed.serverTime;
        now.value = Date.now();
        snapshot.value = parsed;
        saveToken();
      } catch {
        problem.value = "서버 상태를 읽을 수 없습니다.";
      }
    };
    joined.onStateChange(receive);
    joined.onMessage("chat:message", (raw) => {
      if (room === joined) receiveChat(raw, true);
    });
    joined.onMessage("chat:history", (raw) => {
      if (room !== joined || !Array.isArray(raw)) return;
      for (const message of raw.slice(-100)) receiveChat(message);
    });
    joined.onMessage("chat:problem", (raw) => {
      if (room === joined)
        chatProblem.value =
          typeof raw === "string" ? raw : "채팅 전송에 실패했습니다.";
    });
    joined.send("chat:sync", {});
    joined.onMessage("problem", (message: unknown) => {
      problem.value =
        typeof message === "string" ? message : "요청에 실패했습니다.";
    });
    joined.onDrop(() => {
      if (room !== joined) return;
      status.value = "reconnecting";
      problem.value =
        "연결 끊김: 서버와의 연결이 끊어져 자동으로 재접속하고 있습니다. 인터넷 연결을 확인해 주세요.";
    });
    joined.onReconnect(() => {
      if (room !== joined) return;
      status.value = "connected";
      problem.value = "";
      joined.send("chat:sync", {});
      saveToken();
    });
    joined.onLeave((code) => {
      if (room !== joined) return;
      if (code === 4005)
        problem.value =
          "방에서 내보내졌습니다. 같은 초대 코드로 다시 입장할 수 있습니다.";
      else if (code !== 1000)
        problem.value = `연결 종료 (${code}): 방과의 연결이 종료되었으며 재접속하지 못했습니다. 인터넷 연결과 방 상태를 확인한 뒤 코드로 다시 입장해 주세요.`;
      status.value = "offline";
      room = null;
      messages.value = [];
      liveMessages.value = [];
      reactions.value = {};
      snapshot.value = null;
      sessionId.value = "";
      storeSession(null);
      const url = new URL(location.href);
      url.searchParams.delete("room");
      history.replaceState(null, "", url);
    });
    joined.onError((code, message) => {
      if (room !== joined) return;
      problem.value =
        message ||
        `연결 오류 (${code}): 서버와 통신하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.`;
    });
    if (joined.state?.snapshot) receive(joined.state);
  }
  async function enter(code: string, nickname: string): Promise<boolean> {
    if (status.value !== "offline") return false;
    status.value = "connecting";
    problem.value = "";
    try {
      const joined = workers
        ? code
          ? await workersClient.joinById(code, { nickname })
          : await workersClient.create("yahtzee", { nickname })
        : code
          ? await joinCode(code, nickname)
          : await client.create<{ snapshot: string }>("yahtzee", { nickname });
      bind(joined);
      return true;
    } catch (error: unknown) {
      status.value = "offline";
      problem.value = connectionProblem(error);
      return false;
    }
  }
  async function joinCode(code: string, nickname: string): Promise<OnlineRoom> {
    const response = await fetch(
      new URL(`/api/room-codes/${encodeURIComponent(code)}`, endpoint),
    );
    await checkRoomResponse(response);
    const resolved = (await response.json()) as { roomId: string };
    return client.joinById<{ snapshot: string }>(resolved.roomId, {
      nickname,
      code,
    });
  }
  function send(command: CommandInput): void {
    if (!room || status.value !== "connected") return;
    problem.value = "";
    room.send("command", { ...command, requestId: crypto.randomUUID() });
  }
  function turnCommand(): { turnId: number; rollId: number } {
    return {
      turnId: snapshot.value?.turnId ?? 0,
      rollId: snapshot.value?.rollId ?? 0,
    };
  }
  function sendChat(content: ChatContent, replyTo?: string): boolean {
    if (!room || status.value !== "connected") return false;
    const parsed = chatSendSchema.safeParse({
      requestId: crypto.randomUUID(),
      content,
      replyTo,
    });
    if (!parsed.success) {
      chatProblem.value = "채팅은 1~200자로 입력해 주세요.";
      return false;
    }
    chatProblem.value = "";
    room.send("chat:send", parsed.data);
    return true;
  }
  async function leave(): Promise<void> {
    messages.value = [];
    liveMessages.value = [];
    reactions.value = {};
    chatProblem.value = "";
    const previous = room;
    room = null;
    snapshot.value = null;
    sessionId.value = "";
    status.value = "offline";
    storeSession(null);
    await previous?.leave();
    const url = new URL(location.href);
    url.searchParams.delete("room");
    history.replaceState(null, "", url);
  }
  async function reconnect(): Promise<void> {
    let stored: unknown;
    try {
      stored = JSON.parse(
        sessionStorage.getItem(TOKEN_KEY) ?? "null",
      ) as unknown;
    } catch {
      return;
    }
    if (
      typeof stored !== "object" ||
      stored === null ||
      !("token" in stored) ||
      !("code" in stored) ||
      typeof stored.token !== "string" ||
      typeof stored.code !== "string"
    )
      return;
    const invited = new URL(location.href).searchParams.get("room");
    if (invited && invited !== stored.code) return;
    status.value = "connecting";
    try {
      bind(
        workers
          ? await workersClient.reconnect(stored.token)
          : await client.reconnect<{ snapshot: string }>(stored.token),
      );
    } catch (error: unknown) {
      storeSession(null);
      status.value = "offline";
      problem.value = `이전 방 재접속 실패: ${connectionProblem(error)}`;
    }
  }
  onMounted(() => {
    ticker = setInterval(() => {
      now.value = Date.now();
    }, 100);
    void reconnect();
  });
  onUnmounted(() => {
    disposed = true;
    clearInterval(ticker);
    if (room) {
      room.removeAllListeners();
      void room.leave(false);
    }
  });
  return {
    messages,
    liveMessages,
    chatProblem,
    reactions,
    sendChat,
    snapshot,
    sessionId,
    status,
    problem,
    serverNow,
    me,
    activePlayer,
    busy,
    canAct,
    canRoll,
    canScore,
    isHost,
    remaining,
    enter,
    send,
    turnCommand,
    leave,
  };
}
