import { dayCsv, masterCsv, serializeDay, type Day } from "../domain/day";
import { alignRoomNames } from "../domain/legacy";
import { parseMicMapBundle } from "../domain/micMapBundle";
import { joinPath, type FileSystem } from "./fs";

/**
 * Layout of the data folder:
 *   <data>/master_mic_map.csv
 *   <data>/<room>/<YYYY-MM-DD>/day.json | mic_map.csv | map.png
 */
export const DAY_FILE = "day.json";
export const DAY_CSV = "mic_map.csv";
export const DAY_PNG = "map.png";
export const MASTER_CSV = "master_mic_map.csv";
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export class DataStore {
  constructor(
    readonly fs: FileSystem,
    readonly root: string
  ) {}

  dayFolder(room: string, date: string): string {
    return joinPath(this.root, room, date);
  }

  async listRooms(): Promise<string[]> {
    const entries = await this.fs.listDir(this.root);
    const rooms: string[] = [];
    for (const entry of entries) {
      if (!entry.isDir || entry.name.startsWith(".")) continue;
      rooms.push(entry.name);
    }
    return rooms.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }

  /** Dates that have a saved day.json, oldest first. */
  async listDays(room: string): Promise<string[]> {
    const entries = await this.fs.listDir(joinPath(this.root, room));
    return entries
      .filter((e) => e.isDir && ISO.test(e.name))
      .map((e) => e.name)
      .sort();
  }

  async readDay(room: string, date: string): Promise<Day | null> {
    const text = await this.fs.readText(joinPath(this.dayFolder(room, date), DAY_FILE));
    if (text === null) return null;
    const parsed = parseMicMapBundle(alignRoomNames(JSON.parse(text)));
    if (!parsed.ok) throw new Error(`${room}/${date}/${DAY_FILE}: ${parsed.errors.join(" ")}`);
    return { ...parsed.value, date };
  }

  async writeDay(room: string, date: string, day: Day): Promise<void> {
    const folder = this.dayFolder(room, date);
    await this.fs.writeText(joinPath(folder, DAY_FILE), serializeDay({ ...day, date }));
    await this.fs.writeText(joinPath(folder, DAY_CSV), dayCsv({ ...day, date }));
  }

  async writeDayImage(room: string, date: string, png: Uint8Array): Promise<void> {
    await this.fs.writeBytes(joinPath(this.dayFolder(room, date), DAY_PNG), png);
  }

  /** Rebuilds the master spreadsheet from every day folder, so it never drifts from them. */
  async writeMaster(): Promise<void> {
    const days: Day[] = [];
    for (const room of await this.listRooms()) {
      for (const date of await this.listDays(room)) {
        try {
          const day = await this.readDay(room, date);
          if (day) days.push(day);
        } catch {
          // a damaged day file is left out of the master rather than blocking every save
        }
      }
    }
    await this.fs.writeText(joinPath(this.root, MASTER_CSV), masterCsv(days));
  }

  openDayFolder(room: string, date: string): Promise<void> {
    return this.fs.openFolder(this.dayFolder(room, date));
  }
}
