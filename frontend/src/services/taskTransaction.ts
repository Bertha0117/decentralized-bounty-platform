import type { TaskTransactionResult } from "@/api";

export interface TaskTransactionClient {
  registerTaskTransaction: (
    taskId: string,
    payload: { action: string; txHash: string; snapshotId?: string }
  ) => Promise<TaskTransactionResult>;
  getTaskTransaction: (taskId: string, txHash: string) => Promise<TaskTransactionResult>;
}

export interface TaskTransactionWaitOptions {
  attempts?: number;
  intervalMs?: number;
  timeoutSeconds?: number;
  sleep?: (ms: number) => Promise<void>;
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export async function registerAndWaitForTask(
  taskId: string,
  action: string,
  txHash: string,
  snapshotId: string | undefined,
  client: TaskTransactionClient,
  options: TaskTransactionWaitOptions = {}
): Promise<TaskTransactionResult> {
  const attempts = options.attempts ?? 30;
  const intervalMs = options.intervalMs ?? 2000;
  const timeoutSeconds = options.timeoutSeconds ?? 60;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let registration: TaskTransactionResult;
  try {
    registration = await client.registerTaskTransaction(taskId, { action, txHash, snapshotId });
  } catch (e) {
    throw new Error("后端交易登记失败：" + errorMessage(e));
  }
  const registrationStatus = String(registration.status ?? "");
  if (registrationStatus === "FAILED" || registrationStatus === "REORGED") {
    throw new Error(String(registration.failureReason || "") || "交易核验未通过：" + registrationStatus);
  }
  if (registrationStatus === "CONFIRMED") return registration;

  let lastPollError = "";
  for (let i = 0; i < attempts; i += 1) {
    let result: TaskTransactionResult | null = null;
    try {
      result = await client.getTaskTransaction(taskId, txHash);
      lastPollError = "";
    } catch (e) {
      lastPollError = errorMessage(e);
    }
    if (result) {
      const status = String(result.status ?? "");
      if (status === "FAILED" || status === "REORGED") {
        throw new Error(String(result.failureReason || "") || "交易核验未通过：" + status);
      }
      if (status === "CONFIRMED") return result;
      if (status !== "PENDING") throw new Error("后端返回了未知交易状态：" + (status || "空状态"));
    }
    if (i < attempts - 1) await sleep(intervalMs);
  }
  throw new Error(
    "交易已上链，但后端在 " +
      timeoutSeconds +
      " 秒内未完成核验确认（交易 " +
      txHash.slice(0, 10) +
      "…）。" +
      (lastPollError ? "最近一次查询错误：" + lastPollError : "请稍后刷新任务状态。")
  );
}
