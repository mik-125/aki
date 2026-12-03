export const days = [
  ["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"],
] as const;

export const periods = [
  [1, "08:50", "10:30"], [2, "10:40", "12:20"], [3, "13:10", "14:50"], [4, "15:05", "16:45"],
  [5, "17:00", "18:40"], [6, "18:55", "20:35"], [7, "20:45", "21:35"],
] as const;

export const officialTimetable = "https://www.waseda.jp/top/en/about/work/organizations/academic-affairs-division/academic-calendar";
export const timetableKey = "aki-illustrated-map:timetable:v1";
export const classLimit = 80;
export const courseLimit = 64;
export const nameLimit = 40;

export type Day = typeof days[number][0];
export type Period = typeof periods[number][0];
export type Slot = `${Day}-${Period}`;
export type ClassEntry = { title: string; course: string };
export type Week = Partial<Record<Slot, ClassEntry>>;
export type Snapshot = { id: string; name: string; week: Week; savedAt: number };
export type TimetableState = { id: string; personal: Snapshot | null; friends: Snapshot[] };
export type Invite = Snapshot & { to?: string };

export function slot(day: Day, period: Period): Slot {
  return `${day}-${period}`;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
const validId = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{32}$/.test(value);

function cleanText(value: unknown, limit: number) {
  return typeof value === "string" && value.length <= limit ? value.trim() : undefined;
}

function normalizeWeek(value: unknown): Week | undefined {
  if (!record(value)) return;
  const week: Week = {};
  for (const [day] of days) for (const [period] of periods) {
    const id = slot(day, period);
    if (!(id in value)) continue;
    const entry = value[id];
    if (!record(entry)) return;
    const title = cleanText(entry.title, classLimit);
    const course = cleanText(entry.course, courseLimit);
    if (!title || course === undefined) return;
    week[id] = { title, course };
  }
  return week;
}

function normalizeSnapshot(value: unknown, requireName: boolean): Snapshot | undefined {
  if (!record(value) || !validId(value.id) || typeof value.savedAt !== "number"
    || !Number.isSafeInteger(value.savedAt) || value.savedAt < 0 || value.savedAt > 8.64e15) return;
  const name = cleanText(value.name, nameLimit);
  const week = normalizeWeek(value.week);
  if (name === undefined || (requireName && !name) || !week) return;
  return { id: value.id, name, week, savedAt: value.savedAt };
}

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, "0")).join("");
}

export function readTimetable(): TimetableState {
  try {
    const input: unknown = JSON.parse(localStorage.getItem(timetableKey) ?? "null");
    if (record(input) && validId(input.id)) {
      const own = normalizeSnapshot(input.personal, false);
      const friends = new Map<string, Snapshot>();
      if (Array.isArray(input.friends)) for (const value of input.friends) {
        const friend = normalizeSnapshot(value, true);
        if (friend && friend.id !== input.id) friends.set(friend.id, friend);
      }
      return { id: input.id, personal: own?.id === input.id ? own : null, friends: [...friends.values()] };
    }
  } catch {
    // A missing or inaccessible local store starts with a new timetable.
  }
  return { id: newId(), personal: null, friends: [] };
}

export function timetableUrl(url = new URL(window.location.href)) {
  url.searchParams.set("view", "timetable");
  return url;
}

export function isTimetableUrl() {
  const url = new URL(window.location.href);
  return url.searchParams.get("view") === "timetable" || url.hash.startsWith("#invite=");
}

const maxEncodedSize = 36_000;
const maxDecodedSize = 28_000;

async function readLimited(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const output = new Uint8Array(maxDecodedSize);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return output.subarray(0, length);
      if (length + value.length > output.length) throw new Error("Invite is too large");
      output.set(value, length);
      length += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function makeInvite(snapshot: Snapshot, to?: string) {
  if (!snapshot.name) throw new Error("Add a display name before sharing.");
  const bytes = new TextEncoder().encode(JSON.stringify({ ...snapshot, to }));
  const compressed = typeof CompressionStream === "function"
    ? await readLimited(new Response(bytes).body!.pipeThrough(new CompressionStream("deflate")))
    : bytes;
  const shrink = compressed.length < bytes.length;
  const encoded = btoa(String.fromCharCode(...(shrink ? compressed : bytes)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const url = timetableUrl();
  url.hash = `invite=1${shrink ? "z" : "u"}.${encoded}`;
  return url.href;
}

export async function parseInvite(hash: string): Promise<Invite> {
  if (hash.length > maxEncodedSize) throw new Error("Invite is too large");
  const match = /^#invite=1([zu])\.([A-Za-z0-9_-]+)$/.exec(hash);
  if (!match) throw new Error("Invalid invite");
  const bytes = Uint8Array.from(atob(match[2].replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
  const decoded = match[1] === "z"
    ? await readLimited(new Response(bytes).body!.pipeThrough(new DecompressionStream("deflate")))
    : bytes;
  const input: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(decoded));
  const snapshot = normalizeSnapshot(input, true);
  if (!snapshot || !record(input) || (input.to !== undefined && !validId(input.to))) throw new Error("Invalid invite");
  return { ...snapshot, to: validId(input.to) ? input.to : undefined };
}
