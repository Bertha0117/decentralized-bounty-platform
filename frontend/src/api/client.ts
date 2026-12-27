import axios, { type AxiosError, type AxiosRequestConfig } from "axios";
import { API_BASE_URL } from "@/config/network";

export interface ApiEnvelope<T> {
  code: string;
  message: string;
  data: T;
  requestId?: string;
}

export class ApiError extends Error {
  code: string;
  status: number;
  requestId?: string;

  constructor(message: string, code = "API_ERROR", status = 0, requestId?: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 8000,
  headers: { "Content-Type": "application/json" },
});

export function isTokenExpired(token: string, now = Date.now()): boolean {
  const parts = token.split(".");
  if (parts.length !== 3) return true;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="))) as {
      exp?: unknown;
    };
    return typeof payload.exp !== "number" || payload.exp * 1000 <= now;
  } catch {
    return true;
  }
}

http.interceptors.request.use((config) => {
  try {
    const token = typeof localStorage !== "undefined" ? localStorage.getItem("bounty-dao-token") : null;
    if (token && isTokenExpired(token)) {
      localStorage.removeItem("bounty-dao-token");
    } else if (token && !config.headers.Authorization) {
      config.headers.Authorization = "Bearer " + token;
    }
  } catch {
    /* ignore */
  }
  return config;
});

async function request<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const res = await http.request<ApiEnvelope<T> | T>(config);
    const body = res.data as ApiEnvelope<T> | T;
    if (body && typeof body === "object" && "code" in (body as Record<string, unknown>)) {
      const env = body as ApiEnvelope<T>;
      if (env.code !== "OK") {
        throw new ApiError(env.message || "请求失败", env.code || "API_ERROR", res.status, env.requestId);
      }
      return env.data;
    }
    return body as T;
  } catch (e: unknown) {
    if (e instanceof ApiError) throw e;
    const ax = e as AxiosError<ApiEnvelope<unknown> | Blob>;
    let rawData: ApiEnvelope<unknown> | Blob | undefined = ax.response?.data;
    if (rawData instanceof Blob) {
      try {
        rawData = JSON.parse(await rawData.text()) as ApiEnvelope<unknown>;
      } catch {
        rawData = undefined;
      }
    }
    const data = rawData as ApiEnvelope<unknown> | undefined;
    const status = ax.response?.status || 0;
    if (status === 401 && typeof window !== "undefined") {
      try {
        localStorage.removeItem("bounty-dao-token");
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new CustomEvent("bounty-dao-unauthorized"));
    }
    throw new ApiError(
      data?.message || ax.message || "网络请求失败",
      data?.code || (status ? "HTTP_" + status : "NETWORK_ERROR"),
      status,
      data?.requestId
    );
  }
}

export const api = {
  get<T>(url: string, params?: Record<string, unknown>, timeout?: number): Promise<T> {
    const cleaned: Record<string, unknown> = {};
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") cleaned[k] = v;
      });
    }
    return request<T>({ method: "GET", url, params: cleaned, timeout });
  },
  getBlob(url: string, timeout = 8000): Promise<Blob> {
    return request<Blob>({ method: "GET", url, responseType: "blob", timeout });
  },
  post<T>(url: string, data?: unknown, timeout?: number): Promise<T> {
    return request<T>({ method: "POST", url, data, timeout });
  },
  put<T>(url: string, data?: unknown, timeout?: number): Promise<T> {
    return request<T>({ method: "PUT", url, data, timeout });
  },
  patch<T>(url: string, data?: unknown, timeout?: number): Promise<T> {
    return request<T>({ method: "PATCH", url, data, timeout });
  },
  upload<T>(url: string, form: FormData, timeout = 30000): Promise<T> {
    return request<T>({
      method: "POST",
      url,
      data: form,
      timeout,
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
};
