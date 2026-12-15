<script setup lang="ts">
import { useTemplateRef } from "vue";
import { SPECIAL_RULES } from "../../shared/specialRules";
import GameIcon from "./GameIcon.vue";
const dialog = useTemplateRef<HTMLDialogElement>("dialog");
const emphasis =
  /(\d+(?:\.\d+)?(?:~\d+)?\s*(?:개씩|개 이상|개|칸|페이즈|페이즈|명 미만|명|점|배)|고정됩니다|굴릴 수 없으며|참여자마다 다릅니다|건드릴 수 없습니다|한 번도 사용하지 않을 경우|배치대 여부와 관계없이|모든 참여자|남는 것 없이|무조건|제한이 없으며|별도 이벤트|영향을 주지 않습니다|더 크면\(작으면\)|가장 큰\(작은\)|모든 점수)/g;
function segments(description: string) {
  return description
    .split(emphasis)
    .filter(Boolean)
    .map((text, index) => ({
      text,
      important: new RegExp(`^(?:${emphasis.source})$`).test(text),
      index,
    }));
}
defineExpose({ open: () => dialog.value?.showModal() });
</script>
<template>
  <dialog
    ref="dialog"
    id="rules-catalog"
    aria-label="스페셜 룰 리스트"
    @click="$event.target === dialog && dialog?.close()"
  >
    <div class="modal-top">
      <h2>Special Rule</h2>
      <button
        class="icon-button"
        aria-label="스페셜 룰 리스트 닫기"
        @click="dialog?.close()"
      >
        <GameIcon name="close" />
      </button>
    </div>
    <div class="rules-grid">
      <article
        v-for="rule in SPECIAL_RULES"
        :key="rule.id"
        class="rule-description"
      >
        <h3>{{ rule.title }}</h3>
        <div class="rule-body" tabindex="0" :aria-label="`${rule.title} 설명`">
          <p>
            <template
              v-for="part in segments(rule.description)"
              :key="part.index"
              ><strong v-if="part.important">{{ part.text }}</strong
              ><template v-else>{{ part.text }}</template></template
            >
          </p>
        </div>
      </article>
    </div>
  </dialog>
</template>
