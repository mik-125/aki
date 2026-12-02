/** A small bookable room shows Free / In use; a large open area needs a real count. */
export type SpaceKind = "room" | "area";

export type StudySpace = {
  /** Stable ID shared with the sensor bridge, the database and the frontend. Never rename. */
  id: string;
  name: string;
  kind: SpaceKind;
  /** Seats, once confirmed with the library. `null` until then. */
  capacity: number | null;
  description: string;
};

export type BuildingFloor = {
  id: string;
  /** Page of the official floor map PDF, when the building has one. */
  mapPage?: number;
  spaces: readonly StudySpace[];
};

export type StudyBuilding = {
  id: string;
  name: string;
  buildingNumber: string;
  /** Matches the `label` of the building's footprint in the campus GeoJSON. */
  mapLabel: string;
  floorMap?: string;
  rules?: string;
  /** A source to check by hand while the app has no live data for this building. */
  officialMonitor?: string;
  floors: readonly BuildingFloor[];
};

export const campusCenter: [number, number] = [139.71996, 35.70914];
export const campusBounds: [[number, number], [number, number]] = [
  [139.71665, 35.70658],
  [139.72328, 35.7117],
];

export const centralLibrary = {
  id: "central-library",
  name: "Central Library",
  buildingNumber: "18",
  mapLabel: "Building 18",
  location: [139.717917, 35.710889] as [number, number],
  floorMap: "https://www.waseda.jp/library/assets/uploads/2026/03/floormap_en_260301.pdf",
  rules: "https://www.waseda.jp/library/en/libraries/central/area/",
  floors: [
    {
      id: "2F",
      mapPage: 1,
      spaces: [
        { id: "central-library/2F/group-study-room-1", name: "Group Study Room 1", kind: "room", capacity: null, description: "Group study room with whiteboards." },
        { id: "central-library/2F/group-study-room-2", name: "Group Study Room 2", kind: "room", capacity: null, description: "Group study room with whiteboards." },
        { id: "central-library/2F/commons-1", name: "Commons 1 (Creation)", kind: "area", capacity: null, description: "Collaborative study area with computers and the Learning Assistant desk." },
        { id: "central-library/2F/commons-2", name: "Commons 2 (Discussion)", kind: "area", capacity: null, description: "Collaborative study area with computers and movable whiteboards." },
        { id: "central-library/2F/silent-reading-room-1", name: "Silent Reading Room 1", kind: "area", capacity: null, description: "Silent study room. Electronic devices are restricted by library policy." },
      ],
    },
    {
      id: "3F",
      mapPage: 2,
      spaces: [
        { id: "central-library/3F/commons-3", name: "Commons 3 (Browsing)", kind: "area", capacity: null, description: "Collaborative study area with two desktop computers." },
        { id: "central-library/3F/commons-4", name: "Commons 4 (Work)", kind: "area", capacity: null, description: "Open collaborative study area." },
        { id: "central-library/3F/silent-reading-room-2", name: "Silent Reading Room 2", kind: "area", capacity: null, description: "Silent study room. Electronic devices are restricted by library policy." },
      ],
    },
  ],
} satisfies StudyBuilding & { location: [number, number] };

// Source: Waseda Weekly, 2025-04-07 (https://www.waseda.jp/inst/weekly/news/2025/04/07/127825/).
// Room numbers and seat counts are not published there.
export const building7 = {
  id: "building-7",
  name: "Building 7",
  buildingNumber: "7",
  mapLabel: "Building 7",
  officialMonitor: "https://deil01.towarowsol.jp/monitor/MomTEyLW",
  floors: [
    {
      id: "1F",
      spaces: [
        { id: "building-7/1F/w-space", name: "W Space", kind: "area", capacity: null, description: "Group learning space for small to large groups." },
      ],
    },
    {
      id: "3F",
      spaces: [
        { id: "building-7/3F/booth-classroom", name: "Booth open classroom (3F)", kind: "area", capacity: null, description: "Individual booths with power outlets, meant for taking online classes." },
      ],
    },
    {
      id: "4F",
      spaces: [
        { id: "building-7/4F/booth-classroom", name: "Booth open classroom (4F)", kind: "area", capacity: null, description: "Individual booths with power outlets, meant for taking online classes." },
      ],
    },
  ],
} satisfies StudyBuilding;

/** Buildings with indoor study-space data, in the order the panel lists them. */
export const studyBuildings: readonly StudyBuilding[] = [centralLibrary, building7];

export const campusMapUrl = "https://www.waseda.jp/top/access/waseda-campus?lng=en";
export const plateauDatasetUrl = "https://www.geospatial.jp/ckan/dataset/plateau-13104-shinjuku-ku-2025";
