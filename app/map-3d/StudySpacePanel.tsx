"use client";

import { forwardRef, useMemo, useState, useSyncExternalStore } from "react";
import { levelLabels, occupancyLevels, sampleRoomStatuses, statusDisplay, type OccupancyLevel, type RoomStatus, type StatusDisplay } from "../../lib/room-status";
import { studyBuildings, type StudyBuilding, type StudySpace } from "./campus-data";

const selectionClasses = "min-h-11 rounded-lg border px-3 py-2 text-sm font-medium";
const selectedClasses = "border-maroon bg-maroon-soft text-maroon-dark";
const unselectedClasses = "border-neutral-200 bg-white hover:bg-neutral-50";

type Tone = OccupancyLevel | "none";
const toneOf = (display: StatusDisplay): Tone => display.level ?? "none";

// Full class names so Tailwind keeps them.
const toneClasses: Record<Tone, { tile: string; badge: string; dot: string }> = {
  empty: { tile: "border-status-empty bg-status-empty-soft", badge: "bg-status-empty-soft text-status-empty", dot: "bg-status-empty" },
  quiet: { tile: "border-status-quiet bg-status-quiet-soft", badge: "bg-status-quiet-soft text-status-quiet", dot: "bg-status-quiet" },
  moderate: { tile: "border-status-moderate bg-status-moderate-soft", badge: "bg-status-moderate-soft text-status-moderate", dot: "bg-status-moderate" },
  busy: { tile: "border-status-busy bg-status-busy-soft", badge: "bg-status-busy-soft text-status-busy", dot: "bg-status-busy" },
  full: { tile: "border-status-full bg-status-full-soft", badge: "bg-status-full-soft text-status-full", dot: "bg-status-full" },
  none: { tile: "border-dashed border-status-none bg-status-none-soft", badge: "bg-status-none-soft text-status-none", dot: "bg-status-none" },
};

const allSpaces = studyBuildings.flatMap(({ floors }) => floors.flatMap(({ spaces }) => spaces));

// The clock, rounded to 30 s, read without a hydration mismatch: the server renders "No data".
const tickMs = 30_000;
function subscribeToClock(onChange: () => void) {
  const timer = window.setInterval(onChange, tickMs);
  return () => window.clearInterval(timer);
}
const readClock = () => Math.floor(Date.now() / tickMs) * tickMs;
const readServerClock = () => null;

function StatusBadge({ display }: { display: StatusDisplay }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${toneClasses[toneOf(display)].badge}`}>
      <span aria-hidden="true" className={`size-2 rounded-full ${toneClasses[toneOf(display)].dot}`} />
      {display.label}
    </span>
  );
}

function summary(building: StudyBuilding, displayFor: (space: StudySpace) => StatusDisplay) {
  const spaces = building.floors.flatMap(({ spaces: floorSpaces }) => floorSpaces);
  const open = spaces.filter((space) => ["empty", "quiet"].includes(displayFor(space).level ?? "")).length;
  return `${open} of ${spaces.length} empty or quiet`;
}

type StudySpacePanelProps = {
  openBuildingId: string | null;
  onOpenBuilding: (id: string) => void;
  onClose: () => void;
};

/** Building list, floor plan and study-space list. Independent of the map engine. */
const StudySpacePanel = forwardRef<HTMLHeadingElement, StudySpacePanelProps>(function StudySpacePanel(
  { openBuildingId, onOpenBuilding, onClose },
  headingRef,
) {
  const now = useSyncExternalStore(subscribeToClock, readClock, readServerClock);
  const [floorByBuilding, setFloorByBuilding] = useState<Record<string, string>>({});
  const [roomId, setRoomId] = useState<string | null>(null);

  // TODO(backend): replace the sample with GET /api/rooms plus crowd reports; the shape stays the same.
  const statuses = useMemo(() => {
    const byId = new Map<string, RoomStatus>();
    if (now !== null) for (const status of sampleRoomStatuses(allSpaces, now)) byId.set(status.roomId, status);
    return byId;
  }, [now]);
  const displayFor = (space: StudySpace) => statusDisplay(space.kind, statuses.get(space.id), now ?? 0);

  const building = studyBuildings.find(({ id }) => id === openBuildingId);

  if (!building) {
    return (
      <>
        <h2 className="text-lg font-semibold">Choose a building</h2>
        <p className="mt-1 text-sm leading-relaxed text-neutral-600">Study spaces are listed for these buildings.</p>
        <ul className="mt-4 space-y-2">
          {studyBuildings.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => onOpenBuilding(item.id)} className={`w-full text-left ${selectionClasses} ${unselectedClasses}`}>
                <span className="block font-semibold text-maroon-dark">{item.name}</span>
                <span className="block text-xs text-neutral-600">
                  {item.name === `Building ${item.buildingNumber}` ? "" : `Building ${item.buildingNumber} · `}
                  {now === null ? "Loading status…" : summary(item, displayFor)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <SampleNote />
      </>
    );
  }

  const floor = building.floors.find(({ id }) => id === floorByBuilding[building.id]) ?? building.floors[0];
  const room = floor.spaces.find(({ id }) => id === roomId);
  const selectFloor = (id: string) => {
    setFloorByBuilding((current) => ({ ...current, [building.id]: id }));
    setRoomId(null);
  };

  return (
    <>
      <button type="button" onClick={onClose} className="-ml-1 inline-flex min-h-11 items-center px-1 text-sm font-medium text-maroon-dark">
        ← All buildings
      </button>
      {building.name !== `Building ${building.buildingNumber}` && (
        <p className="text-xs font-medium text-neutral-600">Building {building.buildingNumber}</p>
      )}
      <h2 ref={headingRef} tabIndex={-1} className="mt-1 text-lg font-semibold">{building.name}</h2>

      {building.floors.length > 1 && (
        <fieldset className="mt-4">
          <legend className="text-sm font-semibold">Choose a floor</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {building.floors.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === floor.id}
                onClick={() => selectFloor(item.id)}
                className={`min-w-14 ${selectionClasses} ${item.id === floor.id ? selectedClasses : unselectedClasses}`}
              >
                {item.id}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <h3 className="mt-4 text-sm font-semibold">{floor.id} plan</h3>
      <FloorPlan spaces={floor.spaces} selectedId={room?.id ?? null} displayFor={displayFor} onSelect={(id) => setRoomId(id === roomId ? null : id)} />
      <Legend />

      <h3 className="mt-4 text-sm font-semibold">{floor.id} study spaces</h3>
      <ul className="mt-2 space-y-2">
        {floor.spaces.map((space) => {
          const selected = room?.id === space.id;
          return (
            <li key={space.id}>
              <button
                type="button"
                aria-expanded={selected}
                onClick={() => setRoomId(selected ? null : space.id)}
                className={`flex w-full items-center justify-between gap-2 text-left ${selectionClasses} ${selected ? selectedClasses : unselectedClasses}`}
              >
                <span>{space.name}</span>
                <StatusBadge display={displayFor(space)} />
              </button>
              {selected && (
                <div className="space-y-2 px-2 pt-2 pb-1 text-sm text-neutral-700">
                  <p>{space.description}</p>
                  <p className="text-xs text-neutral-600">
                    {space.kind === "room" ? "Small room: shows Empty, or Full while it is in use." : "Large area: shows how crowded it is, from Empty to Full."}
                  </p>
                  {building.rules && (
                    <a href={building.rules} className="inline-flex min-h-11 items-center text-maroon-dark underline underline-offset-2">
                      {building.name} access and use rules
                    </a>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {building.floorMap && floor.mapPage && (
        <a
          href={`${building.floorMap}#page=${floor.mapPage}`}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-maroon-dark underline underline-offset-2"
        >
          Open official {floor.id} floor map (PDF)
        </a>
      )}
      {building.officialMonitor && (
        <a
          href={building.officialMonitor}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-maroon-dark underline underline-offset-2"
        >
          Waseda&apos;s official usage monitor for {building.name}
        </a>
      )}
      <SampleNote />
    </>
  );
});

export default StudySpacePanel;

/**
 * A schematic plan: each space is a tile on its floor, coloured by status. Positions are
 * not to scale because no measured floor plans exist yet; areas get wider tiles than rooms.
 */
function FloorPlan({
  spaces,
  selectedId,
  displayFor,
  onSelect,
}: {
  spaces: readonly StudySpace[];
  selectedId: string | null;
  displayFor: (space: StudySpace) => StatusDisplay;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="mt-2 rounded-xl border-4 border-neutral-300 bg-paper p-2">
      <div className="grid grid-cols-2 gap-2">
        {spaces.map((space) => {
          const display = displayFor(space);
          const selected = space.id === selectedId;
          return (
            <button
              key={space.id}
              type="button"
              aria-label={`${space.name}: ${display.label}`}
              aria-pressed={selected}
              onClick={() => onSelect(space.id)}
              className={`flex min-h-16 flex-col justify-between rounded-md border-2 p-2 text-left text-xs font-semibold text-ink ${toneClasses[toneOf(display)].tile} ${space.kind === "area" ? "col-span-2" : ""} ${selected ? "ring-2 ring-maroon ring-offset-2" : ""}`}
            >
              <span>{space.name}</span>
              <span className="font-medium">{display.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-[11px] text-neutral-500">Schematic, not to scale</p>
    </div>
  );
}

function Legend() {
  return (
    <ul aria-label="Occupancy levels" className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-700">
      {occupancyLevels.map((level) => (
        <li key={level} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-2.5 rounded-full ${toneClasses[level].dot}`} />
          {levelLabels[level]}
        </li>
      ))}
      <li className="inline-flex items-center gap-1.5">
        <span aria-hidden="true" className={`size-2.5 rounded-full ${toneClasses.none.dot}`} />
        No data
      </li>
    </ul>
  );
}

function SampleNote() {
  return (
    <p className="mt-4 rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
      Sample data for the demo. It changes every 5 minutes and isn&apos;t real occupancy yet.
    </p>
  );
}
