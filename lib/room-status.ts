import type { SpaceKind } from "../app/map-3d/campus-data";

/** Sensor presence, matching `GET /api/rooms` in docs/ARCHITECTURE.md. */
export type RoomStatusValue = "empty" | "occupied" | "unknown";

/** The five occupancy levels the app shows, from least to most crowded. */
export const occupancyLevels = ["empty", "quiet", "moderate", "busy", "full"] as const;
export type OccupancyLevel = (typeof occupancyLevels)[number];

export const levelLabels: Record<OccupancyLevel, string> = {
  empty: "Empty",
  quiet: "Quiet",
  moderate: "Moderate",
  busy: "Busy",
  full: "Full",
};

export type RoomStatus = {
  roomId: string;
  status: RoomStatusValue;
  count: number | null;
  capacity: number | null;
  /** Latest level from students' crowd reports; `null` when nobody has reported recently. */
  level: OccupancyLevel | null;
  updatedAt: string;
};

/** After this long without a sensor update, a room's data counts as missing. */
export const staleAfterMs = 2 * 60 * 1000;

/** Crowd reports age more slowly than sensor heartbeats. */
export const crowdReportStaleAfterMs = 30 * 60 * 1000;

/** `null` = No data. */
export type StatusDisplay = { level: OccupancyLevel | null; label: string };

const noData: StatusDisplay = { level: null, label: "No data" };
const show = (level: OccupancyLevel): StatusDisplay => ({ level, label: levelLabels[level] });

/** Count as a share of seats, in 20% bands (same bands as the door-counter design). */
export function levelFromShare(count: number, capacity: number): OccupancyLevel {
  const share = count / capacity;
  if (share < 0.2) return "empty";
  if (share < 0.4) return "quiet";
  if (share < 0.6) return "moderate";
  if (share < 0.8) return "busy";
  return "full";
}

/**
 * The level to show for a space right now. Missing or stale data is always "No data":
 * showing a space as Empty when it isn't is the worst mistake the app can make.
 * Small rooms only know presence, so they show Empty or Full (in use).
 * Large areas show a real count when one exists, else the latest crowd report.
 */
export function statusDisplay(kind: SpaceKind, status: RoomStatus | undefined, now: number): StatusDisplay {
  if (!status) return noData;
  const age = now - Date.parse(status.updatedAt);
  if (Number.isNaN(age)) return noData;

  if (kind === "room") {
    if (age > staleAfterMs || status.status === "unknown") return noData;
    return show(status.status === "empty" ? "empty" : "full");
  }
  if (status.count != null && status.capacity && age <= staleAfterMs) {
    return show(levelFromShare(status.count, status.capacity));
  }
  if (status.level && age <= crowdReportStaleAfterMs) return show(status.level);
  return noData;
}

const sampleSlotMs = 5 * 60 * 1000;
const roomCycle: RoomStatusValue[] = ["empty", "occupied", "occupied", "empty", "unknown"];
const areaCycle: (OccupancyLevel | null)[] = ["quiet", "moderate", "busy", "full", "busy", "empty", null];

/**
 * Sample data for the demo until `GET /api/rooms` and crowd reports exist.
 * It changes every 5 minutes so the map looks alive; the UI always labels it as sample data.
 * Replace the caller with a fetch: the shape stays the same.
 */
export function sampleRoomStatuses(spaces: readonly { id: string; kind: SpaceKind }[], now: number): RoomStatus[] {
  const slot = Math.floor(now / sampleSlotMs);
  // Stamped "now", like a live heartbeat, so sample rooms never look stale.
  const updatedAt = new Date(now).toISOString();
  return spaces.map(({ id, kind }, index) => {
    const step = slot + index * 3;
    return kind === "room"
      ? { roomId: id, status: roomCycle[step % roomCycle.length], count: null, capacity: null, level: null, updatedAt }
      : { roomId: id, status: "occupied", count: null, capacity: null, level: areaCycle[step % areaCycle.length], updatedAt };
  });
}
