import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import * as edits from "../app/edits";
import { planImport, runImport, type ImportPlan } from "../app/importLegacy";
import { messageOf, useMicMap } from "../app/useMicMap";
import { formatDayLabel, type Day } from "../domain/day";
import { roomExtent } from "../domain/layout";
import { ALL_MIC_LABELS, WIRED_MIC_LABELS, type CubeId, type DoorSide, type MicLabel, type WiredMicLabel } from "../domain/model";
import { Icon } from "./Icon";
import { UpdatePill } from "./Updater";
import { AnimalCard, CopyFromDay, EmptyRooms, ImportDialog, LayoutBar, RoomMenu, SaveIndicator, WiredCard } from "./parts";
import { MapSvg, type Mode, type Selection } from "./MapSvg";

type Drag = {
  kind: string;
  id: string;
  click?: string;
  startX: number;
  startY: number;
  moved: boolean;
  /** For moving a cage or door: pointer offset from its corner, in inches. */
  offset?: { x: number; y: number };
  preview?: Day;
};

export function App() {
  const m = useMicMap();
  const [mode, setMode] = useState<Mode>("mics");
  const [selection, setSelection] = useState<Selection>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string; kind: string } | null>(null);
  const [preview, setPreview] = useState<Day | null>(null);
  const [menu, setMenu] = useState<"room" | "folder" | "copy" | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [importPlan, setImportPlan] = useState<ImportPlan | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);

  const day = preview ?? m.day;
  const editable = !!m.day && !m.locked;

  const say = useCallback((text: string) => {
    setFlash(text);
    window.setTimeout(() => setFlash((current) => (current === text ? null : current)), 2200);
  }, []);

  const commit = useCallback(
    (next: Day | null, rejection?: string) => {
      if (!next) {
        if (rejection) say(rejection);
        return false;
      }
      return m.commit(next);
    },
    [m, say]
  );

  // reset transient state on day change
  useEffect(() => {
    setSelection(null);
    setArmed(null);
    setPreview(null);
  }, [m.room, m.date]);

  const toInches = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }, []);

  // ----- clicks -----

  const handleClick = useCallback(
    (action: string, event: { shiftKey: boolean; clientX: number; clientY: number }) => {
      if (!m.day) return;
      const [kind, ...rest] = action.split(":");
      const id = rest.join(":");
      const current = m.day;

      if (kind === "cube") {
        const cube = id as CubeId;
        if (mode === "mics" && armed) {
          if ((WIRED_MIC_LABELS as readonly string[]).includes(armed)) {
            const p = toInches(event.clientX, event.clientY);
            if (commit(edits.placeWired(current, armed as WiredMicLabel, p.x, p.y))) setArmed(null);
          } else if (commit(edits.assignMic(current, armed as MicLabel, { cube }), "That cage level already has two mics.")) {
            setArmed(null);
          }
          return;
        }
        if (mode === "animals") {
          const selectedGroup = selection?.kind === "cube" ? edits.groupOfCube(current, selection.id as CubeId) : undefined;
          if (event.shiftKey && selectedGroup && editable) {
            if (selectedGroup.cubes.includes(cube)) {
              if (selectedGroup.cubes.length > 1) commit(edits.removeCubeFromGroup(current, selectedGroup.id, cube));
            } else {
              commit(edits.addCubeToGroup(current, selectedGroup.id, cube));
            }
            return;
          }
          setSelection({ kind: "cube", id: cube });
        }
        return;
      }
      if (kind === "chip") {
        commit(edits.unassignMic(current, id));
        return;
      }
      if (kind === "wired") {
        setSelection({ kind: "wired", id });
        return;
      }
      if (kind === "cage") setSelection({ kind: "cage", id });
      else if (kind === "door") setSelection({ kind: "door", id });
      else if (kind === "wall") setSelection({ kind: "wall", index: Number(id) });
      else if (kind === "floor") {
        if (mode === "mics" && armed && (WIRED_MIC_LABELS as readonly string[]).includes(armed)) {
          const p = toInches(event.clientX, event.clientY);
          if (commit(edits.placeWired(current, armed as WiredMicLabel, p.x, p.y))) setArmed(null);
          return;
        }
        setSelection(null);
      }
    },
    [m.day, mode, armed, selection, editable, commit, toInches]
  );

  // ----- drags (pointer events, so they behave the same everywhere) -----

  const onPointerDown = useCallback(
    (event: ReactPointerEvent) => {
      if (event.button !== 0 || !m.day) return;
      const target = event.target as Element;
      if (target.closest("input, select, textarea")) return;
      const dragEl = target.closest("[data-drag]");
      const clickEl = target.closest("[data-click]");
      const click = clickEl?.getAttribute("data-click") ?? (target.closest("[data-drop='floor']") ? "floor" : undefined);
      const spec = dragEl?.getAttribute("data-drag");
      if (!spec && !click) return;
      const [kind, ...rest] = (spec ?? "none:").split(":");
      const d: Drag = { kind, id: rest.join(":"), click, startX: event.clientX, startY: event.clientY, moved: false };
      if (kind === "cage" || kind === "door") {
        const p = toInches(event.clientX, event.clientY);
        const item = kind === "cage" ? m.day.room.cages.find((c) => c.id === d.id) : m.day.room.doors.find((x) => x.id === d.id);
        if (item) d.offset = { x: p.x - item.x_in, y: p.y - item.y_in };
      }
      drag.current = d;
    },
    [m.day, toInches]
  );

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const d = drag.current;
      if (!d || !m.day) return;
      if (!d.moved) {
        if (Math.hypot(event.clientX - d.startX, event.clientY - d.startY) < 4) return;
        if (d.kind === "none" || !editable) {
          drag.current = null;
          return;
        }
        d.moved = true;
        setArmed(null);
      }
      const p = toInches(event.clientX, event.clientY);
      if (d.kind === "cage" && d.offset) {
        const next = edits.moveCage(m.day, d.id, p.x - d.offset.x, p.y - d.offset.y);
        if (next) {
          d.preview = next;
          setPreview(next);
        }
      } else if (d.kind === "door" && d.offset) {
        const next = edits.moveDoor(m.day, d.id, p.x - d.offset.x, p.y - d.offset.y);
        if (next) {
          d.preview = next;
          setPreview(next);
        }
      } else if (d.kind === "wall") {
        const pts = m.day.room.outline;
        const i = Number(d.id);
        const horizontal = pts[i].y_in === pts[(i + 1) % pts.length].y_in;
        const next = edits.dragWall(m.day, i, horizontal ? p.y : p.x, roomExtent(m.day.room));
        if (next) {
          d.preview = next;
          setPreview(next);
        }
        setSelection({ kind: "wall", index: i });
      } else {
        const label = d.kind === "new" ? (d.id === "cage" ? "Cage" : "Door") : d.id;
        setGhost({ x: event.clientX, y: event.clientY, label, kind: d.kind });
      }
    };

    const up = (event: PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      setGhost(null);
      if (!d || !m.day) return;
      if (!d.moved) {
        if (d.click) handleClick(d.click, event);
        else if (d.kind === "lk" || d.kind === "wired") setArmed((a) => (a === d.id ? null : d.id));
        return;
      }
      if (d.kind === "cage" || d.kind === "door") {
        setPreview(null);
        if (d.preview) commit(d.preview);
        setSelection({ kind: d.kind, id: d.id });
        return;
      }
      if (d.kind === "wall") {
        setPreview(null);
        if (d.preview) {
          const cleaned = edits.finishWallDrag(d.preview);
          commit(cleaned);
          if (cleaned.room.outline.length !== m.day.room.outline.length) setSelection(null);
        }
        return;
      }
      const under = document.elementFromPoint(event.clientX, event.clientY);
      const drop = under?.closest("[data-drop]")?.getAttribute("data-drop") ?? "";
      const p = toInches(event.clientX, event.clientY);
      if (d.kind === "lk") {
        if (drop === "tray") commit(edits.unassignMic(m.day, d.id));
        else if (drop.startsWith("cube:")) commit(edits.assignMic(m.day, d.id as MicLabel, { cube: drop.slice(5) as CubeId }), "That cage level already has two mics.");
        else if (drop.startsWith("door:")) {
          const [, doorId, side] = drop.split(":");
          commit(edits.assignMic(m.day, d.id as MicLabel, { door: { door_id: doorId, side: side as DoorSide } }), "That side of the door already has two mics.");
        }
      } else if (d.kind === "wired") {
        if (drop === "tray") commit(edits.unassignMic(m.day, d.id));
        else if (drop && drop !== "tray") commit(edits.placeWired(m.day, d.id as WiredMicLabel, p.x, p.y));
      } else if (d.kind === "new" && drop && drop !== "tray") {
        const result = d.id === "cage" ? edits.addCage(m.day, p.x - 15, p.y - 15) : edits.addDoor(m.day, p.x - 15, p.y - 15);
        if (result && commit(result.day)) setSelection({ kind: d.id === "cage" ? "cage" : "door", id: result.id });
        else say(d.id === "cage" ? "A cage needs a free spot inside the room." : "A door can't cover a cage or another door.");
      }
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [m.day, editable, toInches, handleClick, commit, say]);

  // ----- keys -----

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = (event.target as Element | null)?.closest?.("input, textarea");
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !typing) {
        event.preventDefault();
        if (event.shiftKey) m.redo();
        else m.undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y" && !typing) {
        event.preventDefault();
        m.redo();
        return;
      }
      if (typing) return;
      if (event.key === "Escape") {
        setArmed(null);
        setSelection(null);
        setMenu(null);
      }
      if ((event.key === "Delete" || event.key === "Backspace") && m.day && mode === "layout") {
        if (selection?.kind === "cage") commit(edits.deleteCage(m.day, selection.id));
        if (selection?.kind === "door") commit(edits.deleteDoor(m.day, selection.id));
        setSelection(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [m, mode, selection, commit]);

  const placed = useMemo(() => {
    const set = new Set<string>();
    m.day?.mic_config.assignments.forEach((a) => set.add(a.mic));
    m.day?.mic_config.wired_mics.forEach((w) => set.add(w.mic));
    return set;
  }, [m.day]);

  if (m.phase.kind === "loading") return <div className="shell center muted">Loading…</div>;
  if (m.phase.kind === "setup") {
    return (
      <div className="shell center">
        <div className="setup">
          <h1>Mic Map</h1>
          <button type="button" className="primary" onClick={() => void m.chooseDataFolder()}>
            Choose data folder
          </button>
        </div>
      </div>
    );
  }

  const selectedGroup = m.day && selection?.kind === "cube" ? edits.groupOfCube(m.day, selection.id as CubeId) : undefined;

  return (
    <div className="shell" onPointerDown={onPointerDown}>
      <header className="topbar">
        <div className="topbar-side">
          <RoomMenu
            open={menu === "room"}
            onToggle={() => setMenu(menu === "room" ? null : "room")}
            onClose={() => setMenu(null)}
            rooms={m.rooms}
            room={m.room}
            onSwitch={(r) => void m.switchRoom(r)}
            onCreate={(name) => void m.createRoom(name)}
            onChangeFolder={() => void m.chooseDataFolder()}
            onImport={async () => {
              setMenu(null);
              if (!m.fs || !m.store) return;
              const folder = await m.fs.pickFolder("Choose the old mic-map data folder");
              if (!folder) return;
              try {
                setImportPlan(await planImport(m.fs, folder, m.store));
              } catch (error) {
                say(messageOf(error));
              }
            }}
          />
        </div>

        {m.room ? (
          <div className="datebar">
            <button type="button" className="icon-btn" aria-label="Previous day" onClick={() => m.stepDay(-1)}>
              <Icon name="chevron-left" />
            </button>
            <label className="date-label">
              {formatDayLabel(m.date).replace(/, \d{4}$/, "")}
              <input type="date" value={m.date} max={m.today} onChange={(e) => e.target.value && void m.goToDate(e.target.value)} aria-label="Pick a day" />
            </label>
            <button type="button" className="icon-btn" aria-label="Next day" disabled={m.date >= m.today} onClick={() => m.stepDay(1)}>
              <Icon name="chevron-right" />
            </button>
            {m.date < m.today && m.day ? (
              <button
                type="button"
                className={`icon-btn ${m.locked ? "" : "warn"}`}
                aria-label={m.locked ? "Unlock this day to edit it" : "Lock this day"}
                title={m.locked ? "Unlock to edit" : "Lock"}
                onClick={() => m.setUnlocked(!m.unlocked)}
              >
                <Icon name={m.locked ? "lock" : "unlock"} />
              </button>
            ) : null}
          </div>
        ) : (
          <div />
        )}

        <div className="topbar-side right">
          <UpdatePill beforeInstall={m.finishSaving} />
          {m.day ? (
            <>
              <div className="segmented" role="group" aria-label="Mode">
                {(["mics", "animals", "layout"] as Mode[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={mode === value ? "active" : ""}
                    onClick={() => {
                      setMode(value);
                      setSelection(null);
                      setArmed(null);
                    }}
                  >
                    {value === "mics" ? "Mics" : value === "animals" ? "Animals" : "Layout"}
                  </button>
                ))}
              </div>
              <SaveIndicator save={m.save} locked={m.locked} />
              <div className="popover-anchor">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Copy from another day"
                  title={m.locked ? "Unlock this day to copy into it" : "Copy from another day"}
                  disabled={m.locked}
                  onClick={() => setMenu(menu === "copy" ? null : "copy")}
                >
                  <Icon name="copy" />
                </button>
                {menu === "copy" && m.store ? (
                  <CopyFromDay
                    days={m.days}
                    current={m.date}
                    load={(iso) => m.store!.readDay(m.room, iso)}
                    onClose={() => setMenu(null)}
                    onCopy={(source, parts, fromIso) => {
                      if (!m.day) return;
                      const { day: next, dropped } = edits.copyFromDay(m.day, source, parts);
                      if (m.commit(next)) {
                        setSelection(null);
                        const what = [parts.animals && "animals", parts.mics && "mics", parts.layout && "layout"].filter(Boolean) as string[];
                        const list = what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what[what.length - 1]}` : what[0];
                        say(
                          `Copied ${list} from ${formatDayLabel(fromIso).replace(/, \d{4}$/, "")}.` +
                            (dropped ? ` ${dropped} item${dropped === 1 ? "" : "s"} pointed at cages or doors this day doesn't have and were left out.` : "") +
                            " Ctrl+Z undoes it."
                        );
                      }
                      setMenu(null);
                    }}
                  />
                ) : null}
              </div>
              <div className="popover-anchor">
                <button type="button" className="icon-btn" aria-label="Day folder" onClick={() => setMenu(menu === "folder" ? null : "folder")}>
                  <Icon name="folder" />
                </button>
                {menu === "folder" ? (
                  <div className="popover files">
                    <div className="popover-title">
                      {m.room} / {m.date}
                    </div>
                    <div className="file-row mono">
                      <span>mic_map.csv</span>
                      <span className="muted">{placed.size} rows</span>
                    </div>
                    <div className="file-row mono">map.png</div>
                    <div className="file-row mono">day.json</div>
                    <div className="sep" />
                    <div className="file-row mono">
                      <span>master_mic_map.csv</span>
                      <span className="muted">all days</span>
                    </div>
                    {m.fs?.kind === "desktop" ? (
                      <button
                        type="button"
                        className="ghost-btn"
                        onClick={() => {
                          m.openFolder();
                          setMenu(null);
                        }}
                      >
                        Open folder
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      </header>

      <main className="stage">
        {m.phase.kind === "error" ? (
          <div className="error-text">{m.phase.message}</div>
        ) : m.phase.kind === "no-rooms" ? (
          <EmptyRooms onCreate={(name) => void m.createRoom(name)} onImport={() => setMenu("room")} />
        ) : m.phase.kind === "no-day" ? (
          <button type="button" className="ghost-btn big" onClick={() => void m.createDayHere()}>
            Create map for this day
          </button>
        ) : day ? (
          <div className="map-wrap" style={{ aspectRatio: `${roomExtent(day.room).w + 28} / ${roomExtent(day.room).h + 28}` }}>
            <MapSvg ref={svgRef} day={day} mode={mode} selection={selection} groupCubes={selectedGroup?.cubes ?? []} />
          </div>
        ) : null}

        {m.day && mode === "animals" && selection?.kind === "cube" ? (
          <AnimalCard
            day={m.day}
            cube={selection.id as CubeId}
            editable={editable}
            onClose={() => setSelection(null)}
            commit={(next) => commit(next)}
          />
        ) : null}
        {m.day && mode === "mics" && selection?.kind === "wired" ? (
          <WiredCard day={m.day} mic={selection.id} editable={editable} onClose={() => setSelection(null)} commit={(next) => commit(next)} />
        ) : null}

        {flash ? <div className="toast">{flash}</div> : null}
      </main>

      {m.day && mode === "mics" ? (
        <footer className="tray" data-drop="tray">
          <div className="pills">
            {ALL_MIC_LABELS.filter((mic) => !placed.has(mic)).map((mic) => (
              <button key={mic} type="button" className={`pill ${armed === mic ? "armed" : ""}`} data-drag={`lk:${mic}`} disabled={!editable}>
                {mic}
              </button>
            ))}
            {WIRED_MIC_LABELS.filter((mic) => !placed.has(mic)).map((mic) => (
              <button key={mic} type="button" className={`pill wired ${armed === mic ? "armed" : ""}`} data-drag={`wired:${mic}`} disabled={!editable}>
                {mic}
              </button>
            ))}
          </div>
          <span className="muted small nowrap">{placed.size} placed</span>
        </footer>
      ) : null}

      {m.day && mode === "layout" ? (
        <LayoutBar
          day={m.day}
          selection={selection}
          editable={editable}
          commit={(next) => commit(next)}
          onSelect={setSelection}
        />
      ) : null}

      {ghost ? (
        <div className={`ghost ${ghost.kind === "new" ? "token" : ghost.kind === "wired" ? "pill wired" : "pill armed"}`} style={{ left: ghost.x, top: ghost.y }}>
          {ghost.label}
        </div>
      ) : null}

      {importPlan && m.store ? (
        <ImportDialog
          plan={importPlan}
          onCancel={() => setImportPlan(null)}
          onRun={async (choices) => {
            try {
              const count = await runImport(importPlan, choices, m.store!);
              setImportPlan(null);
              await m.refreshRooms();
              say(`Imported ${count} day${count === 1 ? "" : "s"}.`);
            } catch (error) {
              say(messageOf(error));
            }
          }}
        />
      ) : null}
    </div>
  );
}
