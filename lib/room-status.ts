import type { SpaceKind } from "../app/map-3d/campus-data";

/** Matches `GET /api/rooms` in docs/ARCHITECTURE.md. */
export type RoomStatusValue = "empty" | "occupied" | "unknown";

export type RoomStatus = {
  roomId: string;
  status: RoomStatusValue;
  count: number | null;
  capacity: number | null;
  updatedAt: string;
};

/** After this long without an update, a room's data counts as missing. */
export const staleAfterMs = 2 * 60 * 1000;

/**
 * The status to show right now. Missing or stale data is always `unknown`,
 * because showing a room as free when it isn't is the worst mistake the app can make.
 */
export function currentStatus(status: RoomStatus | undefined, now: number): RoomStatusValue {
  if (!status) return "unknown";
  const updated = Date.parse(status.updatedAt);
  if (Number.isNaN(updated) || now - updated > staleAfterMs) return "unknown";
  return status.status;
}

export type StatusDisplay = {
  label: string;
  tone: "free" | "busy" | "none";
};

/**
 * Small rooms show Free / In use. Large areas almost always have someone in them,
 * so presence alone says nothing: they show a fill level only once a real count exists.
 */
export function statusDisplay(kind: SpaceKind, value: RoomStatusValue, status?: RoomStatus): StatusDisplay {
  if (value === "unknown") return { label: "No data", tone: "none" };
  if (kind === "room") return value === "empty" ? { label: "Free", tone: "free" } : { label: "In use", tone: "busy" };
  if (value === "empty") return { label: "Empty", tone: "free" };
  if (status?.count != null && status.capacity) {
    const percent = Math.min(100, Math.round((status.count / status.capacity) * 100));
    return { label: `${percent}% full`, tone: percent >= 80 ? "busy" : "free" };
  }
  return { label: "No count yet", tone: "none" };
}

/**
 * Sample data until `GET /api/rooms` exists. The UI labels it as sample data.
 * Replace the caller with a fetch; the shape stays the same.
 */
export function sampleRoomStatuses(now: number): RoomStatus[] {
  const updatedAt = new Date(now).toISOString();
  return [
    { roomId: "central-library/2F/group-study-room-1", status: "empty", count: null, capacity: null, updatedAt },
    { roomId: "central-library/2F/group-study-room-2", status: "occupied", count: null, capacity: null, updatedAt },
  ];
}
