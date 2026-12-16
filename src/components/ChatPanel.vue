<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import GameIcon from "./GameIcon.vue";
import {
  EMOJIS,
  emojiAsset,
  chatEntries,
  chatSummary,
} from "../../shared/chat";
import type { ChatContent, ChatMessage } from "../../shared/chat";
const props = defineProps<{
  messages: ChatMessage[];
  connected: boolean;
  problem: string;
  selfId: string;
  liveMessages: ChatMessage[];
}>();
const emit = defineEmits<{ send: [content: ChatContent, replyTo?: string] }>();
const open = ref(false);
const entries = computed(() => chatEntries(props.messages));
const replyTarget = ref<ChatMessage | null>(null);
const previews = ref<{ message: ChatMessage; expiresAt: number }[]>([]);
const clock = ref(Date.now());
let clockTimer: ReturnType<typeof setInterval>;
onMounted(() => {
  clockTimer = setInterval(() => {
    clock.value = Date.now();
    previews.value = previews.value.filter(
      (item) => item.expiresAt > clock.value,
    );
  }, 200);
});
onUnmounted(() => clearInterval(clockTimer));
watch(
  () => props.liveMessages,
  (messages, previous) => {
    const known = new Set(previous?.map((message) => message.id));
    const incoming = messages.filter(
      (message) => !known.has(message.id) && message.playerId !== props.selfId,
    );
    if (!open.value)
      previews.value = [
        ...previews.value,
        ...incoming.map((message) => ({
          message,
          expiresAt: Date.now() + 6500,
        })),
      ].slice(-5);
  },
);
function beginReply(message: ChatMessage) {
  replyTarget.value = message;
  void nextTick(() => input.value?.focus());
}
function sendContent(content: ChatContent) {
  emit("send", content, replyTarget.value?.id);
  replyTarget.value = null;
}
function jumpToReply(id: string) {
  const target = list.value?.querySelector<HTMLElement>(
    `[data-message-id="${CSS.escape(id)}"]`,
  );
  target?.scrollIntoView({ block: "center", behavior: "smooth" });
  target?.animate(
    [{ backgroundColor: "#edac4544" }, { backgroundColor: "transparent" }],
    { duration: 1200 },
  );
}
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
  sendContent({ kind: "text", text: submitted.value });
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
    previews.value = [];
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
    <TransitionGroup
      v-if="!open"
      name="chat-peek"
      tag="ol"
      class="chat-previews"
      aria-label="새 채팅 미리보기"
      aria-live="polite"
    >
      <li
        v-for="item in previews"
        :key="item.message.id"
        class="chat-preview"
        :class="{
          fading: item.expiresAt - clock < 1200,
          'emoji-preview': item.message.content.kind === 'emoji',
        }"
        @click="open = true"
      >
        <strong>{{ item.message.nickname }}</strong>
        <span v-if="item.message.content.kind === 'text'">{{
          item.message.content.text
        }}</span>
        <img
          v-else
          :src="emojiAsset(item.message.content.emojiId)"
          :alt="chatSummary(item.message.content)"
          width="56"
          height="56"
        />
      </li>
    </TransitionGroup>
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
          v-for="{ message, showMeta } in entries"
          :key="message.id"
          class="chat-message"
          :class="{
            mine: message.playerId === selfId,
            continuation: !showMeta,
          }"
          :data-message-id="message.id"
        >
          <div v-if="showMeta" class="chat-author">
            {{ message.nickname
            }}<time>{{
              new Date(message.sentAt).toLocaleTimeString("ko-KR", {
                hour: "2-digit",
                minute: "2-digit",
              })
            }}</time>
          </div>
          <button
            v-if="message.reply"
            class="chat-quote"
            :aria-label="`${message.reply.nickname}님의 원문 보기`"
            @click="jumpToReply(message.reply.id)"
          >
            <GameIcon name="reply" /><span
              ><strong>{{ message.reply.nickname }}</strong
              >{{ chatSummary(message.reply.content) }}</span
            >
          </button>
          <div class="chat-message-body">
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
            <button
              class="chat-reply-action"
              :aria-label="`${message.nickname}님의 메시지에 답장`"
              @click="beginReply(message)"
            >
              <GameIcon name="reply" />
            </button>
          </div>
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
            sendContent({ kind: 'emoji', emojiId: emoji.id });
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
      <div v-if="replyTarget" class="chat-reply-draft">
        <GameIcon name="reply" /><span
          ><strong>{{ replyTarget.nickname }}님에게 답장</strong
          >{{ chatSummary(replyTarget.content) }}</span
        ><button aria-label="답장 취소" @click="replyTarget = null">
          <GameIcon name="close" />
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
        <button
          type="submit"
          :disabled="!canSend"
          class="chat-send"
          aria-label="메시지 전송"
        >
          <GameIcon name="send" />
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
  max-width: 100%;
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
  display: grid;
  place-items: center;
  flex: 0 0 40px;
  width: 40px;
  height: 40px;
  background: var(--button);
  color: var(--bg);
  border-radius: 50%;
  padding: 0;
}
.chat-send:disabled {
  opacity: 0.4;
}
.chat-send svg {
  display: block;
  width: 20px;
  height: 20px;
  margin: 0;
  transform: rotate(90deg);
  transform-origin: center;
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
  background: light-dark(#e9e9e7, #454441);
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

.chat-compose input {
  border-radius: 0;
  border-bottom: 2px solid transparent;
  outline: none;
  box-shadow: none;
}
.chat-compose input:focus {
  outline: none;
  box-shadow: none;
  border-bottom-color: var(--accent);
}
:global([data-theme="dark"] .room-chat .mine .chat-text) {
  color: #171717;
}
.chat-message.continuation {
  margin-top: -12px;
}
.chat-message-body {
  display: flex;
  gap: 6px;
  align-items: center;
  max-width: 100%;
}
.mine .chat-message-body {
  flex-direction: row-reverse;
}
.chat-reply-action {
  flex: 0 0 28px;
  width: 28px;
  height: 28px;
  padding: 4px;
  border-radius: 50%;
  background: transparent;
  opacity: 0;
}
.chat-reply-action svg {
  width: 18px;
  height: 18px;
}
.chat-message:hover .chat-reply-action,
.chat-reply-action:focus-visible {
  opacity: 0.7;
}
@media (hover: none) {
  .chat-reply-action {
    opacity: 0.6;
  }
}
.chat-quote,
.chat-reply-draft {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  background: transparent;
  font-size: 12px;
  text-align: left;
  padding: 6px 8px;
  border-left: 2px solid var(--accent);
}
.chat-quote span,
.chat-reply-draft span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chat-quote strong,
.chat-reply-draft strong {
  display: block;
  margin-bottom: 3px;
}
.chat-quote svg,
.chat-reply-draft svg {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
}
.chat-reply-draft {
  margin: 8px 12px 0;
}
.chat-reply-draft button {
  margin-left: auto;
  padding: 6px;
  background: transparent;
}
.chat-previews {
  position: absolute;
  bottom: 58px;
  right: 0;
  width: min(280px, calc(100vw - 24px));
  list-style: none;
  padding: 0 0 8px;
  margin: 0;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 14px;
  pointer-events: none;
  max-height: calc(100dvh - 90px);
  overflow: hidden;
}
.chat-preview {
  --preview-fill: rgb(248 223 169 / 88%);
  position: relative;
  align-self: flex-end;
  flex-shrink: 0;
  width: fit-content;
  max-width: 100%;
  min-width: 0;
  padding: 10px 14px;
  border-radius: 14px;
  background: var(--preview-fill);
  color: #50493f;
  border: 0;
  box-shadow: 0 3px 16px #0001;
  pointer-events: auto;
  cursor: pointer;
  transition: opacity 1.2s ease;
}
.chat-preview:not(.emoji-preview):last-child {
  border-bottom-right-radius: 0;
}
.chat-preview:not(.emoji-preview):last-child::after {
  content: "";
  position: absolute;
  right: 0;
  bottom: -8px;
  border-left: 10px solid transparent;
  border-top: 8px solid var(--preview-fill);
  pointer-events: none;
}
.chat-preview strong {
  display: block;
  font-size: 11px;
  opacity: 0.65;
  margin-bottom: 4px;
}
.chat-preview span {
  display: block;
  overflow-wrap: anywhere;
  font-size: 13px;
}
.chat-preview strong {
  overflow-wrap: anywhere;
}
.chat-preview.emoji-preview {
  padding: 0;
  background: transparent;
  box-shadow: none;
  color: var(--ink);
}
.chat-preview img {
  display: block;
  object-fit: contain;
}
.chat-preview.fading {
  opacity: 0;
  pointer-events: none;
}
.chat-peek-enter-active,
.chat-peek-leave-active,
.chat-peek-move {
  transition:
    opacity 0.25s,
    transform 0.25s;
}
.chat-peek-enter-from,
.chat-peek-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
@media (prefers-reduced-motion: reduce) {
  .chat-preview,
  .chat-peek-enter-active,
  .chat-peek-leave-active,
  .chat-peek-move {
    transition: none;
  }
}
</style>
