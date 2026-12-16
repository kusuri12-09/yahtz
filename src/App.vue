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
import { newGame, score, totals } from "../shared/game";
import type { DieId, GameState } from "../shared/game";
import {
  TURN_SECONDS,
  roomSettingsSchema,
  nicknameSchema,
} from "../shared/protocol";
import { useGame } from "./composables/useGame";
import { useOnlineGame } from "./composables/useOnlineGame";
import { useProfile } from "./composables/useProfile";
import DiceBoard from "./components/DiceBoard.vue";
import TurnToast from "./components/TurnToast.vue";
import ChatPanel from "./components/ChatPanel.vue";
import { emojiAsset } from "../shared/chat";
import ScoreSheet from "./components/ScoreSheet.vue";
import GameIcon from "./components/GameIcon.vue";
import YachtCelebration from "./components/YachtCelebration.vue";
import ResultFireworks from "./components/ResultFireworks.vue";
import RulesCatalog from "./components/RulesCatalog.vue";
import SpecialRulePanel from "./components/SpecialRulePanel.vue";
import { playerTotal, specialScore } from "../shared/specialRules";

const local = useGame();
const { dark } = local;
const online = useOnlineGame();
const { snapshot: roomState, status, problem, me, isHost, remaining } = online;
const { nickname } = useProfile();
const nicknameError = ref("");
const nicknameSaved = ref(false);
function saveNickname(): void {
  const parsed = nicknameSchema.min(1).safeParse(nickname.value);
  if (!parsed.success) {
    nicknameError.value = "닉네임을 1~20자로 입력해 주세요.";
    return;
  }
  if (roomState.value && status.value !== "connected") {
    nicknameError.value = "연결된 후 다시 시도해 주세요.";
    return;
  }
  nickname.value = parsed.data;
  nicknameError.value = "";
  nicknameSaved.value = !roomState.value;
  if (roomState.value) online.send({ type: "nickname", nickname: parsed.data });
}
watch(
  nickname,
  () => {
    nicknameSaved.value = false;
    nicknameError.value = "";
  },
  { flush: "sync" },
);
watch(
  () => me.value?.nickname,
  (value) => {
    if (value === nickname.value) nicknameSaved.value = true;
  },
);
const turnNotice = ref<{ key: string; nickname: string } | null>(null);
watch(
  () => [roomState.value?.phase, roomState.value?.turnId] as const,
  ([phase, turnId], previous) => {
    if (phase !== "playing") {
      turnNotice.value = null;
      return;
    }
    if (previous?.[0] === phase && previous?.[1] === turnId) return;
    const state = roomState.value!;
    turnNotice.value = {
      key: `${state.code}:${turnId}`,
      nickname:
        state.players.find((player) => player.id === state.activeId)
          ?.nickname ?? "참가자",
    };
  },
);
const board = useTemplateRef<InstanceType<typeof DiceBoard>>("board");
const settings = useTemplateRef<HTMLDialogElement>("settings");
const connection = useTemplateRef<HTMLDialogElement>("connection");
const rulesCatalog =
  useTemplateRef<InstanceType<typeof RulesCatalog>>("rulesCatalog");
const roomSettingsDialog =
  useTemplateRef<HTMLDialogElement>("roomSettingsDialog");
const memberDialog = useTemplateRef<HTMLDialogElement>("memberDialog");
const draftSettings = ref({
  turnSeconds: 90,
  maxPlayers: 8,
  specialRules: false,
  specialChance: 1,
});
const managedPlayer = ref("");
const managedMember = computed(() =>
  roomState.value?.players.find((player) => player.id === managedPlayer.value),
);
function openRoomSettings(): void {
  if (!waiting.value || !isHost.value || !roomState.value) return;
  draftSettings.value = { ...roomState.value.settings };
  roomSettingsDialog.value?.showModal();
}
function saveRoomSettings(): void {
  const parsed = roomSettingsSchema.safeParse(draftSettings.value);
  if (!parsed.success) return;
  online.send({ type: "settings", settings: parsed.data });
  roomSettingsDialog.value?.close();
}
function selectPlayer(id: string): void {
  selected.value = id;
  if (waiting.value && isHost.value && id !== me.value?.id) {
    managedPlayer.value = id;
    memberDialog.value?.showModal();
  }
}
function kickPlayer(): void {
  if (managedMember.value)
    online.send({ type: "kick", playerId: managedMember.value.id });
  memberDialog.value?.close();
}
const code = ref(new URL(location.href).searchParams.get("room") ?? "");
const selected = ref("");
const visualBusy = ref(false);
const blessingEffect = ref<{
  actorId: string;
  category: number;
  multiplier: number;
  key: number;
} | null>(null);
let blessingTimer: ReturnType<typeof setTimeout> | undefined;
onUnmounted(() => clearTimeout(blessingTimer));
watch(roomState, (current, previous) => {
  if (!current || !previous || previous.special.rule !== "blessing") return;
  const before = previous.players.find((p) => p.id === previous.activeId);
  const after = current.players.find((p) => p.id === previous.activeId);
  const category =
    after?.scores.findIndex(
      (score, i) => score !== null && before?.scores[i] === null,
    ) ?? -1;
  if (category < 0) return;
  clearTimeout(blessingTimer);
  blessingEffect.value = {
    actorId: previous.activeId,
    category,
    multiplier: previous.special.targets[previous.activeId]?.multiplier ?? 1,
    key: Date.now(),
  };
  blessingTimer = setTimeout(() => {
    if (selected.value === blessingEffect.value?.actorId)
      selected.value = roomState.value?.activeId ?? "";
    blessingEffect.value = null;
  }, 1800);
});
const celebration = ref(0);
let celebrationTimer: ReturnType<typeof setTimeout> | undefined;
function clearCelebration(): void {
  clearTimeout(celebrationTimer);
  celebration.value = 0;
}
function celebrateYacht(): void {
  clearCelebration();
  celebration.value = Date.now();
  celebrationTimer = setTimeout(clearCelebration, 2000);
}
onUnmounted(clearCelebration);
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
    ? online.canRoll.value && !visualBusy.value
    : local.rollEnabled.value,
);
const sheetDisabled = computed(
  () =>
    busy.value ||
    (roomState.value !== null &&
      (!online.canScore.value ||
        selectedPlayer.value?.id !== roomState.value.activeId)),
);
const total = computed(() => ({
  ...totals(sheetState.value.scores),
  total:
    roomState.value && selectedPlayer.value
      ? playerTotal(selectedPlayer.value)
      : totals(sheetState.value.scores).total,
}));
const previewValues = computed(() =>
  roomState.value
    ? Array.from({ length: 12 }, (_, id) =>
        roomState.value!.special.rule === "blessing"
          ? score(state.value.dice, id)
          : specialScore(
              state.value.dice,
              id,
              roomState.value!.special,
              roomState.value!.activeId,
            ),
      )
    : undefined,
);
const lockedDice = computed(() => {
  const room = roomState.value;
  const params = room?.special.targets[room.activeId];
  return room?.special.rule === "fixed" && params ? [params.lockedDie] : [];
});
const formatPoints = (value: number) =>
  Number(value.toFixed(2)).toLocaleString();
const best = computed(() =>
  roomState.value
    ? Math.max(0, ...roomState.value.players.map(playerTotal))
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
watch([waiting, isHost, managedMember], () => {
  if (!waiting.value || !isHost.value) roomSettingsDialog.value?.close();
  if (!waiting.value || !isHost.value || !managedMember.value)
    memberDialog.value?.close();
});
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
function holdAll(): void {
  if (roomState.value) {
    if (online.canAct.value && !visualBusy.value)
      online.send({ type: "holdAll", ...online.turnCommand() });
  } else local.holdAll();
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
  clearCelebration();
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
    if (!connection.value?.open) connection.value?.showModal();
  }
}
async function leave(): Promise<void> {
  connection.value?.close();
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
watch(busy, (value, previous) => {
  if (value) clearCelebration();
  if (
    !value &&
    previous &&
    state.value.rolls &&
    !done.value &&
    score(state.value.dice, 11) > 0
  ) {
    celebrateYacht();
  }
});
watch(roomState, (current, previous) => {
  if (
    current?.phase === "playing" &&
    previous?.special.rule === "borrow" &&
    current.turnId === previous.turnId &&
    previous.special.turn.step === "borrowPick" &&
    current.special.turn.step === "normal" &&
    current.special.turn.borrowed &&
    score(previous.dice, 11) === 0 &&
    score(current.dice, 11) > 0
  )
    celebrateYacht();
});
watch(() => roomState.value?.turnId, clearCelebration);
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
    selected.value =
      blessingEffect.value?.actorId ?? roomState.value?.activeId ?? "";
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
    await board.value?.roll(duration, event.held);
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
        id="special-rules-list"
        class="icon-button"
        aria-label="스페셜 룰 리스트"
        @click="rulesCatalog?.open()"
      >
        <GameIcon name="sparkles" />
      </button>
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
          <GameIcon name="score" /><strong id="total">{{
            formatPoints(total.total)
          }}</strong>
        </div>
        <div :aria-label="`최고 점수 ${best}`">
          <GameIcon name="trophy" /><strong id="best">{{
            formatPoints(best)
          }}</strong>
        </div>
      </div>
      <div v-if="roomState && waiting" class="room-tools">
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
      <SpecialRulePanel
        v-if="roomState"
        :room="roomState"
        :me="online.sessionId.value"
        :now="online.serverNow.value"
        :busy="busy"
        :connected="status === 'connected'"
        @command="online.send"
      />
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
        :title="
          waiting && isHost && player.id !== me?.id
            ? '참가자 관리'
            : player.nickname
        "
        @click="selectPlayer(player.id)"
      >
        <Transition name="player-reaction">
          <img
            v-if="
              online.reactions.value[player.id]?.content.kind === 'emoji' &&
              online.serverNow.value -
                online.reactions.value[player.id]!.sentAt <
                3000
            "
            :key="online.reactions.value[player.id]!.id"
            class="player-reaction"
            :src="
              emojiAsset(
                (
                  online.reactions.value[player.id]!.content as {
                    kind: 'emoji';
                    emojiId: import('../shared/chat').EmojiId;
                  }
                ).emojiId,
              )
            "
            alt="이모티콘 반응"
            width="64"
            height="64"
          />
        </Transition>
        <span class="seat">{{ player.seat + 1 }}</span><span
          class="player-name"
          >{{ player.nickname }}</span
        ><GameIcon v-if="waiting && player.ready" name="check" /><strong
          v-else
          >{{ formatPoints(playerTotal(player)) }}</strong
        ><GameIcon
          v-if="player.id === roomState.hostId"
          class="host-icon"
          name="trophy"
        />
        <GameIcon
          v-if="waiting && isHost && player.id !== me?.id"
          class="manage-icon"
          name="leave"
        />
      </button>
    </section>

    <div v-if="roomState && waiting" class="lobby-actions">
      <button
        v-if="isHost"
        id="room-settings"
        class="icon-button"
        aria-label="방 설정"
        @click="openRoomSettings"
      >
        <GameIcon name="settings" />
      </button>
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
        >{{ roomState.players.length }} /
        {{ roomState.settings.maxPlayers }}</span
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
        :class="{
          forfeited: result.forfeited,
          'my-result': result.playerId === me?.id,
        }"
      >
        <strong>{{ result.rank }}</strong><span class="ranking-name"
          ><GameIcon
            v-if="result.rank === 1"
            name="crown"
            class="winner-crown"
          /><span>{{
            roomState.players.find((player) => player.id === result.playerId)
              ?.nickname
          }}</span></span
        ><strong>{{ formatPoints(result.total) }}</strong>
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
      <span v-else class="sr-only">호스트가 재경기를 준비할 수 있습니다.</span>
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
          :locked-dice="lockedDice"
          :die-faces="
            roomState?.special.rule === 'weighted'
              ? roomState.special.targets[roomState.activeId]?.faces
              : undefined
          "
          :allow-initial-hold="!!roomState?.special.turn.borrowed"
          :interactive="
            roomState ? online.canAct.value && !visualBusy : undefined
          "
          @hold="hold"
          @sort="sort"
          @hold-all="holdAll"
          @roll="roll"
          @move="move"
        />
        <YachtCelebration v-if="celebration" :key="celebration" />
        <section
          v-if="done && !roomState"
          class="local-result"
          aria-label="최종 결과"
        >
          <GameIcon name="trophy" />
          <strong id="final-score" :aria-label="`최종 점수 ${total.total}점`">{{
            total.total
          }}</strong>
          <span class="result-best" :aria-label="`최고 점수 ${best}점`"
            ><GameIcon name="trophy" />{{ best }}</span
          >
          <button
            id="retry"
            class="icon-button"
            aria-label="다시 플레이"
            @click="restart"
          >
            <GameIcon name="restart" />
          </button>
        </section>
      </div>
      <ScoreSheet
        :state="sheetState"
        :busy="sheetDisabled"
        :rolling="busy"
        :preview-values="previewValues"
        :yacht-only-highlight="roomState?.special.rule === 'extreme'"
        :blessing-effect="blessingEffect"
        :has-result="!!roomState?.special.turn.borrowedAll"
        :last-category="lastCategory"
        :done="done"
        @select="select"
      />
    </div>
    <div v-if="problem" class="problem" role="alert" :title="problem">
      <GameIcon name="warning" /><span>{{ problem }}</span
      ><button class="icon-button" aria-label="알림 닫기" @click="problem = ''">
        <GameIcon name="close" />
      </button>
    </div>
  </main>
  <dialog
    id="room-settings-modal"
    ref="roomSettingsDialog"
    aria-label="방 설정"
    @click="closeBackdrop"
  >
    <form @submit.prevent="saveRoomSettings">
      <div class="modal-top">
        <h2>방 설정</h2>
        <button
          type="button"
          class="icon-button"
          aria-label="방 설정 닫기"
          @click="roomSettingsDialog?.close()"
        >
          <GameIcon name="close" />
        </button>
      </div>
      <label class="room-setting-field" for="turn-seconds"
        >턴당 대기 시간
        <select id="turn-seconds" v-model.number="draftSettings.turnSeconds">
          <option
            v-for="seconds in TURN_SECONDS"
            :key="seconds"
            :value="seconds"
          >
            {{ seconds }}초
          </option>
        </select>
      </label>
      <label class="room-setting-field" for="max-players"
        >최대 인원 수
        <input
          id="max-players"
          v-model.number="draftSettings.maxPlayers"
          type="number"
          :min="Math.max(2, roomState?.players.length ?? 2)"
          max="8"
          step="1"
          required
        />
      </label>
      <label class="special-toggle"
        ><span>Special Rule</span
        ><input
          id="special-enabled"
          v-model="draftSettings.specialRules"
          type="checkbox"
          role="switch"
          aria-label="Special Rule"
      /></label>
      <label class="room-setting-field" for="special-chance"
        >등장 확률
        <select
          id="special-chance"
          v-model.number="draftSettings.specialChance"
          :disabled="!draftSettings.specialRules"
        >
          <option :value="1">항상</option>
          <option :value="0.3">30%</option>
          <option :value="0.5">50%</option>
          <option :value="0.7">70%</option>
        </select>
      </label>
      <div class="settings-actions">
        <button
          id="save-room-settings"
          class="icon-button"
          aria-label="방 설정 저장"
          type="submit"
        >
          <GameIcon name="check" />
        </button>
      </div>
    </form>
  </dialog>
  <dialog
    id="member-modal"
    ref="memberDialog"
    aria-label="참가자 관리"
    @click="closeBackdrop"
  >
    <div class="modal-top">
      <h2>{{ managedMember?.nickname }}</h2>
      <button
        class="icon-button"
        aria-label="참가자 관리 닫기"
        @click="memberDialog?.close()"
      >
        <GameIcon name="close" />
      </button>
    </div>
    <button id="kick-player" class="kick-action" @click="kickPlayer">
      <GameIcon name="leave" />내보내기
    </button>
  </dialog>
  <dialog
    id="settings-modal"
    ref="settings"
    aria-label="설정"
    @click="closeBackdrop"
  >
    <div class="modal-top settings-heading">
      <h2>설정</h2>
      <button
        id="close-settings"
        class="icon-button"
        aria-label="설정 닫기"
        @click="settings?.close()"
      >
        <GameIcon name="close" />
      </button>
    </div>
    <div class="nickname-field">
      <GameIcon name="edit" /><input
        id="nickname"
        v-model="nickname"
        aria-label="기본 닉네임"
        placeholder="닉네임 입력..."
        maxlength="20"
        autocomplete="nickname"
        @keydown.enter.prevent="saveNickname"
      /><button
        id="save-nickname"
        class="icon-button"
        aria-label="닉네임 변경 확인"
        :disabled="!!roomState && status !== 'connected'"
        @click="saveNickname"
      >
        <GameIcon name="check" />
      </button>
    </div>
    <p v-if="nicknameError" class="nickname-feedback error" role="alert">
      {{ nicknameError }}
    </p>
    <p v-else-if="nicknameSaved" class="nickname-feedback" role="status">
      닉네임이 적용됐습니다.
    </p>
    <div class="settings-actions">
      <button
        id="restart"
        class="icon-button"
        aria-label="새 게임"
        :disabled="!!roomState && (!done || !isHost)"
        @click="restart"
      >
        <GameIcon name="restart" />
      </button>
    </div>
  </dialog>
  <dialog
    id="online-modal"
    ref="connection"
    :aria-label="roomState ? '멀티플레이 방' : '온라인 게임 입장'"
    @click="closeBackdrop"
  >
    <form @submit.prevent="!roomState && enter(false)">
      <div class="modal-top">
        <GameIcon name="users" />
        <h2>{{ roomState ? "멀티플레이" : "팀으로 입장" }}</h2>
        <button
          type="button"
          class="icon-button"
          aria-label="입장 창 닫기"
          @click="connection?.close()"
        >
          <GameIcon name="close" />
        </button>
      </div>
      <div v-if="roomState" class="modal-room-tools">
        <span
          class="modal-room-code"
          :aria-label="`입장 코드 ${roomState.code}`"
          >{{ roomState.code }}</span
        >
        <button
          type="button"
          class="icon-button"
          aria-label="초대 링크 복사"
          @click="copyInvite"
        >
          <GameIcon :name="copied ? 'check' : 'link'" />
        </button>
        <button
          type="button"
          class="icon-button"
          aria-label="방 나가기"
          @click="leave"
        >
          <GameIcon name="leave" />
        </button>
      </div>
      <template v-else>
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
      </template>
    </form>
  </dialog>
  <ChatPanel
    v-if="roomState"
    :messages="online.messages.value"
    :live-messages="online.liveMessages.value"
    :connected="status === 'connected'"
    :problem="online.chatProblem.value"
    :self-id="online.sessionId.value"
    @send="online.sendChat"
  />
  <TurnToast :notice="turnNotice" :blocked="!!problem" />
  <RulesCatalog ref="rulesCatalog" />
  <ResultFireworks v-if="done" />
</template>

<style>
.player {
  position: relative;
}
.player-reaction {
  position: absolute;
  right: 0;
  top: 100%;
  width: 64px;
  height: 64px;
  object-fit: contain;
  z-index: 20;
  pointer-events: none;
}
.player-reaction-leave-active {
  transition: opacity 0.6s ease-out;
}
.player-reaction-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .player-reaction-leave-active {
    transition: none;
  }
}
</style>
