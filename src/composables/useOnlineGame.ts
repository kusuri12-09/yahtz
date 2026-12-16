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
  const canAct = computed(
    () =>
      status.value === "connected" &&
      snapshot.value?.phase === "playing" &&
      canManageDice(snapshot.value, sessionId.value) &&
      !busy.value,
  );
  const isHost = computed(() => snapshot.value?.hostId === sessionId.value);
  const canRoll = computed(
    () =>
      status.value === "connected" &&
      !!snapshot.value &&
      !busy.value &&
      canRollFor(snapshot.value, sessionId.value),
  );
  const canScore = computed(
    () =>
      status.value === "connected" &&
      !!snapshot.value &&
      !busy.value &&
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
      saveToken();
    });
    joined.onLeave((code) => {
      if (room !== joined) return;
      if (code === 4005)
        problem.value =
          "방에서 내보내졌습니다. 방장이 퇴장 처리했습니다. 같은 초대 코드로 다시 입장할 수 있습니다.";
      else if (code !== 1000)
        problem.value = `연결 종료 (${code}): 방과의 연결이 종료되었으며 재접속하지 못했습니다. 인터넷 연결과 방 상태를 확인한 뒤 코드로 다시 입장해 주세요.`;
      status.value = "offline";
      room = null;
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
  async function leave(): Promise<void> {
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
