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
const settlementDialog = useTemplateRef<HTMLDialogElement>("settlementDialog");
const pendingSettlement = ref(false);
let announcedSettlement = "";
function announceSettlement(): void {
  const result = props.room.special.settlement;
  if (!result) return;
  const key = `yacht-allin:${props.room.code}:${result.round}`;
  if (announcedSettlement === key) return;
  try {
    if (sessionStorage.getItem(key)) return;
  } catch {
    /* Optional deduplication. */
  }
  pendingSettlement.value = true;
  if (!settlementDialog.value) return;
  settlementDialog.value.showModal();
  pendingSettlement.value = false;
  announcedSettlement = key;
  try {
    sessionStorage.setItem(key, "seen");
  } catch {
    /* In-memory deduplication remains. */
  }
}
watch(() => props.room.special.settlement?.round, announceSettlement, {
  immediate: true,
  flush: "post",
});
watch(settlementDialog, () => {
  if (pendingSettlement.value) announceSettlement();
});
const special = computed(() => props.room.special);
const turn = computed(() => special.value.turn);
const rule = computed(() =>
  SPECIAL_RULES.find((r) => r.id === special.value.rule),
);
const target = ref("");
const forcedIds = ref<number[]>([]);
const picks = ref<number[]>(Array<number>(5).fill(-1));
const selectedSource = ref<number | null>(null);
const destinations = computed(() => {
  const board = DIE_IDS.filter((id) => !props.room.rackSlots.includes(id)).sort(
    (a, b) =>
      props.room.positions[a]!.y - props.room.positions[b]!.y ||
      props.room.positions[a]!.x - props.room.positions[b]!.x,
  );
  return props.room.rackSlots.map((id, slot) => ({
    id: id ?? board.shift()!,
    slot,
    inRack: id !== null,
  }));
});
function assignDestination(id: number): void {
  if (selectedSource.value === null || !canSubmit.value) return;
  picks.value = picks.value.map((target, source) =>
    source === selectedSource.value ? id : target === id ? -1 : target,
  );
  selectedSource.value = null;
}
const voluntary = ref(false);
const choosingBorrow = ref(false);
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
const weightedFaces = computed(() => {
  const groups = new Map<string, { numbers: number[]; count: number }>();
  for (const faces of myParams.value?.faces ?? []) {
    if (faces.filter((value) => value === myParams.value?.target).length !== 3)
      continue;
    const numbers = [...new Set(faces)].sort((a, b) => a - b);
    const key = numbers.join(",");
    const group = groups.get(key);
    if (group) group.count++;
    else groups.set(key, { numbers, count: 1 });
  }
  return [...groups.values()];
});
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
const lastChance = computed(
  () =>
    special.value.rule === "delegate" &&
    turn.value.step === "normal" &&
    !turn.value.delegated &&
    props.room.rolls === 2,
);
const callStatus = (id: string) =>
  id === props.room.activeId && lastChance.value
    ? "마지막 기회"
    : ((
        { calling: "호출 중", done: "완료", forced: "강제 호출" } as Record<
          string,
          string
        >
      )[special.value.calls[id]?.status ?? ""] ?? "미호출");
const borrowStatus = computed(
  () =>
    ({
      chooseBorrow: "미선택",
      borrow: "굴리는 중",
      borrowPick: borrowBusy.value ? "굴리는 중" : "선택 중",
      normal: turn.value.borrowUsed ? "완료" : "미선택",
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
      forcedDelegate: "추가 굴리기: 배치대 주사위도 선택할 수 있습니다",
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
  choosingBorrow.value = false;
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
              slot: destinations.value.find((d) => d.id === target)!.slot as
                0 | 1 | 2 | 3 | 4,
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
  choosingBorrow.value = false;
  dialog.value?.showModal();
}
watch(
  () => props.room.turnId,
  () => {
    forcedIds.value = [];
    picks.value = Array<number>(5).fill(-1);
    voluntary.value = false;
    choosingBorrow.value = false;
    target.value = "";
  },
);
watch(
  () =>
    `${props.room.turnId}:${turn.value.step}:${turn.value.actorId}:${myTurn.value}`,
  () => {
    voluntary.value = false;
    choosingBorrow.value = false;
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
    v-if="room.phase === 'playing' && rule"
    class="special-panel"
    :class="{
      'event-done':
        special.rule === 'delegate' && callStatus(room.activeId) === '완료',
      'event-forced':
        special.rule === 'delegate' &&
        ['강제 호출', '마지막 기회'].includes(callStatus(room.activeId)),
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
        ><span>{{ name(room.activeId) }}</span
        ><span class="rule-state-chip">{{
          callStatus(room.activeId)
        }}</span></span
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
          (turn.step === 'borrowPick' ||
            (turn.step === 'normal' && !turn.borrowUsed))
        "
        class="special-action"
        @click="
          choosingBorrow = turn.step === 'normal';
          dialog?.showModal();
        "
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
      <p
        v-if="['미호출', '마지막 기회'].includes(callStatus(room.activeId))"
        class="call-warning"
      >
        호출하지 않으면 3페이즈 후 강제 호출됩니다.
      </p>
      <div v-for="p in room.players" :key="p.id">
        <span
          ><span class="caller-label"
            ><span>{{ p.nickname }}</span
            ><span class="rule-state-chip">{{ callStatus(p.id) }}</span></span
          ></span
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
    <table
      v-if="special.rule === 'weighted' && myParams"
      class="weighted-rule-table"
      aria-label="숫자 확률 업 적용 정보"
    >
      <tbody>
        <tr>
          <th scope="row">확률 업 숫자</th>
          <td>
            <strong class="weighted-target">{{ myParams.target }}</strong>
          </td>
        </tr>
        <tr>
          <th scope="row">적용 주사위 개수</th>
          <td>
            {{ weightedFaces.reduce((sum, group) => sum + group.count, 0) }}개
          </td>
        </tr>
        <tr>
          <th scope="row">확률 업 주사위에서 등장하는 숫자</th>
          <td>
            <div
              v-for="group in weightedFaces"
              :key="group.numbers.join(',')"
              class="weighted-face-group"
            >
              <span>{{ group.numbers.join(", ") }}</span><small
                v-if="weightedFaces.length > 1"
                >{{ group.count }}개</small
              >
            </div>
          </td>
        </tr>
      </tbody>
    </table>

    <template
      v-if="
        voluntary || choosingBorrow || (turn.step === 'chooseBorrow' && owner)
      "
    >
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
          >남은 시간
          {{ Math.max(0, Math.ceil((turn.deadline - now) / 1000)) }}초</span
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
          >주사위 {{ index + 1 }}: {{ name(id) }}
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
          <button
            v-if="turn.step === 'borrowPick' && owner"
            class="borrow-source special-action"
            :class="{ chosen: selectedSource === source }"
            :disabled="!canSubmit"
            @click="selectedSource = source"
          >
            {{ (picks[source] ?? -1) >= 0 ? "다시 선택" : "선택" }}
          </button>
        </div>
      </div>
      <section
        v-if="turn.step === 'borrowPick' && owner"
        class="borrow-comparison"
      >
        <h3>내 주사위</h3>
        <p>위에서 가져올 주사위를 고른 뒤, 아래에서 교체할 위치를 누르세요.</p>
        <div class="borrow-destinations">
          <button
            v-for="d in destinations"
            :key="d.slot"
            class="borrow-destination"
            :data-slot="d.slot"
            :class="{ replaced: picks.includes(d.id) }"
            :aria-label="`내 주사위 ${room.dice[d.id]}, 교체 위치 ${d.slot + 1}`"
            :disabled="!canSubmit || selectedSource === null"
            @click="assignDestination(d.id)"
          >
            <div class="special-mini-die settled">
              <DiceCube :value="room.dice[d.id] ?? 1" />
            </div>
            <template v-if="picks.includes(d.id)"
              ><span class="borrow-arrow">↓</span>
              <div class="special-mini-die settled">
                <DiceCube
                  :value="turn.borrowedDice[picks.indexOf(d.id)] ?? 1"
                /></div
            ></template>
          </button>
        </div>
      </section>
      <button
        v-if="turn.step === 'borrowPick' && owner"
        id="borrow-take"
        class="special-action borrow-confirm"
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
        class="special-dice-list updown-dice"
        aria-label="시스템이 굴린 주사위"
      >
        <span
          v-for="(value, i) in myParams.systemDice"
          :key="i"
          class="updown-die"
          :aria-label="`시스템 주사위 ${i + 1}, ${value}`"
          ><DiceFace :value="value"
        /></span>
      </div>
      <div
        v-if="special.rule === 'updown' && myParams"
        class="updown-condition"
      >
        <strong
          >기준 합계
          {{ myParams.systemDice.reduce((a, b) => a + b, 0) }}</strong
        >
        <span
          >최종 주사위 합이 기준보다
          {{ special.direction === "high" ? "크면" : "작으면" }} +{{
            special.bonus
          }}점</span
        >
        <small>동점이면 추가 점수가 없습니다.</small>
      </div>
      <p v-if="special.rule === 'allin'">
        {{ direction }}이 승리합니다. 동점자는 점수를 1/n씩 나눕니다.
      </p>
      <div v-if="special.rule === 'allin'" class="together-assignments">
        <span v-for="result in special.completed" :key="result.playerId"
          >{{ name(result.playerId) }}: Σ {{ result.sum }}</span
        >
      </div>
    </template>
  </dialog>
  <dialog ref="settlementDialog" id="allin-settlement" aria-label="올인! 결과">
    <div class="modal-top">
      <h2>올인! 결과</h2>
      <button
        class="icon-button"
        aria-label="정산 안내 닫기"
        @click="settlementDialog?.close()"
      >
        <GameIcon name="close" />
      </button>
    </div>
    <template v-if="special.settlement">
      <dl>
        <dt>승자</dt>
        <dd>{{ special.settlement.winners.map(name).join(", ") }}</dd>
        <template v-if="special.settlement.winningSum !== undefined">
          <dt>승자 총합</dt>
          <dd>{{ special.settlement.winningSum }} 점</dd>
        </template>
        <dt>이번 라운드 정산 점수</dt>
        <dd>{{ Number(special.settlement.pool.toFixed(2)) }}점</dd>
        <dt>1인당 배분 점수</dt>
        <dd>
          {{
            Number(
              (
                special.settlement.pool / special.settlement.winners.length
              ).toFixed(2),
            )
          }}점
        </dd>
      </dl>
      <button
        class="special-action modal-call"
        @click="settlementDialog?.close()"
      >
        확인
      </button>
    </template>
  </dialog>
</template>
