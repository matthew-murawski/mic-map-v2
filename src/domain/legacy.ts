import { parseMicMapBundle } from "./micMapBundle";
import { parseMonkeyConfig, parseRoom, type MonkeyConfig, type Room } from "./model";
import type { Day } from "./day";

/**
 * Reads files written by mic-map v1: mic map bundles (format versions 1-3), and loose
 * room_config_*.json / animal_config_*.json files.
 */

/** Date from a v1 file name: 2026-07-15, 2026_07_15, 7-15-2026 or 6-17-26. */
export function dateFromFileName(fileName: string): string | null {
  const iso = /(\d{4})[-_](\d{1,2})[-_](\d{1,2})/.exec(fileName);
  if (iso) return makeIso(+iso[1], +iso[2], +iso[3]);
  const us = /(\d{1,2})[-_](\d{1,2})[-_](\d{2,4})(?!\d)/.exec(fileName);
  if (us) {
    const year = us[3].length === 2 ? 2000 + +us[3] : +us[3];
    return makeIso(year, +us[1], +us[2]);
  }
  return null;
}

function makeIso(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export type LegacyFile =
  | { kind: "day"; day: Day; date: string | null; warnings: string[] }
  | { kind: "room"; room: Room; warnings: string[] }
  | { kind: "animals"; animals: MonkeyConfig; warnings: string[] }
  | { kind: "invalid"; errors: string[] };

export function readLegacyFile(fileName: string, text: string): LegacyFile {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { kind: "invalid", errors: [`${fileName} is not valid JSON.`] };
  }

  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

  if (record.format === "colony-mic-map-bundle") {
    const result = parseMicMapBundle(alignRoomNames(value));
    if (!result.ok) return { kind: "invalid", errors: result.errors };
    const date = result.value.date ?? dateFromFileName(fileName);
    const day: Day = date ? { ...result.value, date } : result.value;
    return { kind: "day", day, date, warnings: result.warnings };
  }

  if (Array.isArray(record.cages)) {
    const result = parseRoom(value);
    return result.ok ? { kind: "room", room: result.value, warnings: result.warnings } : { kind: "invalid", errors: result.errors };
  }

  if (Array.isArray(record.groups)) {
    const result = parseMonkeyConfig(value);
    return result.ok ? { kind: "animals", animals: result.value, warnings: result.warnings } : { kind: "invalid", errors: result.errors };
  }

  return { kind: "invalid", errors: [`${fileName} is not a mic map, room or animal file.`] };
}

/** Room folder name for an imported day. v1 forked rooms by date ("4055-2026_07_15"): strip that suffix. */
export function roomFolderName(roomName: string): string {
  const base = roomName.replace(/[-_ ]+\d{4}[-_]\d{1,2}[-_]\d{1,2}$/, "").trim() || roomName;
  return safeName(base);
}

export function safeName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim() || "room";
}

/**
 * A bundle is self-contained, so the room it carries is the room. v1 sometimes left the animal or mic
 * config pointing at an older room name; point them at the bundled room instead of rejecting the file.
 */
export function alignRoomNames(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const bundle = value as Record<string, unknown>;
  const room = bundle.room as Record<string, unknown> | undefined;
  if (!room || typeof room.name !== "string") return value;
  const fix = (key: string) => {
    const part = bundle[key] as Record<string, unknown> | undefined;
    return part && typeof part === "object" ? { ...part, room: room.name } : part;
  };
  return { ...bundle, animal_config: fix("animal_config"), monkey_config: fix("monkey_config"), mic_config: fix("mic_config") };
}
