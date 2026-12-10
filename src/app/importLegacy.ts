import { readLegacyFile, roomFolderName } from "../domain/legacy";
import type { Day } from "../domain/day";
import type { DataStore } from "../storage/dataStore";
import { joinPath, type FileSystem } from "../storage/fs";
import { renderDayPng } from "../ui/exportPng";

export interface ImportCandidate {
  file: string;
  day: Day;
}

export interface ImportItem {
  room: string;
  date: string;
  candidates: ImportCandidate[];
  /** A day folder for this room and date already exists in the data folder: left alone. */
  exists: boolean;
}

export interface ImportPlan {
  items: ImportItem[];
  skipped: { file: string; reason: string }[];
}

/** Finds v1 mic maps (bundle versions 1-3) anywhere up to three folders deep. */
export async function planImport(fs: FileSystem, folder: string, store: DataStore): Promise<ImportPlan> {
  const files: string[] = [];
  const walk = async (dir: string, depth: number) => {
    for (const entry of await fs.listDir(dir)) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const path = joinPath(dir, entry.name);
      if (entry.isDir && depth < 3) await walk(path, depth + 1);
      else if (!entry.isDir && entry.name.toLowerCase().endsWith(".json")) files.push(path);
    }
  };
  await walk(folder, 0);

  const byKey = new Map<string, ImportItem>();
  const skipped: ImportPlan["skipped"] = [];
  for (const file of files) {
    const name = file.split("/").pop() ?? file;
    const text = await fs.readText(file);
    if (text === null) continue;
    const result = readLegacyFile(name, text);
    if (result.kind !== "day") {
      if (result.kind === "invalid" && /mic_map/i.test(name)) skipped.push({ file: name, reason: result.errors[0] ?? "Unreadable." });
      continue;
    }
    if (!result.date) {
      skipped.push({ file: name, reason: "No date in the file name." });
      continue;
    }
    const room = roomFolderName(result.day.room.name);
    const key = `${room}/${result.date}`;
    const item = byKey.get(key) ?? { room, date: result.date, candidates: [], exists: false };
    item.candidates.push({ file: name, day: result.day });
    byKey.set(key, item);
  }

  const items = [...byKey.values()].sort((a, b) => (a.room + a.date).localeCompare(b.room + b.date));
  for (const item of items) item.exists = (await store.readDay(item.room, item.date).catch(() => null)) !== null;
  return { items, skipped };
}

/** Writes each chosen candidate as a v2 day folder. choices maps "room/date" to the chosen candidate index. */
export async function runImport(plan: ImportPlan, choices: Record<string, number>, store: DataStore): Promise<number> {
  let written = 0;
  for (const item of plan.items) {
    if (item.exists) continue;
    const pick = item.candidates[choices[`${item.room}/${item.date}`] ?? 0];
    if (!pick) continue;
    const day: Day = {
      ...pick.day,
      date: item.date,
      room: { ...pick.day.room, name: item.room },
      animal_config: { ...pick.day.animal_config, room: item.room },
      mic_config: { ...pick.day.mic_config, room: item.room }
    };
    await store.writeDay(item.room, item.date, day);
    try {
      await store.writeDayImage(item.room, item.date, await renderDayPng(day, item.room, item.date));
    } catch {
      // the image is regenerated the next time the day is edited
    }
    written++;
  }
  await store.writeMaster();
  return written;
}
