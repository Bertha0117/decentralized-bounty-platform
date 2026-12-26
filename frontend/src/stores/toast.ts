import { defineStore } from "pinia";
import { uid } from "@/utils/format";

export type ToastType = "success" | "error" | "info" | "warning";

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

export const useToastStore = defineStore("toast", {
  state: () => ({
    items: [] as ToastItem[],
  }),
  actions: {
    push(type: ToastType, title: string, message?: string, duration = 4200) {
      const id = uid("toast");
      this.items.push({ id, type, title, message });
      if (typeof window !== "undefined") {
        window.setTimeout(() => this.dismiss(id), duration);
      }
      return id;
    },
    success(title: string, message?: string) {
      return this.push("success", title, message);
    },
    error(title: string, message?: string) {
      return this.push("error", title, message, 6000);
    },
    info(title: string, message?: string) {
      return this.push("info", title, message);
    },
    warning(title: string, message?: string) {
      return this.push("warning", title, message);
    },
    dismiss(id: string) {
      this.items = this.items.filter((t) => t.id !== id);
    },
  },
});
