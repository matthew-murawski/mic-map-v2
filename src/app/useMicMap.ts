import { useCallback, useEffect, useRef, useState } from "react";

import { dayFrom, emptyDay, todayIso, type Day } from "../domain/day";
import { safeName } from "../domain/legacy";
import { DataStore } from "../storage/dataStore";
import { createFileSystem, type FileSystem } from "../storage/fs";
import { renderDayPng } from "../ui/exportPng";

const DATA_DIR_KEY = "mic-map.dataDir";
const ROOM_KEY = "mic-map.room";

export type SaveState = { kind: "saved" } | { kind: "saving" } | { kind: "error"; message: string };

export type Phase =
  | { kind: "loading" }
  | { kind: "setup" }
  | { kind: "no-rooms" }
  | { kind: "no-day" }
  | { kind: "ready" }
  | { kind: "error"; message: string };

/** Data folder, room, date and the open day, with autosave. */
export function useMicMap() {
  const [fs, setFs] = useState<FileSystem | null>(null);
  const [store, setStore] = useState<DataStore | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [rooms, setRooms] = useState<string[]>([]);
  const [room, setRoom] = useState<string>("");
  const [days, setDays] = useState<string[]>([]);
  const [date, setDate] = useState<string>(todayIso());
  const [day, setDay] = useState<Day | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [save, setSave] = useState<SaveState>({ kind: "saved" });
  const history = useRef<{ undo: Day[]; redo: Day[] }>({ undo: [], redo: [] });
  const pending = useRef<{ room: string; date: string; day: Day } | null>(null);
  const timers = useRef<{ day?: number; slow?: number }>({});

  const today = todayIso();
  const locked = date < today && !unlocked;

  // ----- saving -----

  // The map image and the master CSV are slower, so they follow a moment after the day itself.
  const slowJob = useRef<{ room: string; date: string; day: Day } | null>(null);

  const writeSlow = useCallback(async () => {
    const job = slowJob.current;
    if (!job || !store) return;
    slowJob.current = null;
    try {
      await store.writeDayImage(job.room, job.date, await renderDayPng(job.day, job.room, job.date));
    } catch (error) {
      setSave({ kind: "error", message: `Saved, but the map image failed: ${messageOf(error)}` });
    }
    try {
      await store.writeMaster();
    } catch (error) {
      setSave({ kind: "error", message: `Saved, but ${"master_mic_map.csv"} could not be updated. Is it open in Excel? (${messageOf(error)})` });
    }
  }, [store]);

  const flush = useCallback(async () => {
    const job = pending.current;
    if (!job || !store) return;
    pending.current = null;
    try {
      await store.writeDay(job.room, job.date, job.day);
      setSave({ kind: "saved" });
      setDays((list) => (list.includes(job.date) ? list : [...list, job.date].sort()));
    } catch (error) {
      setSave({ kind: "error", message: `Could not save: ${messageOf(error)}` });
      return;
    }
    slowJob.current = job;
    window.clearTimeout(timers.current.slow);
    timers.current.slow = window.setTimeout(() => void writeSlow(), 1200);
  }, [store, writeSlow]);

  /** Writes everything still waiting (day, image, master) right now, e.g. before the app restarts to update. */
  const finishSaving = useCallback(async () => {
    window.clearTimeout(timers.current.day);
    window.clearTimeout(timers.current.slow);
    await flush();
    window.clearTimeout(timers.current.slow);
    await writeSlow();
  }, [flush, writeSlow]);

  const scheduleSave = useCallback(
    (forRoom: string, forDate: string, next: Day, immediate = false) => {
      pending.current = { room: forRoom, date: forDate, day: next };
      setSave({ kind: "saving" });
      window.clearTimeout(timers.current.day);
      timers.current.day = window.setTimeout(() => void flush(), immediate ? 0 : 400);
    },
    [flush]
  );

  useEffect(() => {
    const onUnload = () => void flush();
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [flush]);

  // ----- opening -----

  const openDay = useCallback(
    async (s: DataStore, roomName: string, iso: string) => {
      await flush();
      history.current = { undo: [], redo: [] };
      setUnlocked(false);
      setDate(iso);
      const list = await s.listDays(roomName);
      setDays(list);
      let loaded: Day | null;
      try {
        loaded = await s.readDay(roomName, iso);
      } catch (error) {
        setDay(null);
        setPhase({ kind: "error", message: messageOf(error) });
        return;
      }
      if (!loaded && iso === todayIso()) {
        // Today starts as a copy of the latest earlier day.
        const previous = [...list].reverse().find((d) => d < iso);
        const source = previous ? await s.readDay(roomName, previous) : null;
        loaded = source ? dayFrom(source, iso) : emptyDay(roomName, iso);
        await s.writeDay(roomName, iso, loaded);
        setDays([...list, iso].sort());
        void s.writeDayImage(roomName, iso, await renderDayPng(loaded, roomName, iso)).catch(() => undefined);
        void s.writeMaster().catch(() => undefined);
      }
      setDay(loaded);
      setPhase(loaded ? { kind: "ready" } : { kind: "no-day" });
    },
    [flush]
  );

  const openRoom = useCallback(
    async (s: DataStore, roomName: string) => {
      setRoom(roomName);
      localStorage.setItem(ROOM_KEY, roomName);
      await openDay(s, roomName, todayIso());
    },
    [openDay]
  );

  const openDataFolder = useCallback(
    async (f: FileSystem, dir: string) => {
      const s = new DataStore(f, dir);
      setStore(s);
      const list = await s.listRooms();
      setRooms(list);
      if (list.length === 0) {
        setPhase({ kind: "no-rooms" });
        return;
      }
      const remembered = localStorage.getItem(ROOM_KEY);
      await openRoom(s, remembered && list.includes(remembered) ? remembered : list[0]);
    },
    [openRoom]
  );

  useEffect(() => {
    void (async () => {
      try {
        const f = await createFileSystem();
        setFs(f);
        const dir = localStorage.getItem(DATA_DIR_KEY) ?? (f.kind === "browser" ? "browser-data" : null);
        if (!dir) {
          setPhase({ kind: "setup" });
          return;
        }
        await openDataFolder(f, dir);
      } catch (error) {
        setPhase({ kind: "error", message: messageOf(error) });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- actions -----

  const chooseDataFolder = useCallback(async () => {
    if (!fs) return;
    const dir = await fs.pickFolder("Choose the folder where mic maps are saved");
    if (!dir) return;
    localStorage.setItem(DATA_DIR_KEY, dir);
    setPhase({ kind: "loading" });
    try {
      await openDataFolder(fs, dir);
    } catch (error) {
      setPhase({ kind: "error", message: messageOf(error) });
    }
  }, [fs, openDataFolder]);

  const createRoom = useCallback(
    async (name: string) => {
      if (!store) return;
      const folder = safeName(name);
      const iso = todayIso();
      const fresh = emptyDay(folder, iso);
      await store.writeDay(folder, iso, fresh);
      setRooms(await store.listRooms());
      await openRoom(store, folder);
    },
    [store, openRoom]
  );

  const switchRoom = useCallback(
    async (name: string) => {
      if (store) await openRoom(store, name);
    },
    [store, openRoom]
  );

  const goToDate = useCallback(
    async (iso: string) => {
      if (store && room) await openDay(store, room, iso > todayIso() ? todayIso() : iso);
    },
    [store, room, openDay]
  );

  const stepDay = useCallback(
    (direction: -1 | 1) => {
      const list = days.includes(today) ? days : [...days, today].sort();
      const target = direction < 0 ? [...list].reverse().find((d) => d < date) : list.find((d) => d > date);
      if (target) void goToDate(target);
    },
    [days, date, today, goToDate]
  );

  /** Creates a map for an empty past day from the closest earlier one. */
  const createDayHere = useCallback(async () => {
    if (!store || !room) return;
    const previous = [...days].reverse().find((d) => d < date) ?? days[0];
    const source = previous ? await store.readDay(room, previous) : null;
    const created = source ? dayFrom(source, date) : emptyDay(room, date);
    setUnlocked(true);
    setDay(created);
    setPhase({ kind: "ready" });
    scheduleSave(room, date, created, true);
  }, [store, room, days, date, scheduleSave]);

  const commit = useCallback(
    (next: Day | null) => {
      if (!next || !day || locked) return false;
      history.current.undo.push(day);
      if (history.current.undo.length > 100) history.current.undo.shift();
      history.current.redo = [];
      setDay(next);
      scheduleSave(room, date, next);
      return true;
    },
    [day, locked, room, date, scheduleSave]
  );

  const undo = useCallback(() => {
    const previous = history.current.undo.pop();
    if (!previous || !day || locked) return;
    history.current.redo.push(day);
    setDay(previous);
    scheduleSave(room, date, previous);
  }, [day, locked, room, date, scheduleSave]);

  const redo = useCallback(() => {
    const next = history.current.redo.pop();
    if (!next || !day || locked) return;
    history.current.undo.push(day);
    setDay(next);
    scheduleSave(room, date, next);
  }, [day, locked, room, date, scheduleSave]);

  const openFolder = useCallback(() => {
    if (store && room) void store.openDayFolder(room, date);
  }, [store, room, date]);

  const refreshRooms = useCallback(async () => {
    if (!store) return;
    const list = await store.listRooms();
    setRooms(list);
    if (list.length > 0 && !room) await openRoom(store, list[0]);
    else if (room) await openDay(store, room, date);
  }, [store, room, date, openRoom, openDay]);

  return {
    fs,
    store,
    phase,
    rooms,
    room,
    days,
    date,
    today,
    day,
    locked,
    unlocked,
    setUnlocked,
    save,
    chooseDataFolder,
    createRoom,
    switchRoom,
    goToDate,
    stepDay,
    createDayHere,
    commit,
    undo,
    redo,
    openFolder,
    refreshRooms,
    finishSaving
  };
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
