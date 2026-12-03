import { CalendarDays, Check, Copy, Link2, Plus, UserRound, Users, X } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { displayDay, events, eventTime, placeFor, type CampusEvent, type Selection } from "./data";
import {
  classLimit, courseLimit, days, makeInvite, nameLimit, officialTimetable, parseInvite, periods,
  readTimetable, slot, timetableKey, type ClassEntry, type Day, type Invite, type Slot, type Week,
} from "./timetable";

function WeekGrid({ week, compare, day, edit }: {
  week: Week;
  compare?: Week;
  day: Day;
  edit?: (id: Slot) => void;
}) {
  const dayClass = (id: Day) => id === day ? "weekday selected-day" : "weekday";
  return <table className="week-grid">
    <caption className="sr-only">{edit ? "Edit your weekly timetable" : "Friend’s weekly timetable"}</caption>
    <thead><tr>
      <th scope="col">Period</th>
      {days.map(([id, label]) => <th key={id} scope="col" className={dayClass(id)}>{label}</th>)}
    </tr></thead>
    <tbody>{periods.map(([number, start, end]) => <Fragment key={number}>
      <tr>
        <th scope="row"><strong>{number}</strong><small>{start}–{end}</small></th>
        {days.map(([id, label]) => {
          const key = slot(id, number);
          const lesson = week[key];
          const together = compare !== undefined && !lesson && !compare[key];
          const content = lesson
            ? <><strong>{lesson.title}</strong>{lesson.course && <small>{lesson.course}</small>}</>
            : edit ? <Plus size={17} aria-hidden="true" /> : together
              ? <span className="both-free-label"><Check size={14} aria-hidden="true" /> Both free</span>
              : <span className="period-free">Free</span>;
          return <td key={key} className={`${dayClass(id)}${together ? " both-free" : ""}${lesson ? " occupied-period" : ""}`}>
            {edit ? <button type="button" className="period-edit" onClick={() => edit(key)}
              aria-label={`${lesson ? "Edit" : "Add"} ${label} period ${number}${lesson ? `: ${lesson.title}` : ""}`}>{content}</button> : content}
          </td>;
        })}
      </tr>
      {number === 2 && <tr className="lunch-row">
        <th scope="row"><strong>Lunch</strong><small>12:20–13:10</small></th>
        {days.map(([id]) => <td key={id} className={dayClass(id)}><span aria-hidden="true">—</span></td>)}
      </tr>}
    </Fragment>)}</tbody>
  </table>;
}

type PendingInvite = { hash: string; invite: Invite } | { hash: string; error: string };

const eventsByDay = new Map<string, CampusEvent[]>();
for (const event of [...events].sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start))) {
  const existing = eventsByDay.get(event.day);
  if (existing) existing.push(event);
  else eventsByDay.set(event.day, [event]);
}

export default function TimetablePage({ active, inviteHash, dismissInvite, onSelectEvent }: {
  active: boolean;
  inviteHash: string;
  dismissInvite: () => void;
  onSelectEvent: (selection: Selection) => void;
}) {
  const [stored, setStored] = useState(readTimetable);
  const [name, setName] = useState(stored.personal?.name ?? "");
  const [week, setWeek] = useState<Week>(stored.personal?.week ?? {});
  const [selectedFriend, setSelectedFriend] = useState<string | null>(null);
  const [day, setDay] = useState<Day>("mon");
  const [editing, setEditing] = useState<{ slot: Slot; title: string; course: string } | null>(null);
  const [pending, setPending] = useState<PendingInvite | null>(null);
  const [status, setStatus] = useState("");
  const [link, setLink] = useState("");
  const [creating, setCreating] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const friendHeading = useRef<HTMLHeadingElement>(null);
  const editor = useRef<HTMLDialogElement>(null);
  const editorTitle = useRef<HTMLInputElement>(null);
  const shareInput = useRef<HTMLInputElement>(null);
  const editSlot = editing?.slot;
  const friend = stored.friends.find(({ id }) => id === selectedFriend);
  const dirty = name !== (stored.personal?.name ?? "") || week !== (stored.personal?.week ?? week);
  const invitation = pending?.hash === inviteHash ? pending : null;
  const together = friend && stored.personal
    ? days.reduce((sum, [id]) => sum + periods.filter(([p]) => !friend.week[slot(id, p)] && !stored.personal?.week[slot(id, p)]).length, 0)
    : 0;

  useEffect(() => {
    if (active) heading.current?.focus({ preventScroll: true });
  }, [active]);

  useEffect(() => {
    if (!editSlot || !active || editor.current?.open) return;
    editor.current?.showModal();
    editorTitle.current?.focus();
  }, [active, editSlot]);

  useEffect(() => {
    if (!inviteHash.startsWith("#invite=")) return;
    let cancelled = false;
    void parseInvite(inviteHash).then((invite) => {
      if (cancelled) return;
      const error = invite.id === stored.id ? "This link contains your own timetable."
        : invite.to && invite.to !== stored.id ? "This return invite was made for another device." : null;
      setPending(error ? { hash: inviteHash, error } : { hash: inviteHash, invite });
    }).catch(() => {
      if (!cancelled) setPending({ hash: inviteHash, error: "This invite link is incomplete or invalid. Ask your friend for a new link." });
    });
    return () => { cancelled = true; };
  }, [inviteHash, stored.id]);

  function persist(next: typeof stored) {
    setStored(next);
    try {
      localStorage.setItem(timetableKey, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  function savePersonal() {
    const cleanName = name.trim();
    setName(cleanName);
    persist({ ...stored, personal: { id: stored.id, name: cleanName, week, savedAt: Date.now() } });
    setLink("");
    setStatus("Timetable saved.");
  }

  function finishEdit(lesson?: ClassEntry) {
    if (!editing) return;
    const next = { ...week };
    if (lesson) next[editing.slot] = lesson;
    else delete next[editing.slot];
    setWeek(next);
    setLink("");
    setStatus("");
    editor.current?.close();
  }

  function chooseFriend(id: string | null) {
    setSelectedFriend(id);
    setLink("");
    setStatus("");
    requestAnimationFrame(() => friendHeading.current?.focus({ preventScroll: true }));
  }

  function acceptInvite(invite: Invite) {
    const snapshot = { id: invite.id, name: invite.name, week: invite.week, savedAt: invite.savedAt };
    const existing = stored.friends.find(({ id }) => id === snapshot.id);
    if (existing && existing.savedAt > snapshot.savedAt) {
      chooseFriend(existing.id);
      setStatus("You already have a newer timetable from this friend.");
    } else {
      const friends = stored.friends.some(({ id }) => id === snapshot.id)
        ? stored.friends.map((item) => item.id === snapshot.id ? snapshot : item)
        : [...stored.friends, snapshot];
      persist({ ...stored, friends });
      chooseFriend(snapshot.id);
      setStatus(`${snapshot.name}’s timetable was added.`);
    }
    dismissInvite();
  }

  async function share(to?: string) {
    if (!stored.personal || dirty || !stored.personal.name || creating) return;
    setCreating(true);
    setStatus("");
    try {
      const value = await makeInvite(stored.personal, to);
      setLink(value);
      setStatus("Link ready. Send it to your friend.");
    } catch {
      setStatus("The invite link could not be created. Try again.");
    } finally {
      setCreating(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus("Link copied.");
    } catch {
      shareInput.current?.select();
      setStatus("Select and copy the link to share it.");
    }
  }

  const canShare = Boolean(stored.personal?.name && !dirty && !creating && !storageError);
  const [editDay, editPeriod] = (editSlot ?? "").split("-");

  return <section className="timetable-page" hidden={!active} aria-labelledby="timetable-title">
    <div className="timetable-inner">
      <header className="timetable-header">
        <span className="timetable-brand"><CalendarDays size={18} aria-hidden="true" /> AKI · Waseda Campus</span>
        <h1 id="timetable-title" ref={heading} tabIndex={-1}>Timetable</h1>
        <p>Plan your week and find when you and your friends are free.</p>
      </header>
      {invitation && <section className="timetable-invitation" aria-label="Timetable invite">
        {"invite" in invitation ? <>
          <div><h2>{invitation.invite.name} shared a timetable</h2><p>Accept to add this snapshot to your friends list.</p></div>
          <div className="timetable-actions">
            <button type="button" className="timetable-button" onClick={dismissInvite}>Decline</button>
            <button type="button" className="timetable-button primary" onClick={() => acceptInvite(invitation.invite)}>Accept invite</button>
          </div>
        </> : <>
          <p role="alert">{invitation.error}</p>
          <button type="button" className="timetable-button" onClick={dismissInvite}>Dismiss</button>
        </>}
      </section>}
      <div className="timetable-layout">
        <aside className="timetable-sidebar" aria-label="Timetable friends">
          <button type="button" className="timetable-person" aria-pressed={!friend} onClick={() => chooseFriend(null)}>
            <UserRound size={17} aria-hidden="true" /> My timetable
          </button>
          <h2><Users size={16} aria-hidden="true" /> Friends</h2>
          {stored.friends.length ? <ul>
            {stored.friends.map((item) => <li key={item.id}>
              <button type="button" className="timetable-person" aria-pressed={friend?.id === item.id} onClick={() => chooseFriend(item.id)}>
                {item.name}
              </button>
            </li>)}
          </ul> : <p>Accept a friend’s invite link to add them here.</p>}
        </aside>
        <section className="timetable-card" aria-labelledby="active-timetable">
          <div className="timetable-card-head">
            <div>
              <h2 id="active-timetable" ref={friendHeading} tabIndex={-1}>{friend ? `${friend.name}’s timetable` : "My timetable"}</h2>
              <p>{friend
                ? stored.personal
                  ? `${together} ${together === 1 ? "period" : "periods"} free together · Saved snapshot`
                  : "Save your timetable to compare free periods."
                : "Choose a period to add or edit a class."}</p>
            </div>
            <div className="timetable-actions">
              {friend ? <button type="button" className="timetable-button" disabled={!canShare} onClick={() => void share(friend.id)}>
                <Link2 size={17} aria-hidden="true" /> Share back
              </button> : <>
                <button type="button" className="timetable-button" disabled={!canShare} onClick={() => void share()}>
                  <Link2 size={17} aria-hidden="true" /> Create invite
                </button>
                <button type="button" className="timetable-button primary" disabled={Boolean(stored.personal && !dirty)} onClick={savePersonal}>Save timetable</button>
              </>}
            </div>
          </div>
          {!friend && <label className="timetable-name">Display name
            <input value={name} maxLength={nameLimit} autoComplete="nickname" onChange={(event) => {
              setName(event.target.value); setLink(""); setStatus("");
            }} placeholder="Name friends will see" />
          </label>}
          {friend && canShare === false && <p className="timetable-note">To share back, add your display name and save your timetable.</p>}
          {link && <div className="timetable-share">
            <label htmlFor="share-invite-link">Invite link</label>
            <div>
              <input id="share-invite-link" ref={shareInput} readOnly value={link} onFocus={(event) => event.target.select()} />
              <button type="button" className="timetable-button" onClick={() => void copyLink()}><Copy size={17} aria-hidden="true" /> Copy</button>
            </div>
            <p>Anyone with the link can read the snapshot. Send it directly to your friend.</p>
          </div>}
          {storageError && <p className="timetable-error" role="alert">This browser could not save your timetable. It will be lost when you leave.</p>}
          {status && <p className="timetable-note" role="status">{status}</p>}
          <div className="weekday-picker" aria-label="Choose a day">
            {days.map(([id, label]) => <button key={id} type="button" aria-label={label} aria-pressed={day === id}
              onClick={() => setDay(id)}>{label.slice(0, 3)}</button>)}
          </div>
          <WeekGrid week={friend?.week ?? week} compare={friend ? stored.personal?.week : undefined} day={day}
            edit={friend ? undefined : (key) => {
              const lesson = week[key];
              setEditing({ slot: key, title: lesson?.title ?? "", course: lesson?.course ?? "" });
            }} />
          <a className="timetable-source" href={officialTimetable} target="_blank" rel="noreferrer">Waseda University period times</a>
          {eventsByDay.size > 0 && <details className="campus-events">
            <summary>Campus events</summary>
            {[...eventsByDay].map(([date, dayEvents]) => <section key={date}>
              <h3>{displayDay(date)}</h3>
              <ul>{dayEvents.map((event) => {
                const place = placeFor(event.placeId);
                return place && <li key={event.id}>
                  <button type="button" className="timetable-person" onClick={() => onSelectEvent({ place, event })}>
                    {eventTime(event)} · {event.name}
                  </button>
                </li>;
              })}</ul>
            </section>)}
          </details>}
        </section>
      </div>
    </div>
    <dialog ref={editor} className="class-editor" aria-labelledby="class-editor-title" onClose={() => setEditing(null)}>
      {editing && <form onSubmit={(event) => {
        event.preventDefault();
        const title = editing.title.trim();
        if (title) finishEdit({ title, course: editing.course.trim() });
      }}>
        <header>
          <div><h2 id="class-editor-title">{week[editing.slot] ? "Edit class" : "Add class"}</h2>
            <p>{days.find(([id]) => id === editDay)?.[1]} · Period {editPeriod}</p></div>
          <button type="button" className="icon-button" aria-label="Close class editor" onClick={() => editor.current?.close()}><X size={20} /></button>
        </header>
        <label>Class name<input ref={editorTitle} required maxLength={classLimit} value={editing.title}
          onChange={(event) => setEditing({ ...editing, title: event.target.value })} /></label>
        <label>Course <small>Optional</small><input maxLength={courseLimit} value={editing.course}
          onChange={(event) => setEditing({ ...editing, course: event.target.value })} /></label>
        <div className="timetable-actions">
          {week[editing.slot] && <button type="button" className="timetable-button" onClick={() => finishEdit()}>Remove class</button>}
          <button type="submit" className="timetable-button primary" disabled={!editing.title.trim()}>Save class</button>
        </div>
      </form>}
    </dialog>
  </section>;
}
