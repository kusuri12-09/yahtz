<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { DIE_IDS } from "../../shared/game";
import { SPECIAL_RULES } from "../../shared/specialRules";
import type { CommandInput, RoomSnapshot } from "../../shared/protocol";
import DiceFace from "./DiceFace.vue";
import DiceCube from "./DiceCube.vue";
import GameIcon from "./GameIcon.vue";

const props = defineProps<{
  room: RoomSnapshot;
  me: string;
  now: number;
  busy: boolean;
  connected: boolean;
}>();
const emit = defineEmits<{ command: [value: CommandInput] }>();
const dialog = useTemplateRef<HTMLDialogElement>("dialog");
const special = computed(() => props.room.special);
const turn = computed(() => special.value.turn);
const rule = computed(() =>
  SPECIAL_RULES.find((r) => r.id === special.value.rule),
);
const target = ref("");
const forcedIds = ref<number[]>([]);
const picks = ref<number[]>(Array<number>(5).fill(-1));
const voluntary = ref(false);
const owner = computed(() => props.me === props.room.activeId);
const otherPlayers = computed(() =>
  props.room.players.filter(
    (p) => p.id !== props.room.activeId && p.connected && !p.forfeited,
  ),
);
const name = (id: string) =>
  props.room.players.find((p) => p.id === id)?.nickname ?? "";
const myTurn = computed(
  () =>
    props.me === turn.value.actorId ||
    (turn.value.step === "together" &&
      turn.value.owners.some(
        (id, i) => id === props.me && !turn.value.thrown[i],
      )),
);
const borrowBusy = computed(() => props.now < turn.value.borrowEndsAt);
const canSubmit = computed(
  () => props.connected && !props.busy && !borrowBusy.value,
);
const myParams = computed(() => special.value.targets[props.room.activeId]);
const direction = computed(() =>
  special.value.direction === "high" ? "큰 합" : "작은 합",
);
const canDelegate = computed(
  () =>
    owner.value &&
    special.value.rule === "delegate" &&
    turn.value.step === "normal" &&
    props.room.rolls < 3 &&
    props.room.held.some((v) => !v),
);
const hasDuplicateTarget = computed(() => {
  const selected = picks.value.filter((n) => n >= 0);
  return new Set(selected).size !== selected.length;
});
const callStatus = (id: string) =>
  (
    ({ calling: "호출 중", done: "완료", forced: "강제 호출" }) as Record<
      string,
      string
    >
  )[special.value.calls[id]?.status ?? ""] ?? "미호출";
const borrowStatus = computed(
  () =>
    ({
      chooseBorrow: "미선택",
      borrow: "굴리는 중",
      borrowPick: borrowBusy.value ? "굴리는 중" : "선택 중",
      normal: "완료",
    })[turn.value.step as "normal"] ?? "미선택",
);
const preventClose = computed(
  () => (turn.value.step === "together" && myTurn.value) || borrowBusy.value,
);
const stepLabel = computed(
  () =>
    ({
      normal: "",
      delegate: "대신 굴리기",
      forcedDelegate: "추가 굴리기 · 배치대 주사위도 선택할 수 있습니다",
      together: "배정받은 주사위를 굴려 주세요",
      chooseBorrow: "주사위를 빌릴 참가자를 선택해 주세요",
      borrow: "이벤트 주사위 굴리기",
      borrowPick: "가져올 주사위와 교체 위치를 선택해 주세요",
    })[turn.value.step],
);
function command(value: CommandInput): void {
  if (canSubmit.value) emit("command", value);
}
function select(): void {
  if (!target.value) return;
  command({
    type: "specialSelect",
    action: voluntary.value ? "delegate" : "borrow",
    playerId: target.value,
    turnId: props.room.turnId,
    rollId: props.room.rollId,
  });
  voluntary.value = false;
  dialog.value?.close();
}
function roll(): void {
  command({
    type: "specialRoll",
    ids: (turn.value.step === "forcedDelegate"
      ? forcedIds.value
      : [...DIE_IDS]) as (0 | 1 | 2 | 3 | 4)[],
    turnId: props.room.turnId,
    rollId: props.room.rollId,
  });
}
function take(): void {
  if (hasDuplicateTarget.value) return;
  command({
    type: "borrowTake",
    picks: picks.value.flatMap((target, source) =>
      target < 0
        ? []
        : [
            {
              source: source as 0 | 1 | 2 | 3 | 4,
              target: target as 0 | 1 | 2 | 3 | 4,
            },
          ],
    ),
    turnId: props.room.turnId,
    rollId: props.room.rollId,
  });
  dialog.value?.close();
}
function open(): void {
  voluntary.value = false;
  dialog.value?.showModal();
}
watch(
  () => props.room.turnId,
  () => {
    forcedIds.value = [];
    picks.value = Array<number>(5).fill(-1);
    voluntary.value = false;
    target.value = "";
  },
);
watch(
  () =>
    `${props.room.turnId}:${turn.value.step}:${turn.value.actorId}:${myTurn.value}`,
  () => {
    voluntary.value = false;
    if (
      (turn.value.step !== "normal" && myTurn.value) ||
      turn.value.step === "borrow" ||
      turn.value.step === "borrowPick"
    )
      dialog.value?.showModal();
    else dialog.value?.close();
  },
  { immediate: true, flush: "post" },
);
watch(dialog, (value) => {
  if (
    value &&
    turn.value.step !== "normal" &&
    (myTurn.value || ["borrow", "borrowPick"].includes(turn.value.step))
  )
    value.showModal();
});
</script>
<template>
  <section
    v-if="room.phase === 'playing' && (rule || special.settlement)"
    class="special-panel"
    :class="{
      'event-done':
        special.rule === 'delegate' && callStatus(room.activeId) === '완료',
      'event-forced':
        special.rule === 'delegate' &&
        callStatus(room.activeId) === '강제 호출',
    }"
    aria-label="적용 중인 스페셜 룰"
  >
    <div class="event-bar">
      <button class="special-title" @click="open">
        <GameIcon name="sparkles" /><strong>{{
          rule?.title ?? "올인! 정산"
        }}</strong>
      </button>
      <span v-if="special.rule === 'delegate'" class="event-badge"
        >{{ name(room.activeId) }} · {{ callStatus(room.activeId) }}</span
      >
      <span v-if="special.rule === 'borrow'" class="event-badge">{{
        borrowStatus
      }}</span>
      <span class="event-spacer" />
      <strong
        v-if="special.rule === 'weighted' && myParams"
        class="event-number"
        >{{ myParams.target }}</strong
      >
      <span v-if="special.rule === 'updown' && myParams" class="event-condition"
        >Σ {{ myParams.systemDice.reduce((a, b) => a + b, 0) }}
        {{ special.direction === "high" ? "↑" : "↓" }} / +{{
          special.bonus
        }}</span
      >
      <span v-if="special.rule === 'allin'" class="event-condition">{{
        special.direction === "high" ? "가장 큰 합" : "가장 작은 합"
      }}</span>
      <button
        v-if="canDelegate"
        id="call-delegate"
        class="special-action"
        :disabled="!canSubmit"
        @click="
          voluntary = true;
          dialog?.showModal();
        "
      >
        호출
      </button>
      <button
        v-if="
          special.rule === 'borrow' &&
          owner &&
          ['chooseBorrow', 'borrowPick'].includes(turn.step)
        "
        class="special-action"
        @click="open"
      >
        선택
      </button>
      <button class="special-action event-details" @click="open">상세</button>
    </div>
  </section>
  <dialog
    ref="dialog"
    id="special-event"
    aria-label="스페셜 룰 이벤트"
    @cancel="preventClose && $event.preventDefault()"
  >
    <div class="modal-top">
      <h2>{{ rule?.title ?? "올인!" }}</h2>
      <button
        class="icon-button"
        aria-label="이벤트 창 닫기"
        :disabled="preventClose"
        @click="dialog?.close()"
      >
        <GameIcon name="close" />
      </button>
    </div>
    <p>{{ rule?.description }}</p>
    <div v-if="special.rule === 'delegate'" class="call-history">
      <p v-if="callStatus(room.activeId) === '미호출'" class="call-warning">
        호출하지 않으면 3페이즈 후 강제 호출됩니다.
      </p>
      <div v-for="p in room.players" :key="p.id">
        <span>{{ p.nickname }} · {{ callStatus(p.id) }}</span
        ><strong>{{ name(special.calls[p.id]?.targetId ?? "") || "—" }}</strong>
      </div>
      <button
        v-if="canDelegate && !voluntary"
        class="special-action modal-call"
        @click="voluntary = true"
      >
        호출
      </button>
    </div>
    <p v-if="special.rule === 'weighted' && myParams">
      대상 숫자 {{ myParams.target }} · 50% · 주사위
      {{
        myParams.faces
          .flatMap((faces, i) =>
            faces.filter((v) => v === myParams?.target).length === 3
              ? [i + 1]
              : [],
          )
          .join(", ")
      }}
    </p>
    <p v-if="special.settlement" class="special-settlement">
      {{ special.settlement.round }}R ·
      {{ special.settlement.winners.map(name).join(", ") }} ·
      {{
        Number(
          (special.settlement.pool / special.settlement.winners.length).toFixed(
            2,
          ),
        )
      }}점씩
    </p>
    <template v-if="voluntary || (turn.step === 'chooseBorrow' && owner)">
      <label class="room-setting-field"
        >참가자<select id="special-target" v-model="target">
          <option disabled value="">참가자 선택</option>
          <option v-for="p in otherPlayers" :key="p.id" :value="p.id">
            {{ p.nickname }}
          </option>
        </select></label
      >
      <button
        id="special-call"
        class="special-action modal-call"
        :disabled="!target || !canSubmit"
        @click="select"
      >
        {{ voluntary ? "호출" : "선택" }}
      </button>
    </template>
    <template v-else>
      <p v-if="turn.step !== 'normal'" class="event-status">
        {{ stepLabel }}
        <span v-if="turn.deadline"
          >· {{ Math.max(0, Math.ceil((turn.deadline - now) / 1000)) }}초</span
        >
      </p>
      <div v-if="turn.step === 'forcedDelegate'" class="special-dice-list">
        <label
          v-for="(value, id) in room.dice"
          :key="id"
          :class="{ chosen: forcedIds.includes(id) }"
          ><input
            v-model="forcedIds"
            type="checkbox"
            :value="id"
            :disabled="!myTurn || !canSubmit"
          /><DiceFace :value="value" /><small>{{
            room.held[id] ? "배치대" : id + 1
          }}</small></label
        >
      </div>
      <div v-if="turn.step === 'together'" class="together-assignments">
        <span
          v-for="(id, index) in turn.owners"
          :key="index"
          :class="{ mine: id === me, thrown: turn.thrown[index] }"
          >{{ index + 1 }} · {{ name(id) }}
          {{ turn.thrown[index] ? "✓" : "" }}</span
        >
      </div>
      <div
        v-if="turn.borrowedDice.length"
        class="borrow-event-results"
        :class="{ rolling: borrowBusy }"
        :key="turn.borrowEndsAt"
      >
        <div
          v-for="(value, source) in turn.borrowedDice"
          :key="source"
          class="borrow-pick"
        >
          <div class="special-mini-die" :class="{ settled: !borrowBusy }">
            <DiceCube :value="value" />
          </div>
          <select
            v-if="turn.step === 'borrowPick' && owner"
            v-model.number="picks[source]"
            :disabled="!canSubmit"
            :aria-label="`이벤트 주사위 ${source + 1}의 교체 위치`"
          >
            <option :value="-1">—</option>
            <option v-for="n in 5" :key="n" :value="n - 1">{{ n }}번</option>
          </select>
        </div>
      </div>
      <p v-if="turn.step === 'borrowPick' && owner" class="event-note">
        선택한 주사위는 배치대에 올라갑니다. — 로 두면 가져오지 않습니다.
      </p>
      <button
        v-if="turn.step === 'borrowPick' && owner"
        id="borrow-take"
        class="special-action"
        :disabled="!canSubmit || hasDuplicateTarget"
        @click="take"
      >
        선택 완료
      </button>
      <button
        v-else-if="
          myTurn &&
          ['delegate', 'forcedDelegate', 'together', 'borrow'].includes(
            turn.step,
          )
        "
        id="special-roll"
        class="special-action"
        :disabled="
          !canSubmit || (turn.step === 'forcedDelegate' && !forcedIds.length)
        "
        @click="roll"
      >
        <GameIcon name="roll" />굴리기
      </button>
      <p v-else-if="turn.step !== 'normal'">
        {{ name(turn.actorId) || "다른 참가자" }}의 진행을 기다리고 있습니다.
      </p>
      <div
        v-if="special.rule === 'updown' && myParams"
        class="special-dice-list"
      >
        <DiceFace
          v-for="(value, i) in myParams.systemDice"
          :key="i"
          :value="value"
        />
      </div>
      <p v-if="special.rule === 'allin'">
        {{ direction }}이 승리합니다. 동점자는 점수를 1/n씩 나눕니다.
      </p>
      <div v-if="special.rule === 'allin'" class="together-assignments">
        <span v-for="result in special.completed" :key="result.playerId"
          >{{ name(result.playerId) }} · Σ {{ result.sum }}</span
        >
      </div>
    </template>
  </dialog>
</template>
