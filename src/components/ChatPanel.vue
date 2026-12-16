<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { EMOJIS, emojiAsset } from "../../shared/chat";
import type { ChatContent, ChatMessage } from "../../shared/chat";
const props = defineProps<{
  messages: ChatMessage[];
  connected: boolean;
  problem: string;
  selfId: string;
}>();
const emit = defineEmits<{ send: [content: ChatContent] }>();
const open = ref(false);
const picker = ref(false);
const draft = ref("");
const composing = ref(false);
const submitted = ref("");
const list = ref<HTMLElement>();
const input = ref<HTMLInputElement>();
const unread = ref(0);
const atBottom = ref(true);
const canSend = computed(() => props.connected && !!draft.value.trim());
function scrollEnd() {
  void nextTick(() => {
    if (list.value) list.value.scrollTop = list.value.scrollHeight;
  });
}
function checkScroll() {
  if (list.value) {
    atBottom.value =
      list.value.scrollHeight - list.value.scrollTop - list.value.clientHeight <
      40;
    if (atBottom.value) unread.value = 0;
  }
}
function submit() {
  if (!canSend.value || composing.value) return;
  submitted.value = draft.value.trim();
  emit("send", { kind: "text", text: submitted.value });
  draft.value = "";
  atBottom.value = true;
  scrollEnd();
}
watch(
  () => props.problem,
  (value) => {
    if (value && submitted.value && !draft.value) draft.value = submitted.value;
  },
);
watch(
  () => props.messages.at(-1)?.id,
  () => {
    const latest = props.messages.at(-1);
    if (
      latest?.playerId === props.selfId &&
      latest.content.kind === "text" &&
      latest.content.text === submitted.value
    )
      submitted.value = "";
    if (open.value && atBottom.value) scrollEnd();
    else unread.value++;
  },
);
watch(open, (value) => {
  if (value) {
    unread.value = 0;
    atBottom.value = true;
    scrollEnd();
    void nextTick(() => input.value?.focus());
  } else picker.value = false;
});
</script>

<template>
  <div class="room-chat" @keydown.stop>
    <button
      class="chat-toggle"
      aria-label="방 채팅"
      aria-controls="room-chat-panel"
      :aria-expanded="open"
      @click="open = !open"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2Z"
        />
        <path d="M7 9h10M7 13h6" />
      </svg>
      <span v-if="unread" class="chat-badge">{{
        unread > 99 ? "99+" : unread
      }}</span>
    </button>
    <section
      v-if="open"
      id="room-chat-panel"
      class="chat-panel"
      aria-label="방 채팅"
      @keydown.esc="open = false"
    >
      <header class="chat-heading">
        <div>
          <strong>방 채팅</strong
          ><small>{{
            connected
              ? "같은 방의 참가자들과 이야기해요"
              : "다시 연결하고 있어요"
          }}</small>
        </div>
        <button aria-label="채팅 닫기" @click="open = false">×</button>
      </header>
      <ol
        ref="list"
        class="chat-messages"
        aria-label="채팅 기록"
        aria-live="polite"
        aria-relevant="additions"
        @scroll="checkScroll"
      >
        <li v-if="!messages.length" class="chat-empty">
          첫 인사를 건네보세요.<br />마스코트 이모티콘도 보낼 수 있어요.
        </li>
        <li
          v-for="message in messages"
          :key="message.id"
          class="chat-message"
          :class="{ mine: message.playerId === selfId }"
          :data-message-id="message.id"
        >
          <div class="chat-author">
            {{ message.nickname
            }}<time>{{
              new Date(message.sentAt).toLocaleTimeString("ko-KR", {
                hour: "2-digit",
                minute: "2-digit",
              })
            }}</time>
          </div>
          <p v-if="message.content.kind === 'text'" class="chat-text">
            {{ message.content.text }}
          </p>
          <img
            v-else
            class="chat-emoji"
            :src="emojiAsset(message.content.emojiId)"
            :alt="
              EMOJIS.find(
                (e) =>
                  e.id ===
                  (message.content.kind === 'emoji'
                    ? message.content.emojiId
                    : ''),
              )?.label
            "
            width="112"
            height="112"
          />
        </li>
      </ol>
      <button
        v-if="unread && !atBottom"
        class="chat-new"
        @click="
          atBottom = true;
          unread = 0;
          scrollEnd();
        "
      >
        새 메시지 {{ unread }}개 ↓
      </button>
      <p v-if="problem" class="chat-error" role="alert">{{ problem }}</p>
      <div v-if="picker" class="emoji-picker" aria-label="이모티콘 선택">
        <button
          v-for="emoji in EMOJIS"
          :key="emoji.id"
          :aria-label="`${emoji.label} 이모티콘 보내기`"
          :disabled="!connected"
          @click="
            emit('send', { kind: 'emoji', emojiId: emoji.id });
            picker = false;
            atBottom = true;
            scrollEnd();
          "
        >
          <img
            :src="emojiAsset(emoji.id)"
            alt=""
            width="64"
            height="64"
          /><span>{{ emoji.label }}</span>
        </button>
      </div>
      <form class="chat-compose" @submit.prevent="submit">
        <button
          type="button"
          class="emoji-toggle"
          aria-label="이모티콘 선택"
          :aria-expanded="picker"
          @click="picker = !picker"
        >
          <img :src="emojiAsset('greeting')" alt="" width="36" height="36" />
        </button>
        <input
          ref="input"
          v-model="draft"
          aria-label="채팅 메시지"
          placeholder="메시지 입력…"
          maxlength="200"
          autocomplete="off"
          :disabled="!connected"
          @compositionstart="composing = true"
          @compositionend="composing = false"
          @keydown.enter="
            if ($event.isComposing || composing) $event.preventDefault();
          "
        />
        <button type="submit" :disabled="!canSend" class="chat-send">
          전송
        </button>
      </form>
    </section>
  </div>
</template>

<style scoped>
.room-chat {
  position: fixed;
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, env(safe-area-inset-bottom));
  z-index: 80;
  color: var(--ink);
}
.chat-toggle {
  position: relative;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  padding: 0;
  border-radius: 50%;
  background: var(--button);
  color: var(--bg);
  box-shadow: 0 4px 16px #50493f20;
}
.chat-toggle svg {
  width: 20px;
  height: 20px;
}
.chat-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 20px;
  background: var(--accent);
  color: var(--ink);
  border-radius: 12px;
  padding: 2px 6px;
  font-size: 12px;
}
.chat-panel {
  position: absolute;
  bottom: 56px;
  right: 0;
  width: min(360px, calc(100vw - 24px));
  height: min(540px, calc(100dvh - 100px));
  display: flex;
  flex-direction: column;
  background: var(--bg);
  border: 1px solid var(--panel);
  border-radius: 18px;
  box-shadow: 0 8px 40px #50493f24;
  overflow: hidden;
}
.chat-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px;
  border-bottom: 1px solid var(--panel);
}
.chat-heading small {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  opacity: 0.7;
}
.chat-heading button {
  background: transparent;
  font-size: 26px;
  width: 36px;
  height: 36px;
}
.chat-messages {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px;
  margin: 0;
  list-style: none;
}
.chat-empty {
  text-align: center;
  font-size: 13px;
  line-height: 1.8;
  opacity: 0.65;
  padding-top: 50px;
}
.chat-message {
  margin-bottom: 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.chat-message.mine {
  align-items: flex-end;
}
.chat-author {
  display: flex;
  gap: 8px;
  font-size: 12px;
  margin-bottom: 5px;
}
.chat-author time {
  opacity: 0.55;
  font-size: 11px;
}
.chat-text {
  margin: 0;
  max-width: 90%;
  padding: 9px 12px;
  background: var(--panel);
  border-radius: 3px 12px 12px;
  overflow-wrap: anywhere;
  font-size: 14px;
  line-height: 1.5;
}
.mine .chat-text {
  background: #f8dfa9;
  border-radius: 12px 3px 12px 12px;
}
.chat-emoji {
  object-fit: contain;
}
.chat-compose {
  display: flex;
  gap: 6px;
  align-items: center;
  padding: 10px;
  border-top: 1px solid var(--panel);
}
.chat-compose input {
  flex: 1;
  min-width: 0;
  width: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  padding: 10px 4px;
  font: inherit;
  font-size: 16px;
}
.emoji-toggle {
  width: 40px;
  height: 44px;
  background: transparent;
  padding: 0;
}
.chat-send {
  background: var(--button);
  color: var(--bg);
  border-radius: 10px;
  padding: 12px;
}
.chat-send:disabled {
  opacity: 0.4;
}
.emoji-picker {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  padding: 8px;
  gap: 4px;
  border-top: 1px solid var(--panel);
}
.emoji-picker button {
  display: flex;
  flex-direction: column;
  align-items: center;
  background: transparent;
  padding: 4px;
  border-radius: 8px;
  font-size: 11px;
}
.emoji-picker button:hover {
  background: var(--panel);
}
.emoji-picker img {
  width: 56px;
  height: 56px;
  object-fit: contain;
}
.chat-error {
  margin: 0;
  padding: 8px 12px;
  color: #ad483a;
  font-size: 12px;
}
.chat-new {
  background: #f8dfa9;
  padding: 8px;
  font-size: 12px;
}
@media (max-width: 600px) {
  .room-chat {
    right: 12px;
    bottom: max(10px, env(safe-area-inset-bottom));
  }
  .chat-panel {
    height: min(500px, calc(100dvh - 88px));
  }
}
</style>
