import dataset from "./campus.json";

export type StudySpace = { name: string; description: string; floor: string; occupancy?: string };

const occupancyLabels = {
  full: "Full",
  busy: "Busy",
  moderate: "Moderate",
  quiet: "Quiet",
  empty: "Empty",
} as const;

export function roomAvailability(room: StudySpace) {
  const level = room.occupancy;
  if (level && Object.hasOwn(occupancyLabels, level)) {
    return { level, label: occupancyLabels[level as keyof typeof occupancyLabels] };
  }
  return { level: "unknown", label: "Availability unknown" };
}
export type Place = {
  id: string;
  number: string;
  name: string;
  japanese: string;
  aliases: string[];
  categories: string[];
  description: string;
  x: number;
  y: number;
  studySpaces?: StudySpace[];
  photo?: { src: string; alt: string };
};
export type CampusEvent = {
  id: string;
  placeId: string;
  name: string;
  description: string;
  day: string;
  start: string;
  end?: string;
  keywords?: string[];
};
export type Category = { id: string; name: string; icon: string };
export type Selection = { place: Place; event?: CampusEvent; space?: StudySpace };
export type SearchResult = Selection & { id: string; title: string; subtitle: string };

export const campus = dataset.campus;
export const image = dataset.image;
export const categories: Category[] = dataset.categories;
export const places: Place[] = dataset.places;
const placeById = new Map(places.map((place) => [place.id, place]));
export const events = (dataset.events as CampusEvent[]).filter((event) => placeById.has(event.placeId));

export const placeFor = (id: string) => placeById.get(id);
export const categoryFor = (id: string) => categories.find((category) => category.id === id);
export const buildingLabel = (place: Place) => `${place.number}号館`;

function normalize(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase("en")
    .replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60))
    .trim();
}

const searchIndex = places.flatMap<SearchResult>((place) => [
  { id: place.id, place, title: place.name, subtitle: buildingLabel(place) },
  ...(place.studySpaces ?? []).map((space) => ({
    id: `${place.id}-${space.name}`, place, space,
    title: space.name, subtitle: `${place.name} · ${space.floor}`,
  })),
  ...events.filter((event) => event.placeId === place.id).map((event) => ({
    id: `event-${event.id}`, place, event,
    title: event.name, subtitle: `${place.name} · ${event.start}`,
  })),
]).map((result) => ({
  result,
  terms: normalize([
    result.title, result.subtitle, result.place.name, result.place.japanese, result.place.number,
    ...result.place.aliases, result.event?.description, ...(result.event?.keywords ?? []), result.space?.description,
    !result.event && !result.space ? result.place.description : "",
  ].filter(Boolean).join(" ")),
}));

export function search(query: string) {
  const input = normalize(query);
  if (!input) return [];
  const words = input.split(/\s+/);
  const score = ({ title, place, event, space }: SearchResult) =>
    (normalize(title) === input ? 4 : 0) + (!event && !space && (place.number === input || buildingLabel(place) === input) ? 5 : 0)
    + (normalize(title).startsWith(input) ? 2 : 0);
  return searchIndex.filter(({ terms }) => words.every((word) => terms.includes(word)))
    .map(({ result }) => result)
    .sort((a, b) => score(b) - score(a));
}

export function displayDay(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat("en", {
    weekday: "long", month: "long", day: "numeric", timeZone: "UTC",
  }).format(date);
}

export function eventTime(event: CampusEvent) {
  return event.end ? `${event.start}–${event.end}` : event.start;
}
