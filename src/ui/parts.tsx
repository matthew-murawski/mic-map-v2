import { useEffect, useState } from "react";

import type { SaveState } from "../app/useMicMap";
import * as edits from "../app/edits";
import type { ImportPlan } from "../app/importLegacy";
import { formatDayLabel, type Day } from "../domain/day";
import { roomExtent } from "../domain/layout";
import { isParabolicMicLabel, type CubeId, type MonkeyGroup, type WiredMicElevation, type WiredMicOrientation } from "../domain/model";
import { Icon } from "./Icon";
import type { Selection } from "./MapSvg";

export function SaveIndicator({ save, locked }: { save: SaveState; locked: boolean }) {
  const label = locked ? "Locked" : save.kind === "saving" ? "Saving" : save.kind === "error" ? "Not saved" : "Saved";
  const color = locked ? "#A1A1AA" : save.kind === "saving" ? "#D4D4D8" : save.kind === "error" ? "#D97706" : "#22A06B";
  return (
    <div className="save" title={save.kind === "error" ? save.message : undefined} role="status">
      <span className="dot" style={{ background: color }} />
      {label}
    </div>
  );
}

export function RoomMenu(props: {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  rooms: string[];
  room: string;
  onSwitch: (room: string) => void;
  onCreate: (name: string) => void;
  onImport: () => void;
  onChangeFolder: () => void;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  useEffect(() => {
    if (!props.open) {
      setNaming(false);
      setName("");
    }
  }, [props.open]);
  return (
    <div className="popover-anchor">
      <button type="button" className="room-btn" onClick={props.onToggle} aria-haspopup="menu" aria-expanded={props.open}>
        {props.room || "Rooms"}
        <Icon name="chevron-down" size={14} />
      </button>
      {props.open ? (
        <div className="popover menu left" role="menu">
          {props.rooms.map((r) => (
            <button
              key={r}
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                props.onSwitch(r);
                props.onClose();
              }}
            >
              <span>{r}</span>
              {r === props.room ? <Icon name="check" size={14} /> : null}
            </button>
          ))}
          {props.rooms.length ? <div className="sep" /> : null}
          {naming ? (
            <form
              className="menu-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) {
                  props.onCreate(name.trim());
                  props.onClose();
                }
              }}
            >
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Room name" aria-label="Room name" />
            </form>
          ) : (
            <button type="button" role="menuitem" className="menu-item" onClick={() => setNaming(true)}>
              New room
            </button>
          )}
          <button type="button" role="menuitem" className="menu-item" onClick={props.onImport}>
            Import old data
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu-item muted"
            onClick={() => {
              props.onChangeFolder();
              props.onClose();
            }}
          >
            Change data folder
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function EmptyRooms({ onCreate, onImport }: { onCreate: (name: string) => void; onImport: () => void }) {
  const [name, setName] = useState("");
  return (
    <form
      className="empty"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onCreate(name.trim());
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Room name, e.g. 4055" aria-label="Room name" />
      <button type="submit" className="primary" disabled={!name.trim()}>
        Create room
      </button>
      <button type="button" className="ghost-btn" onClick={onImport}>
        Import old data
      </button>
    </form>
  );
}

export function AnimalCard({
  day,
  cube,
  editable,
  onClose,
  commit
}: {
  day: Day;
  cube: CubeId;
  editable: boolean;
  onClose: () => void;
  commit: (next: Day) => void;
}) {
  const group = edits.groupOfCube(day, cube);
  const [cageId, level] = [cube.replace(/_(top|bottom)$/, ""), cube.endsWith("_top") ? "Top" : "Bottom"];
  const other = `${cageId}_${level === "Top" ? "bottom" : "top"}` as CubeId;
  const spansBoth = !!group && group.cubes.includes(other);
  const title = `${cageId.replace("_", " ").replace(/^c/, "C")}${group && group.cubes.length > 1 ? "" : ` · ${level}`}`;

  return (
    <aside className="card" aria-label="Animals">
      <div className="card-head">
        <strong>{title}</strong>
        <button type="button" className="icon-btn small" aria-label="Close" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </div>
      {group ? (
        <>
          {group.monkeys.map((name, i) => (
            <div className="name-row" key={i}>
              <input
                value={name}
                placeholder="Name"
                aria-label="Animal name"
                disabled={!editable}
                autoFocus={name === "" && i === group.monkeys.length - 1}
                onChange={(e) => {
                  const names = [...group.monkeys];
                  names[i] = e.target.value;
                  commit(edits.setGroupNames(day, group.id, names));
                }}
              />
              <button
                type="button"
                className="icon-btn small"
                aria-label="Remove name"
                disabled={!editable}
                onClick={() => {
                  const names = group.monkeys.filter((_, j) => j !== i);
                  commit(names.length ? edits.setGroupNames(day, group.id, names) : edits.removeGroup(day, group.id));
                }}
              >
                <Icon name="x" size={13} />
              </button>
            </div>
          ))}
          <div className="card-actions">
            <button type="button" className="link-btn accent" disabled={!editable} onClick={() => commit(edits.setGroupNames(day, group.id, [...group.monkeys, ""]))}>
              + Name
            </button>
            <button
              type="button"
              className="link-btn"
              disabled={!editable}
              onClick={() => commit(spansBoth ? edits.removeCubeFromGroup(day, group.id, other) : edits.addCubeToGroup(day, group.id, other))}
            >
              {spansBoth ? "Split levels" : "Span both levels"}
            </button>
          </div>
          <JoinRows day={day} group={group} homeCage={cageId} editable={editable} commit={commit} />
        </>
      ) : (
        <button type="button" className="dashed-btn" disabled={!editable} onClick={() => commit(edits.addGroup(day, cube))}>
          + Animals
        </button>
      )}
    </aside>
  );
}

const cageName = (id: string) => id.replace("_", " ").replace(/^c/, "C");

/** L-shaped groups: reach into the facing half of the cage beside, or let go of it. */
function JoinRows({ day, group, homeCage, editable, commit }: { day: Day; group: MonkeyGroup; homeCage: string; editable: boolean; commit: (next: Day) => void }) {
  const options = edits.joinOptions(day, group.id);
  const joined = group.cubes.filter((c) => !c.startsWith(`${homeCage}_`));
  if (options.length === 0 && joined.length === 0) return null;
  return (
    <div className="join">
      <div className="join-title">Connected cages</div>
      {joined.map((cube) => (
        <div className="join-row" key={cube}>
          <span>
            {cageName(cube.replace(/_(top|bottom)$/, ""))} · {cube.endsWith("_top") ? "top" : "bottom"}
          </span>
          <button type="button" className="link-btn" disabled={!editable} onClick={() => commit(edits.removeCubeFromGroup(day, group.id, cube))}>
            Disconnect
          </button>
        </div>
      ))}
      {options.map((o) => (
        <button
          key={o.cube}
          type="button"
          className="link-btn accent join-add"
          disabled={!editable}
          title={o.occupants.length ? `${o.occupants.join(", ")} will join this group` : undefined}
          onClick={() => {
            const next = edits.joinCube(day, group.id, o.cube);
            if (next) commit(next);
          }}
        >
          + {o.side === "left" ? "←" : "→"} {cageName(o.cageId)} · {o.level}
          {o.occupants.length ? <span className="muted"> ({o.occupants.join(", ")})</span> : null}
        </button>
      ))}
    </div>
  );
}

export function WiredCard({
  day,
  mic,
  editable,
  onClose,
  commit
}: {
  day: Day;
  mic: string;
  editable: boolean;
  onClose: () => void;
  commit: (next: Day) => void;
}) {
  const placement = day.mic_config.wired_mics.find((w) => w.mic === mic);
  if (!placement) return null;
  const elevations: WiredMicElevation[] = ["bottom", "middle", "top"];
  const directions: { deg: WiredMicOrientation; label: string }[] = [
    { deg: 180, label: "↑" },
    { deg: 270, label: "→" },
    { deg: 0, label: "↓" },
    { deg: 90, label: "←" }
  ];
  return (
    <aside className="card" aria-label={mic}>
      <div className="card-head">
        <strong>{mic}</strong>
        <button type="button" className="icon-btn small" aria-label="Close" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </div>
      <div className="segmented full" role="group" aria-label="Height">
        {elevations.map((e) => (
          <button
            key={e}
            type="button"
            disabled={!editable}
            className={(placement.elevation ?? "top") === e ? "active" : ""}
            onClick={() => commit(edits.updateWired(day, mic, { elevation: e }))}
          >
            {e === "bottom" ? "Low" : e === "middle" ? "Mid" : "Top"}
          </button>
        ))}
      </div>
      {isParabolicMicLabel(mic) ? (
        <div className="segmented full" role="group" aria-label="Facing">
          {directions.map((d) => (
            <button
              key={d.deg}
              type="button"
              disabled={!editable}
              aria-label={`Face ${d.label}`}
              className={(placement.orientation_deg ?? 0) === d.deg ? "active" : ""}
              onClick={() => commit(edits.updateWired(day, mic, { orientation_deg: d.deg }))}
            >
              {d.label}
            </button>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="link-btn danger"
        disabled={!editable}
        onClick={() => {
          commit(edits.unassignMic(day, mic));
          onClose();
        }}
      >
        Remove
      </button>
    </aside>
  );
}

export function LayoutBar({
  day,
  selection,
  editable,
  commit,
  onSelect
}: {
  day: Day;
  selection: Selection;
  editable: boolean;
  commit: (next: Day) => boolean;
  onSelect: (s: Selection) => void;
}) {
  const extent = roomExtent(day.room);
  const door = selection?.kind === "door" ? day.room.doors.find((d) => d.id === selection.id) : undefined;
  return (
    <footer className="tray layout">
      <button type="button" className="token" data-drag="new:cage" disabled={!editable}>
        <Icon name="cage" size={14} />
        Cage
      </button>
      <button type="button" className="token" data-drag="new:door" disabled={!editable}>
        <Icon name="door" size={14} />
        Door
      </button>
      <button
        type="button"
        className="token"
        disabled={!editable || selection?.kind !== "wall"}
        onClick={() => {
          if (selection?.kind !== "wall") return;
          const result = edits.addCorner(day, selection.index);
          if (result && commit(result.day)) onSelect({ kind: "wall", index: result.wall });
        }}
      >
        <Icon name="corner" size={14} />
        Add corner
      </button>
      {selection?.kind === "cage" || selection?.kind === "door" ? (
        <>
          <span className="vsep" />
          {door ? (
            <input
              className="door-label"
              value={door.label ?? ""}
              placeholder="Door label"
              aria-label="Door label"
              disabled={!editable}
              onChange={(e) => commit(edits.setDoorLabel(day, door.id, e.target.value))}
            />
          ) : null}
          <button
            type="button"
            className="icon-btn"
            aria-label="Rotate"
            title="Rotate"
            disabled={!editable}
            onClick={() => commit(selection.kind === "cage" ? edits.rotateCage(day, selection.id) : edits.rotateDoor(day, selection.id))}
          >
            <Icon name="rotate" />
          </button>
          <button
            type="button"
            className="icon-btn danger"
            aria-label="Delete"
            title="Delete"
            disabled={!editable}
            onClick={() => {
              commit(selection.kind === "cage" ? edits.deleteCage(day, selection.id) : edits.deleteDoor(day, selection.id));
              onSelect(null);
            }}
          >
            <Icon name="trash" />
          </button>
        </>
      ) : null}
      <div className="extent">
        <NumberField label="Width" value={extent.w} disabled={!editable} onCommit={(w) => commit(edits.setExtent(day, w, extent.h) ?? day)} />
        <span className="muted">×</span>
        <NumberField label="Depth" value={extent.h} disabled={!editable} onCommit={(h) => commit(edits.setExtent(day, extent.w, h) ?? day)} />
        <span className="muted">in</span>
      </div>
    </footer>
  );
}

function NumberField({ label, value, disabled, onCommit }: { label: string; value: number; disabled: boolean; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const done = () => {
    const n = Number(text);
    if (Number.isFinite(n) && n > 0 && n !== value) onCommit(n);
    else setText(String(value));
  };
  return (
    <input
      className="num"
      aria-label={label}
      value={text}
      disabled={disabled}
      inputMode="numeric"
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

export function ImportDialog({ plan, onCancel, onRun }: { plan: ImportPlan; onCancel: () => void; onRun: (choices: Record<string, number>) => void }) {
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const fresh = plan.items.filter((i) => !i.exists);
  const conflicts = fresh.filter((i) => i.candidates.length > 1);
  return (
    <div className="backdrop" role="dialog" aria-modal="true" aria-label="Import old data">
      <div className="dialog">
        <strong>
          {fresh.length} day{fresh.length === 1 ? "" : "s"} to import
        </strong>
        {plan.items.length > fresh.length ? <div className="muted small">{plan.items.length - fresh.length} already in the data folder, left as they are.</div> : null}
        {conflicts.map((item) => {
          const key = `${item.room}/${item.date}`;
          return (
            <fieldset key={key} className="conflict">
              <legend>
                {item.room} · {item.date}
              </legend>
              {item.candidates.map((c, i) => (
                <label key={c.file} className="radio">
                  <input type="radio" name={key} checked={(choices[key] ?? 0) === i} onChange={() => setChoices({ ...choices, [key]: i })} />
                  <span className="mono">{c.file}</span>
                  <span className="muted small">{c.day.mic_config.assignments.length + c.day.mic_config.wired_mics.length} mics</span>
                </label>
              ))}
            </fieldset>
          );
        })}
        {plan.skipped.length ? (
          <div className="muted small">
            Skipped: {plan.skipped.map((s) => `${s.file} (${s.reason})`).join(", ")}
          </div>
        ) : null}
        <div className="dialog-actions">
          <button type="button" className="ghost-btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy || fresh.length === 0}
            onClick={() => {
              setBusy(true);
              onRun(choices);
            }}
          >
            Import
          </button>
        </div>
      </div>
    </div>
  );
}

/** Copies animals, mics and/or the layout from another day onto the open day. */
export function CopyFromDay(props: {
  days: string[];
  current: string;
  load: (iso: string) => Promise<Day | null>;
  onCopy: (source: Day, parts: edits.CopyParts, fromIso: string) => void;
  onClose: () => void;
}) {
  const choices = props.days.filter((d) => d !== props.current).sort().reverse();
  const [from, setFrom] = useState<string>(choices.find((d) => d < props.current) ?? choices[0] ?? "");
  const [source, setSource] = useState<Day | null>(null);
  const [parts, setParts] = useState<edits.CopyParts>({ layout: false, animals: true, mics: true });
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setSource(null);
    setError("");
    if (!from) return;
    props
      .load(from)
      .then((d) => live && (d ? setSource(d) : setError("That day has no map.")))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);

  if (choices.length === 0) {
    return (
      <div className="popover copy">
        <div className="popover-title">No other days saved yet.</div>
      </div>
    );
  }

  const animalCount = source ? source.animal_config.groups.reduce((n, g) => n + g.monkeys.filter((m) => m.trim()).length, 0) : 0;
  const micCount = source ? source.mic_config.assignments.length + source.mic_config.wired_mics.length : 0;
  const nothing = !parts.layout && !parts.animals && !parts.mics;
  const toggle = (key: keyof edits.CopyParts) => setParts((p) => ({ ...p, [key]: !p[key] }));

  return (
    <div className="popover copy" onPointerDown={(e) => e.stopPropagation()}>
      <div className="popover-title">Copy from another day</div>
      <div className="copy-days">
        {choices.map((d) => (
          <button key={d} type="button" className={`menu-item ${d === from ? "active" : ""}`} onClick={() => setFrom(d)}>
            <span>{formatDayLabel(d)}</span>
            {d === from ? <Icon name="check" size={14} /> : null}
          </button>
        ))}
      </div>
      <div className="sep" />
      <label className="check-row">
        <input type="checkbox" checked={parts.animals} onChange={() => toggle("animals")} />
        Animals <span className="muted">{source ? animalCount : ""}</span>
      </label>
      <label className="check-row">
        <input type="checkbox" checked={parts.mics} onChange={() => toggle("mics")} />
        Mics <span className="muted">{source ? micCount : ""}</span>
      </label>
      <label className="check-row">
        <input type="checkbox" checked={parts.layout} onChange={() => toggle("layout")} />
        Room layout <span className="muted">cages, doors, walls</span>
      </label>
      {error ? <div className="copy-error">{error}</div> : null}
      <div className="copy-actions">
        <button type="button" className="link-btn" onClick={props.onClose}>
          Cancel
        </button>
        <button type="button" className="primary small" disabled={!source || nothing} onClick={() => source && props.onCopy(source, parts, from)}>
          Copy
        </button>
      </div>
    </div>
  );
}
