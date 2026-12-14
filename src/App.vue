<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import { canRoll, newGame, totals } from "../shared/game";
import type { DieId, GameState } from "../shared/game";
import { MAX_PLAYERS } from "../shared/protocol";
import { useGame } from "./composables/useGame";
import { useOnlineGame } from "./composables/useOnlineGame";
import { useProfile } from "./composables/useProfile";
import DiceBoard from "./components/DiceBoard.vue";
import ScoreSheet from "./components/ScoreSheet.vue";
import GameIcon from "./components/GameIcon.vue";

const local = useGame();
const { dark } = local;
const online = useOnlineGame();
const { snapshot: roomState, status, problem, me, isHost, remaining } = online;
const { nickname } = useProfile();
const board = useTemplateRef<InstanceType<typeof DiceBoard>>("board");
const settings = useTemplateRef<HTMLDialogElement>("settings");
const connection = useTemplateRef<HTMLDialogElement>("connection");
const code = ref(new URL(location.href).searchParams.get("room") ?? "");
const selected = ref("");
const visualBusy = ref(false);
const copied = ref(false);
let copyTimer: ReturnType<typeof setTimeout> | undefined;
onUnmounted(() => clearTimeout(copyTimer));
const state = computed<GameState>(() => {
  const room = roomState.value;
  if (!room) return local.state.value;
  return {
    dice: room.dice,
    held: room.held,
    rackSlots: room.rackSlots,
    rolls: room.rolls,
    scores: online.activePlayer.value?.scores ?? newGame().scores,
  };
});
const selectedPlayer = computed(
  () =>
    roomState.value?.players.find((player) => player.id === selected.value) ??
    online.activePlayer.value ??
    me.value,
);
const sheetState = computed(() =>
  roomState.value
    ? {
        ...state.value,
        scores: selectedPlayer.value?.scores ?? newGame().scores,
      }
    : state.value,
);
const busy = computed(() =>
  roomState.value ? online.busy.value || visualBusy.value : local.busy.value,
);
const done = computed(() =>
  roomState.value ? roomState.value.phase === "finished" : local.done.value,
);
const rollEnabled = computed(() =>
  roomState.value
    ? online.canAct.value && !visualBusy.value && canRoll(state.value)
    : local.rollEnabled.value,
);
const sheetDisabled = computed(
  () =>
    busy.value ||
    (roomState.value !== null &&
      (!online.canAct.value ||
        selectedPlayer.value?.id !== roomState.value.activeId)),
);
const total = computed(() => totals(sheetState.value.scores));
const best = computed(() =>
  roomState.value
    ? Math.max(
        0,
        ...roomState.value.players.map((player) => totals(player.scores).total),
      )
    : local.best.value,
);
const turn = computed(() =>
  roomState.value
    ? Math.min(
        12,
        (online.activePlayer.value?.scores.filter((value) => value !== null)
          .length ?? 0) + 1,
      )
    : local.turn.value,
);
const lastCategory = computed(() =>
  roomState.value
    ? (selectedPlayer.value?.lastCategory ?? -1)
    : local.lastCategory.value,
);
const waiting = computed(() => roomState.value?.phase === "waiting");
const canStart = computed(
  () =>
    isHost.value &&
    !!roomState.value &&
    roomState.value.players.length >= 2 &&
    roomState.value.players.every((player) => player.ready && player.connected),
);

async function roll(): Promise<void> {
  if (roomState.value) {
    if (rollEnabled.value)
      online.send({ type: "roll", ...online.turnCommand() });
    return;
  }
  if (!local.beginRoll()) return;
  if (await board.value?.roll()) local.finishRoll();
}
function hold(id: DieId, held: boolean, slot?: number): void {
  if (!roomState.value) {
    local.hold(id, held, slot);
    return;
  }
  if (!online.canAct.value || visualBusy.value) return;
  online.send({
    type: "hold",
    id,
    held,
    ...(slot === undefined ? {} : { slot }),
    ...online.turnCommand(),
  });
}
function sort(): void {
  if (roomState.value) online.send({ type: "sort", ...online.turnCommand() });
  else local.sort();
}
function select(category: number): void {
  if (roomState.value)
    online.send({ type: "score", category, ...online.turnCommand() });
  else local.select(category);
}
function move(id: DieId, x: number, y: number): void {
  if (roomState.value && online.canAct.value)
    online.send({ type: "move", id, x, y, ...online.turnCommand() });
}
async function restart(): Promise<void> {
  if (roomState.value) {
    if (done.value && isHost.value) online.send({ type: "rematch" });
    settings.value?.close();
    return;
  }
  board.value?.reset();
  local.reset();
  settings.value?.close();
  await nextTick();
  board.value?.reset();
}
async function enter(create: boolean): Promise<void> {
  if (
    await online.enter(create ? "" : code.value.trim(), nickname.value.trim())
  )
    connection.value?.close();
}
async function copyInvite(): Promise<void> {
  if (!roomState.value) return;
  const url = new URL(location.href);
  url.searchParams.set("room", roomState.value.code);
  try {
    await navigator.clipboard.writeText(url.href);
    copied.value = true;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch {
    code.value = roomState.value.code;
    connection.value?.showModal();
  }
}
async function leave(): Promise<void> {
  board.value?.reset();
  visualBusy.value = false;
  await online.leave();
  await nextTick();
  board.value?.reset();
}
function closeBackdrop(event: MouseEvent): void {
  const dialog = event.currentTarget;
  if (!(dialog instanceof HTMLDialogElement) || event.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (
    event.clientX < r.left ||
    event.clientX > r.right ||
    event.clientY < r.top ||
    event.clientY > r.bottom
  )
    dialog.close();
}
watch(
  () => roomState.value?.code,
  (value) => {
    if (!value) return;
    connection.value?.close();
    const url = new URL(location.href);
    url.searchParams.set("room", value);
    history.replaceState(null, "", url);
    board.value?.reset();
  },
);
watch(
  () => roomState.value?.turnId,
  () => {
    selected.value = roomState.value?.activeId ?? "";
    board.value?.reset();
    visualBusy.value = false;
  },
);
watch(
  () => roomState.value?.roll?.id,
  async (id) => {
    const event = roomState.value?.roll;
    if (!id || !event || roomState.value?.phase !== "playing") return;
    const duration = event.endsAt - online.serverNow.value;
    if (duration <= 0) return;
    visualBusy.value = true;
    await nextTick();
    await board.value?.roll(duration);
    if (roomState.value?.roll?.id === id) visualBusy.value = false;
  },
);
watch(
  () => roomState.value?.positions,
  async (positions, previous) => {
    if (!positions) return;
    await nextTick();
    positions.forEach((position, id) => {
      if (
        id > 4 ||
        (previous?.[id]?.x === position.x && previous[id]?.y === position.y)
      )
        return;
      board.value?.position(id as DieId, position.x, position.y);
    });
  },
);
onMounted(() => {
  if (
    /^\d{6}$/.test(code.value) &&
    !sessionStorage.getItem("yacht-online-session")
  )
    connection.value?.showModal();
});
</script>
<template>
  <main
    aria-label="요트다이스"
    :class="{ complete: done, online: !!roomState }"
  >
    <nav>
      <button
        id="online"
        class="icon-button"
        aria-label="온라인 게임"
        :disabled="local.busy.value"
        @click="connection?.showModal()"
      >
        <GameIcon name="users" />
      </button>
      <button
        id="theme"
        class="icon-button"
        aria-label="테마 전환"
        @click="dark = !dark"
      >
        <GameIcon :name="dark ? 'moon' : 'sun'" />
      </button>
      <button
        id="settings"
        class="icon-button"
        aria-label="설정"
        aria-haspopup="dialog"
        @click="settings?.showModal()"
      >
        <GameIcon name="settings" />
      </button>
    </nav>
    <header>
      <svg class="mark" viewBox="0 0 86 72" aria-hidden="true">
        <path d="M40 4v44H9z" fill="currentColor" />
        <path d="M46 15v33h26z" fill="#edac45" />
        <path d="M6 54h73L65 68H23z" fill="currentColor" />
      </svg>
      <div class="scores">
        <div :aria-label="`총점 ${total.total}`">
          <GameIcon name="score" /><strong id="total">{{ total.total }}</strong>
        </div>
        <div :aria-label="`최고 점수 ${best}`">
          <GameIcon name="trophy" /><strong id="best">{{ best }}</strong>
        </div>
      </div>
      <div v-if="roomState" class="room-tools">
        <span id="room-code" :aria-label="`입장 코드 ${roomState.code}`">{{
          roomState.code
        }}</span><button
          id="copy-invite"
          class="icon-button"
          aria-label="초대 링크 복사"
          @click="copyInvite"
        >
          <GameIcon :name="copied ? 'check' : 'link'" /></button
        ><button
          id="leave-room"
          class="icon-button"
          aria-label="방 나가기"
          @click="leave"
        >
          <GameIcon name="leave" />
        </button>
      </div>
    </header>
    <section v-if="roomState" class="players" aria-label="참가자">
      <button
        v-for="player in roomState.players"
        :key="player.id"
        class="player"
        :class="{
          current: player.id === roomState.activeId,
          selected: player.id === selectedPlayer?.id,
          disconnected: !player.connected,
          forfeited: player.forfeited,
        }"
        :data-player="player.id"
        :aria-label="`${player.nickname}, ${player.id === roomState.activeId ? '현재 차례, ' : ''}${player.connected ? '접속 중' : '연결 끊김'}`"
        @click="selected = player.id"
      >
        <span class="seat">{{ player.seat + 1 }}</span><span
          class="player-name"
          >{{ player.nickname }}</span
        ><GameIcon v-if="waiting && player.ready" name="check" /><strong
          v-else
          >{{ totals(player.scores).total }}</strong
        ><GameIcon
          v-if="player.id === roomState.hostId"
          class="host-icon"
          name="trophy"
        />
      </button>
    </section>
    <div v-if="roomState && waiting" class="lobby-actions">
      <button
        id="ready"
        class="icon-button ready-button"
        aria-label="준비 상태 변경"
        :aria-pressed="me?.ready"
        :disabled="status !== 'connected'"
        @click="online.send({ type: 'ready', ready: !me?.ready })"
      >
        <GameIcon name="check" />
      </button>
      <button
        v-if="isHost"
        id="start-game"
        class="icon-button"
        aria-label="게임 시작"
        :disabled="!canStart"
        @click="online.send({ type: 'start' })"
      >
        <GameIcon name="play" />
      </button>
      <span class="player-count"
        >{{ roomState.players.length }} / {{ MAX_PLAYERS }}</span
      >
    </div>
    <section
      v-if="roomState?.phase === 'finished'"
      class="ranking"
      aria-label="최종 순위"
    >
      <div
        v-for="result in roomState.ranking"
        :key="result.playerId"
        :class="{ forfeited: result.forfeited }"
      >
        <strong>{{ result.rank }}</strong><span>{{
          roomState.players.find((player) => player.id === result.playerId)
            ?.nickname
        }}</span
        ><strong>{{ result.total }}</strong>
      </div>
      <button
        v-if="isHost"
        id="rematch"
        class="icon-button"
        aria-label="재경기 준비"
        @click="online.send({ type: 'rematch' })"
      >
        <GameIcon name="restart" />
      </button>
    </section>
    <div v-show="!waiting" class="game-layout">
      <div class="table-area">
        <section class="toolbar">
          <span id="turn">{{ turn }} <span>/ 12</span></span
          ><span
            v-if="roomState?.phase === 'playing'"
            class="turn-clock"
            aria-label="남은 턴 시간"
            >{{ remaining }}</span
          ><GameIcon v-if="status === 'reconnecting'" name="warning" />
        </section>
        <DiceBoard
          ref="board"
          :state="state"
          :busy="busy"
          :done="done"
          :roll-enabled="rollEnabled"
          :interactive="
            roomState ? online.canAct.value && !visualBusy : undefined
          "
          @hold="hold"
          @sort="sort"
          @roll="roll"
          @move="move"
        />
      </div>
      <ScoreSheet
        :state="sheetState"
        :busy="sheetDisabled"
        :last-category="lastCategory"
        :done="done"
        @select="select"
      />
    </div>
    <div v-if="problem" class="problem" role="alert">
      <GameIcon name="warning" /><span class="sr-only">{{ problem }}</span
      ><button class="icon-button" aria-label="알림 닫기" @click="problem = ''">
        <GameIcon name="close" />
      </button>
    </div>
  </main>
  <dialog
    id="settings-modal"
    ref="settings"
    aria-label="설정"
    @click="closeBackdrop"
  >
    <label class="nickname-field"
      ><GameIcon name="edit" /><input
        id="nickname"
        v-model="nickname"
        aria-label="기본 닉네임"
        maxlength="20"
        autocomplete="nickname"
    /></label>
    <div class="settings-actions">
      <button
        id="restart"
        class="icon-button"
        aria-label="새 게임"
        :disabled="!!roomState && (!done || !isHost)"
        @click="restart"
      >
        <GameIcon name="restart" /></button
      ><button
        id="close-settings"
        class="icon-button"
        aria-label="설정 닫기"
        @click="settings?.close()"
      >
        <GameIcon name="close" />
      </button>
    </div>
  </dialog>
  <dialog
    id="online-modal"
    ref="connection"
    aria-label="온라인 게임 입장"
    @click="closeBackdrop"
  >
    <form @submit.prevent="enter(false)">
      <div class="modal-top">
        <GameIcon name="users" />
        <h2>팀으로 입장</h2>
        <button
          type="button"
          class="icon-button"
          aria-label="입장 창 닫기"
          @click="connection?.close()"
        >
          <GameIcon name="close" />
        </button>
      </div>
      <label class="nickname-field"
        ><GameIcon name="edit" /><input
          id="entry-nickname"
          v-model="nickname"
          aria-label="입장 닉네임"
          placeholder="닉네임 입력..."
          maxlength="20"
          autocomplete="nickname" /></label
      ><input
        id="entry-code"
        v-model="code"
        aria-label="6자리 입장 코드"
        inputmode="numeric"
        pattern="[0-9]{6}"
        maxlength="6"
        placeholder="000000"
      />
      <div class="settings-actions">
        <button
          id="create-room"
          type="button"
          class="icon-button"
          aria-label="방 만들기"
          :disabled="status !== 'offline'"
          @click="enter(true)"
        >
          <GameIcon name="plus" /></button
        ><button
          id="join-room"
          type="submit"
          class="icon-button"
          aria-label="방 입장"
          :disabled="status !== 'offline' || !/^\d{6}$/.test(code)"
        >
          <GameIcon name="join" />
        </button>
      </div>
    </form>
  </dialog>
</template>
