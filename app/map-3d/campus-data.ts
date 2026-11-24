type StudySpace = {
  name: string;
  description: string;
};

type LibraryFloor = {
  id: string;
  mapPage: number;
  spaces: readonly StudySpace[];
};

export const campusCenter: [number, number] = [139.71985, 35.70965];
export const campusBounds: [[number, number], [number, number]] = [
  [139.71755, 35.70805],
  [139.72175, 35.71115],
];

export const centralLibrary = {
  id: "central-library",
  name: "Central Library",
  buildingNumber: "18",
  location: [139.717917, 35.710889] as [number, number],
  floorMap: "https://www.waseda.jp/library/assets/uploads/2026/03/floormap_en_260301.pdf",
  rules: "https://www.waseda.jp/library/en/libraries/central/area/",
  floors: [
    {
      id: "2F",
      mapPage: 1,
      spaces: [
        { name: "Group Study Room 1", description: "Group study room with whiteboards." },
        { name: "Group Study Room 2", description: "Group study room with whiteboards." },
        { name: "Commons 1 (Creation)", description: "Collaborative study area with computers and the Learning Assistant desk." },
        { name: "Commons 2 (Discussion)", description: "Collaborative study area with computers and movable whiteboards." },
        { name: "Silent Reading Room 1", description: "Silent study room. Electronic devices are restricted by library policy." },
      ],
    },
    {
      id: "3F",
      mapPage: 2,
      spaces: [
        { name: "Commons 3 (Browsing)", description: "Collaborative study area with two desktop computers." },
        { name: "Commons 4 (Work)", description: "Open collaborative study area." },
        { name: "Silent Reading Room 2", description: "Silent study room. Electronic devices are restricted by library policy." },
      ],
    },
  ] satisfies readonly LibraryFloor[],
};

export const campusMapUrl = "https://www.waseda.jp/top/access/waseda-campus?lng=en";
export const plateauDatasetUrl = "https://www.geospatial.jp/ckan/dataset/plateau-13104-shinjuku-ku-2025";
