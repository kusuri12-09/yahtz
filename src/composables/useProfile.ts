import { ref, watch } from "vue";

export function useProfile() {
  let saved = "";
  try {
    saved = localStorage.getItem("yacht-nickname") ?? "";
  } catch {
    /* Optional local preferences. */
  }
  const nickname = ref(saved.replace(/\p{C}/gu, "").slice(0, 20));
  watch(
    nickname,
    (value) => {
      try {
        localStorage.setItem(
          "yacht-nickname",
          value.replace(/\p{C}/gu, "").slice(0, 20),
        );
      } catch {
        /* Optional local preferences. */
      }
    },
    { flush: "sync" },
  );
  return { nickname };
}
