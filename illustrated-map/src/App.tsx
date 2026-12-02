/* eslint-disable @next/next/no-img-element -- This app ships as a standalone static Vite build. */
import {
  ArrowRight, BookOpen, Building2, CalendarDays, Landmark,
  Map as MapIcon, MapPin, Search as SearchIcon, Table2, X,
} from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import CampusMap from "./CampusMap";
import TimetablePage from "./TimetablePage";
import { isTimetableUrl, timetableUrl } from "./timetable";
import {
  buildingLabel, campus, categories, categoryFor, displayDay, events, eventTime, placeFor, roomAvailability, search,
  type Place, type SearchResult, type Selection, type StudySpace,
} from "./data";

const icons = { desk: Table2, book: BookOpen, building: Building2, landmark: Landmark };
const tabs = [
  { id: "home", label: "Home", icon: MapIcon },
  { id: "search", label: "Search", icon: SearchIcon },
  { id: "timetable", label: "Timetable", icon: CalendarDays },
] as const;
type Tab = typeof tabs[number]["id"];

function CategoryIcon({ name, size = 16 }: { name?: string; size?: number }) {
  const Icon = icons[name as keyof typeof icons] ?? MapPin;
  return <Icon size={size} aria-hidden="true" />;
}

function AvailabilityBadge({ room }: { room: StudySpace }) {
  const { level, label } = roomAvailability(room);
  return <span className={`availability-badge availability-${level}`} aria-label={`Room availability: ${label}`}>{label}</span>;
}

function DetailSheet({ selection, onClose }: { selection: Selection; onClose: () => void }) {
  const { place, space, event } = selection;
  const [expanded, setExpanded] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ start: number; dragged: boolean } | null>(null);
  const scheduled = events.filter(({ placeId }) => placeId === place.id)
    .sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start));
  const primary = categoryFor(place.categories[0]);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const highlighted = scrollArea.current?.querySelector<HTMLElement>("[data-highlighted]");
    if (highlighted && scrollArea.current) scrollArea.current.scrollTop = Math.max(0, highlighted.offsetTop - 150);
  }, [selection]);

  function finishDrag(pointer: PointerEvent<HTMLButtonElement>) {
    if (!gesture.current) return;
    const distance = pointer.clientY - gesture.current.start;
    gesture.current.dragged = Math.abs(distance) > 38;
    if (distance > 38) onClose();
    if (distance < -38) setExpanded(true);
  }

  return <section id="place-sheet" className={`place-sheet${expanded ? " is-expanded" : ""}`} aria-labelledby="place-title">
    <button type="button" className="sheet-handle"
      aria-label={expanded ? "Collapse place details" : "Expand place details"} aria-expanded={expanded}
      onPointerDown={(pointer) => {
        if (!pointer.isPrimary) return;
        gesture.current = { start: pointer.clientY, dragged: false };
        pointer.currentTarget.setPointerCapture(pointer.pointerId);
      }}
      onPointerUp={finishDrag}
      onPointerCancel={() => { gesture.current = null; }}
      onClick={() => {
        if (!gesture.current?.dragged) setExpanded(!expanded);
        gesture.current = null;
      }}><span /></button>
    <div className="sheet-content" ref={scrollArea}>
      <div className="sheet-heading">
        <div className="min-w-0">
          {primary && <span className={`tag category-${primary.id}`}><CategoryIcon name={primary.icon} size={14} />{primary.name}</span>}
          <h2 id="place-title" ref={heading} tabIndex={-1}>{place.name}</h2>
          <p className="building-meta"><span lang="ja">{buildingLabel(place)}</span><span aria-hidden="true">·</span><span lang="ja">{place.japanese}</span></p>
        </div>
        <div className="sheet-actions">
          <button type="button" className="icon-button" aria-label="Close place details" onClick={onClose}><X size={21} /></button>
        </div>
      </div>
      <p className="sheet-description">{place.description}</p>
      {place.photo && <img className="place-photo" src={place.photo.src} alt={place.photo.alt} loading="lazy" />}
      {place.studySpaces?.length ? <section className="sheet-section" aria-label="Study spaces">
        <h3>Study spaces</h3>
        <ul>
          {place.studySpaces.map((item) => (
            <li key={item.name} className={space?.name === item.name ? "highlighted" : undefined}
              data-highlighted={space?.name === item.name ? "" : undefined}>
              <span className="floor-badge">{item.floor}</span>
              <span className="flex-1 min-w-0"><strong>{item.name}</strong>{space?.name === item.name && <small>{item.description}</small>}</span>
              <AvailabilityBadge room={item} />
            </li>
          ))}
        </ul>
      </section> : null}
      {scheduled.length > 0 && <section className="sheet-section" aria-label="Events at this place">
        <h3>Events</h3>
        <ul>{scheduled.map((item) => <li key={item.id} className={event?.id === item.id ? "highlighted" : undefined}
          data-highlighted={event?.id === item.id ? "" : undefined}>
          <span className="flex-1 min-w-0">
            <strong>{item.name}</strong>
            <small>{displayDay(item.day)} · {eventTime(item)}</small>
            {item.description && <small>{item.description}</small>}
          </span>
        </li>)}</ul>
      </section>}
    </div>
  </section>;
}

function ResultList({ results, select }: { results: SearchResult[]; select: (selection: Selection) => void }) {
  return <ul className="result-list" aria-label="Search results">
    {results.map((result) => <li key={result.id}>
      <button type="button" className="result-row" onClick={() => select(result)}>
        <span className="row-icon">{result.event ? <CalendarDays size={19} /> : result.space ? <Table2 size={19} />
          : <CategoryIcon name={categoryFor(result.place.categories[0])?.icon} size={19} />}</span>
        <span className="row-text"><strong>{result.title}</strong><small>{result.subtitle}</small></span>
        {result.space && <AvailabilityBadge room={result.space} />}
        <ArrowRight size={17} className="row-arrow" aria-hidden="true" />
      </button>
    </li>)}
  </ul>;
}

export default function App() {
  const [tab, setTab] = useState<Tab>(() => isTimetableUrl() ? "timetable" : "home");
  const [inviteHash, setInviteHash] = useState(() => window.location.hash);
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [focus, setFocus] = useState<{ place: Place; request: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const homeTab = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const searchResults = search(query);
  const suggestions = searchResults.length || query.trim()
    ? searchResults
    : ["building-18", "building-21", "building-4", "building-5"].flatMap((id) => {
      const place = placeFor(id);
      return place ? [{ id, place, title: place.name, subtitle: buildingLabel(place) }] : [];
    });

  useEffect(() => {
    function syncLocation() {
      setTab(isTimetableUrl() ? "timetable" : "home");
      setInviteHash(window.location.hash);
      setSelection(null);
    }
    window.addEventListener("popstate", syncLocation);
    window.addEventListener("hashchange", syncLocation);
    return () => {
      window.removeEventListener("popstate", syncLocation);
      window.removeEventListener("hashchange", syncLocation);
    };
  }, []);

  useEffect(() => {
    if (tab === "search") input.current?.focus({ preventScroll: true });
  }, [tab]);

  function dismissInvite() {
    const url = timetableUrl();
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
    setInviteHash("");
  }

  function closeDetails() {
    setSelection(null);
    requestAnimationFrame(() => {
      const target = previousFocus.current?.isConnected ? previousFocus.current : homeTab.current;
      target?.focus({ preventScroll: true });
      previousFocus.current = null;
    });
  }

  function openSelection(next: Selection, shouldFly: boolean) {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setTab("home");
    setSelection(next);
    if (shouldFly) {
      if (category && !next.place.categories.includes(category)) setCategory(null);
      setFocus((previous) => ({ place: next.place, request: (previous?.request ?? 0) + 1 }));
    }
  }

  function showTab(next: Tab) {
    const openingTimetable = next === "timetable";
    if (openingTimetable !== isTimetableUrl()) {
      const url = new URL(window.location.href);
      if (openingTimetable) timetableUrl(url);
      else {
        url.searchParams.delete("view");
        if (url.hash.startsWith("#invite=")) url.hash = "";
      }
      window.history.pushState(null, "", url);
      setInviteHash(url.hash);
    }
    setSelection(null);
    setTab(next);
    if (next === "search") input.current?.focus({ preventScroll: true });
  }

  const navigateTo = (next: Selection) => openSelection(next, true);

  return <main className="aki-app" onKeyDown={(event) => {
    if (event.key !== "Escape" || event.defaultPrevented || tab === "timetable") return;
    if (selection) closeDetails();
    else if (tab !== "home") {
      setTab("home");
      requestAnimationFrame(() => homeTab.current?.focus({ preventScroll: true }));
    }
  }}>
    <div inert={tab === "timetable"}>
    <CampusMap
      category={category}
      selectedId={selection?.place.id}
      focus={focus}
      onSelect={(place) => openSelection({ place }, false)}
    />
    <header className="map-header">
      <div className="map-brand">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} width={42} height={42} alt="" />
        <div>
          <h1>{campus.name}</h1>
          <p>AKI <span className="brand-dot" aria-hidden="true">·</span> <span lang="ja">{campus.japanese}</span></p>
        </div>
      </div>
      <form className="map-search" role="search" onSubmit={(event) => {
        event.preventDefault();
        if (suggestions[0]) navigateTo(suggestions[0]);
      }}>
        <SearchIcon size={21} aria-hidden="true" />
        <input ref={input} aria-label="Search places, rooms or events" placeholder="Search places, rooms or events"
          type="search" value={query} autoComplete="off"
          onFocus={() => { if (tab !== "search") showTab("search"); }}
          onChange={(event) => { setQuery(event.target.value); if (tab !== "search") setTab("search"); }} />
        {tab === "search" && <button type="button" className="icon-button clear-search" aria-label="Close search"
          onClick={() => { setQuery(""); setTab("home"); homeTab.current?.focus({ preventScroll: true }); }}><X size={19} /></button>}
      </form>
      {tab === "home" && <div className="category-chips" aria-label="Filter map markers">
        <button type="button" className="chip" aria-pressed={!category} onClick={() => setCategory(null)}>
          <MapPin size={16} aria-hidden="true" /> All places
        </button>
        {categories.map((item) => <button key={item.id} type="button" className="chip" aria-pressed={category === item.id}
          onClick={() => {
            const next = category === item.id ? null : item.id;
            setCategory(next);
            if (next && selection && !selection.place.categories.includes(next)) closeDetails();
          }}>
          <CategoryIcon name={item.icon} />{item.name}
        </button>)}
      </div>}
      {tab === "search" && <section className="view-panel search-panel" aria-label="Campus search">
        <h2>{query.trim() ? "Search results" : "Popular places"}</h2>
        {suggestions.length ? <ResultList results={suggestions} select={navigateTo} />
          : <p role="status" className="no-results">No places or events match your search.</p>}
      </section>}
    </header>
    {selection && <DetailSheet key={selection.place.id} selection={selection} onClose={closeDetails} />}
    </div>
    <TimetablePage active={tab === "timetable"} inviteHash={inviteHash} dismissInvite={dismissInvite}
      onSelectEvent={(event) => { showTab("home"); navigateTo(event); }} />
    <nav className="tab-bar" aria-label="Main navigation">
      {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" ref={id === "home" ? homeTab : undefined}
        aria-current={tab === id ? "page" : undefined} onClick={() => showTab(id)}>
        <span className="tab-icon"><Icon size={21} aria-hidden="true" /></span>
        {label}
      </button>)}
    </nav>
  </main>;
}
