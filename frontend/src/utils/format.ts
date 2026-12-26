import { formatUnits, keccak256, parseUnits, randomBytes, sha256, toUtf8Bytes } from "ethers";

export function formatToken(
  value: string | bigint | null | undefined,
  decimals: number,
  digits = 2,
  trim = false
): string {
  if (value === null || value === undefined || value === "") return "0";
  let raw = "0";
  try {
    raw = formatUnits(BigInt(value), decimals);
  } catch {
    return "0";
  }
  const [intPartRaw, fracRaw = ""] = raw.split(".");
  let intPart = intPartRaw;
  try {
    intPart = BigInt(intPartRaw).toLocaleString("en-US");
  } catch {
    /* keep raw */
  }
  if (digits <= 0) return intPart;
  let frac = (fracRaw + "0".repeat(digits)).slice(0, digits);
  if (trim) frac = frac.replace(/0+$/, "");
  return frac ? intPart + "." + frac : intPart;
}

export function parseToken(input: string, decimals: number): bigint {
  const cleaned = String(input ?? "").replace(/,/g, "").trim();
  if (!cleaned) return 0n;
  return parseUnits(cleaned, decimals);
}

export function toNumber(value: string | bigint | null | undefined, decimals: number): number {
  if (value === null || value === undefined || value === "") return 0;
  try {
    return Number(formatUnits(BigInt(value), decimals));
  } catch {
    return 0;
  }
}

export function compactNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e8) return (value / 1e8).toFixed(2) + " 亿";
  if (abs >= 1e4) return (value / 1e4).toFixed(1) + " 万";
  if (abs >= 1e3) return value.toLocaleString("en-US");
  return String(Math.round(value * 100) / 100);
}

export function shortAddress(address: string | null | undefined, lead = 4, tail = 4): string {
  if (!address) return "—";
  if (address.length <= lead + tail + 2) return address;
  return address.slice(0, 2 + lead) + "…" + address.slice(-tail);
}

export function shortHash(hash: string | null | undefined, chars = 5): string {
  if (!hash) return "—";
  if (hash.length <= chars * 2 + 4) return hash;
  return hash.slice(0, 2 + chars) + "…" + hash.slice(-chars);
}

function toDate(value: string | number | Date): Date {
  if (value instanceof Date) return value;
  if (typeof value === "number") {
    const ms = value < 1e12 ? value * 1000 : value;
    return new Date(ms);
  }
  return new Date(value);
}

const dtfFull = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const dtfShort = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const dtfDate = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function formatDateTime(value: string | number | Date): string {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "—";
  return dtfFull.format(d).replace(/\//g, "-");
}

export function formatDateTimeShort(value: string | number | Date): string {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "—";
  return dtfShort.format(d).replace(/\//g, "-");
}

export function formatDate(value: string | number | Date): string {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "—";
  return dtfDate.format(d).replace(/\//g, "-");
}

export function formatTimeLeft(deadlineSec: number, nowMs = Date.now()): string {
  const diff = deadlineSec - Math.floor(nowMs / 1000);
  const abs = Math.abs(diff);
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  let text = "";
  if (days > 0) text = days + " 天" + (hours > 0 ? " " + hours + " 小时" : "");
  else if (hours > 0) text = hours + " 小时" + (mins > 0 ? " " + mins + " 分" : "");
  else if (mins > 0) text = mins + " 分钟";
  else text = "不到 1 分钟";
  return diff >= 0 ? "剩余 " + text : "已截止 " + text;
}

export function formatRelative(value: string | number | Date, nowMs = Date.now()): string {
  const d = toDate(value);
  const diff = nowMs - d.getTime();
  if (Number.isNaN(diff)) return "—";
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return Math.floor(diff / 60_000) + " 分钟前";
  if (diff < 86_400_000) return Math.floor(diff / 3_600_000) + " 小时前";
  if (diff < 7 * 86_400_000) return Math.floor(diff / 86_400_000) + " 天前";
  return formatDateTimeShort(d);
}

export function unixToInputDateTime(sec: number): string {
  const d = new Date(sec * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    d.getFullYear() +
    "-" +
    pad(d.getMonth() + 1) +
    "-" +
    pad(d.getDate()) +
    "T" +
    pad(d.getHours()) +
    ":" +
    pad(d.getMinutes())
  );
}

export function inputDateTimeToUnix(value: string): number {
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

export function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

export function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

export function bytes32FromText(text: string): string {
  return keccak256(toUtf8Bytes(text));
}

export function sha256Bytes32(text: string): string {
  return sha256(toUtf8Bytes(text));
}

export function randomHex32(): string {
  return "0x" + Array.from(randomBytes(32), (b) => b.toString(16).padStart(2, "0")).join("");
}

let uidCounter = 0;
export function uid(prefix = "id"): string {
  uidCounter += 1;
  return prefix + "-" + Date.now().toString(36) + "-" + uidCounter.toString(36);
}

export function normalizeHex(value: string): string {
  return value.trim().toLowerCase();
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
