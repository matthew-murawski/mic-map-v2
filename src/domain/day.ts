import { getCubeCenterById, getDoorCenterByTarget, CUBE_SIZE_IN, parseCubeId } from "./geometry";
import { buildMicMapBundle, type MicMapBundle } from "./micMapBundle";
import {
  isCubeMicAssignment,
  isParabolicMicLabel,
  isReferenceMicLabel,
  rectangleOutline,
  type MicConfig,
  type MonkeyConfig,
  type Room,
  type WiredMicElevation
} from "./model";

/** A recording day: one room's full layout, animals and mics. Saved as day.json (bundle v4). */
export type Day = MicMapBundle;

export function todayIso(now = new Date()): string {
  return toIso(now);
}

export function toIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function fromIso(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, days: number): string {
  const date = fromIso(iso);
  date.setDate(date.getDate() + days);
  return toIso(date);
}

export function formatDayLabel(iso: string): string {
  return fromIso(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

export function emptyRoom(name: string, widthIn = 240, depthIn = 120): Room {
  return { name, width_in: widthIn, depth_in: depthIn, grid_in: 5, outline: rectangleOutline(widthIn, depthIn), cages: [], doors: [] };
}

export function emptyDay(roomName: string, date: string): Day {
  return newDay(emptyRoom(roomName), { name: date, room: roomName, groups: [], merged_cages: [] }, null, date);
}

/** A new day that starts as a full copy of an earlier one, so only what changed needs editing. */
export function dayFrom(previous: Day, date: string): Day {
  const copy = structuredClone(previous);
  return newDay(copy.room, copy.animal_config, copy.mic_config, date);
}

function newDay(room: Room, animals: MonkeyConfig, mics: MicConfig | null, date: string): Day {
  return buildMicMapBundle(
    room,
    { ...animals, name: date, room: room.name },
    {
      name: date,
      room: room.name,
      animal_config: date,
      assignments: mics?.assignments ?? [],
      wired_mics: mics?.wired_mics ?? []
    },
    date
  );
}

export function serializeDay(day: Day): string {
  return `${JSON.stringify(withBoundingBox(day), null, 2)}\n`;
}

/** Keep width_in/depth_in equal to the outline's bounding box for readers that ignore the outline. */
export function withBoundingBox(day: Day): Day {
  const xs = day.room.outline.map((p) => p.x_in);
  const ys = day.room.outline.map((p) => p.y_in);
  const width = Math.max(day.room.width_in, ...xs);
  const depth = Math.max(day.room.depth_in, ...ys);
  return { ...day, room: { ...day.room, width_in: width, depth_in: depth } };
}

export const CSV_COLUMNS = [
  "date",
  "room",
  "mic",
  "mic_type",
  "target_type",
  "cage_id",
  "level",
  "cube",
  "door_id",
  "door_side",
  "x_in",
  "y_in",
  "z_in",
  "group_type",
  "monkeys"
] as const;

type Cell = string | number;

/** One row per placed mic. Same columns in each day's mic_map.csv and in master_mic_map.csv. */
export function dayRows(day: Day, date = day.date ?? day.mic_config.name): Cell[][] {
  const { room, animal_config: animals, mic_config: mics } = day;
  const rows: Cell[][] = [];

  for (const assignment of mics.assignments) {
    if (isCubeMicAssignment(assignment)) {
      const parsed = parseCubeId(assignment.cube);
      const center = getCubeCenterById(room, assignment.cube);
      const group = animals.groups.find((g) => g.cubes.includes(assignment.cube));
      rows.push([
        date, room.name, assignment.mic, "lk", "cube", parsed.cage_id, parsed.level, assignment.cube, "", "",
        round(center?.x_in), round(center?.y_in), round(center?.z_in), group?.type ?? "", group?.monkeys.join("; ") ?? ""
      ]);
    } else {
      const center = getDoorCenterByTarget(room, assignment.door);
      rows.push([
        date, room.name, assignment.mic, "lk", "door", "", "", "", assignment.door.door_id, assignment.door.side,
        round(center?.x_in), round(center?.y_in), "", "", ""
      ]);
    }
  }

  for (const wired of mics.wired_mics) {
    const type = isParabolicMicLabel(wired.mic) ? "parabolic" : isReferenceMicLabel(wired.mic) ? "reference" : "wired";
    rows.push([
      date, room.name, wired.mic, type, "point", "", wired.elevation ?? "top", "", "", "",
      round(wired.x_in), round(wired.y_in), elevationZ(wired.elevation), "", ""
    ]);
  }

  return rows;
}

export function dayCsv(day: Day): string {
  return toCsv([[...CSV_COLUMNS], ...dayRows(day)]);
}

export function masterCsv(days: Day[]): string {
  const sorted = [...days].sort((a, b) => (dayDate(a) + a.room.name).localeCompare(dayDate(b) + b.room.name));
  return toCsv([[...CSV_COLUMNS], ...sorted.flatMap((day) => dayRows(day))]);
}

export function dayDate(day: Day): string {
  return day.date ?? day.mic_config.name;
}

function elevationZ(elevation: WiredMicElevation | undefined): number {
  if (elevation === "bottom") return CUBE_SIZE_IN / 2;
  if (elevation === "middle") return CUBE_SIZE_IN;
  return CUBE_SIZE_IN + CUBE_SIZE_IN / 2;
}

function round(value: number | undefined): Cell {
  return value === undefined ? "" : Math.round(value * 100) / 100;
}

export function toCsv(rows: Cell[][]): string {
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

function csvCell(value: Cell): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
