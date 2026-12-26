import { defineStore } from "pinia";
import { CONFIRMATIONS_REQUIRED } from "@/config/network";
import type { TxOutcome } from "@/stores/demo";
import { randomHex32 } from "@/utils/format";

export interface TxStepInput {
  label: string;
  detail?: string;
}

export interface TxStepState extends TxStepInput {
  status: "pending" | "active" | "done" | "error";
}

export type TxRunStatus = "idle" | "running" | "success" | "error";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface LiveTxController {
  setStep: (index: number, detail?: string) => void;
  succeed: (txHash: string, blockNumber?: number | null) => void;
  fail: (message: string) => void;
}

export const useTxStore = defineStore("tx", {
  state: () => ({
    visible: false,
    status: "idle" as TxRunStatus,
    title: "",
    subtitle: "",
    steps: [] as TxStepState[],
    currentStep: 0,
    txHash: null as string | null,
    blockNumber: null as number | null,
    confirmations: 0,
    requiredConfirmations: CONFIRMATIONS_REQUIRED,
    errorMessage: "",
  }),
  getters: {
    isRunning: (state) => state.status === "running",
  },
  actions: {
    start(config: { title: string; subtitle?: string; steps: TxStepInput[]; confirmations?: number }) {
      this.visible = true;
      this.status = "running";
      this.title = config.title;
      this.subtitle = config.subtitle || "";
      this.steps = config.steps.map((s) => ({ ...s, status: "pending" }));
      this.currentStep = 0;
      this.txHash = null;
      this.blockNumber = null;
      this.confirmations = 0;
      this.requiredConfirmations = config.confirmations ?? CONFIRMATIONS_REQUIRED;
      this.errorMessage = "";
      if (this.steps.length) this.steps[0].status = "active";
    },
    setStep(index: number, detail?: string) {
      this.steps.forEach((step, i) => {
        step.status = i < index ? "done" : i === index ? "active" : "pending";
        if (i === index && detail) step.detail = detail;
      });
      this.currentStep = Math.max(0, Math.min(index, this.steps.length - 1));
    },
    succeed(txHash: string, blockNumber?: number | null) {
      this.steps.forEach((s) => (s.status = "done"));
      this.txHash = txHash;
      this.blockNumber = blockNumber ?? null;
      this.confirmations = this.requiredConfirmations;
      this.currentStep = Math.max(0, this.steps.length - 1);
      this.status = "success";
    },
    fail(message: string) {
      if (this.steps[this.currentStep]) this.steps[this.currentStep].status = "error";
      this.errorMessage = message || "交易失败";
      this.status = "error";
    },
    hide() {
      this.visible = false;
      this.status = "idle";
    },
    liveController(): LiveTxController {
      return {
        setStep: (index, detail) => this.setStep(index, detail),
        succeed: (txHash, blockNumber) => this.succeed(txHash, blockNumber),
        fail: (message) => this.fail(message),
      };
    },
    async runDemo<T extends TxOutcome>(
      config: {
        title: string;
        subtitle?: string;
        steps: TxStepInput[];
        action: () => T | Promise<T>;
        delayMs?: number;
        confirmations?: number;
      }
    ): Promise<{ ok: boolean; result?: T; error?: string }> {
      this.start({
        title: config.title,
        subtitle: config.subtitle,
        steps: config.steps,
        confirmations: config.confirmations,
      });
      try {
        for (let i = 0; i < this.steps.length; i += 1) {
          this.setStep(i);
          await sleep(config.delayMs ?? 560);
        }
        const result = await config.action();
        const txHash = result?.txHash || randomHex32();
        const block = typeof result?.blockNumber === "number" ? result.blockNumber : this.blockNumber;
        this.succeed(txHash, block);
        return { ok: true, result };
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : String(e);
        this.fail(message);
        return { ok: false, error: message };
      }
    },
  },
});
