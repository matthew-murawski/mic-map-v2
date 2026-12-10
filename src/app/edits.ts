import type { Day } from "../domain/day";
import { CUBE_SIZE_IN, makeCubeId, parseCubeId } from "../domain/geometry";
import { addNotch, cleanOutline, facingHalves, moveWall, rectInsideOutline, sideNeighbors, type RectIn } from "../domain/layout";
import {
  MAX_MICS_PER_CUBE,
  MAX_MICS_PER_DOOR_SIDE,
  isCubeMicAssignment,
  type CageOrientation,
  type CubeId,
  type DoorOrientation,
  type DoorSide,
  type GroupType,
  type MicAssignment,
  type MicLabel,
  type MonkeyGroup,
  type WiredMicElevation,
  type WiredMicLabel,
  type WiredMicOrientation,
  type WiredMicPlacement
} from "../domain/model";

/** Pure edits on a Day. Each returns a new Day, or null when the edit breaks a rule (the UI snaps back). */

export type MicTarget = { cube: CubeId } | { door: { door_id: string; side: DoorSide } };

const withMics = (day: Day, patch: Partial<Day["mic_config"]>): Day => ({ ...day, mic_config: { ...day.mic_config, ...patch } });
const withRoom = (day: Day, patch: Partial<Day["room"]>): Day => ({ ...day, room: { ...day.room, ...patch } });
const withGroups = (day: Day, groups: MonkeyGroup[]): Day => ({ ...day, animal_config: { ...day.animal_config, groups } });

// ----- mics -----

export function assignMic(day: Day, mic: MicLabel, target: MicTarget): Day | null {
  const others = day.mic_config.assignments.filter((a) => a.mic !== mic);
  const sameTarget = others.filter((a) =>
    "cube" in target
      ? isCubeMicAssignment(a) && a.cube === target.cube
      : !isCubeMicAssignment(a) && a.door.door_id === target.door.door_id && a.door.side === target.door.side
  );
  const limit = "cube" in target ? MAX_MICS_PER_CUBE : MAX_MICS_PER_DOOR_SIDE;
  if (sameTarget.length >= limit) return null;
  const assignment: MicAssignment = "cube" in target ? { mic, cube: target.cube } : { mic, door: target.door };
  return withMics(day, { assignments: [...others, assignment] });
}

export function unassignMic(day: Day, mic: string): Day {
  return withMics(day, {
    assignments: day.mic_config.assignments.filter((a) => a.mic !== mic),
    wired_mics: day.mic_config.wired_mics.filter((w) => w.mic !== mic)
  });
}

export function placeWired(day: Day, mic: WiredMicLabel, x: number, y: number): Day {
  const existing = day.mic_config.wired_mics.find((w) => w.mic === mic);
  const placement: WiredMicPlacement = {
    mic,
    x_in: round1(x),
    y_in: round1(y),
    orientation_deg: existing?.orientation_deg ?? 0,
    elevation: existing?.elevation ?? "top"
  };
  return withMics(day, { wired_mics: [...day.mic_config.wired_mics.filter((w) => w.mic !== mic), placement] });
}

export function updateWired(day: Day, mic: string, patch: { orientation_deg?: WiredMicOrientation; elevation?: WiredMicElevation }): Day {
  return withMics(day, { wired_mics: day.mic_config.wired_mics.map((w) => (w.mic === mic ? { ...w, ...patch } : w)) });
}

export function clearMics(day: Day): Day {
  return withMics(day, { assignments: [], wired_mics: [] });
}

// ----- animals -----

export function groupType(names: string[]): GroupType {
  const n = names.filter((name) => name.trim() !== "").length;
  return n <= 1 ? "single" : n === 2 ? "pair" : "family";
}

export function groupOfCube(day: Day, cube: CubeId): MonkeyGroup | undefined {
  return day.animal_config.groups.find((g) => g.cubes.includes(cube));
}

export function setGroupNames(day: Day, groupId: string, names: string[]): Day {
  return withGroups(day, day.animal_config.groups.map((g) => (g.id === groupId ? { ...g, monkeys: names, type: groupType(names) } : g)));
}

export function addGroup(day: Day, cube: CubeId): Day {
  const ids = new Set(day.animal_config.groups.map((g) => g.id));
  let n = day.animal_config.groups.length + 1;
  while (ids.has(`group_${n}`)) n++;
  const groups = removeCubes(day.animal_config.groups, [cube]);
  return withGroups(day, [...groups, { id: `group_${n}`, type: "single", monkeys: [""], cubes: [cube] }]);
}

export function removeGroup(day: Day, groupId: string): Day {
  return withGroups(day, day.animal_config.groups.filter((g) => g.id !== groupId));
}

/** Adds a cube to a group (families can span cubes and cages), taking it from any other group. */
export function addCubeToGroup(day: Day, groupId: string, cube: CubeId): Day {
  const groups = removeCubes(day.animal_config.groups, [cube]).map((g) => (g.id === groupId ? { ...g, cubes: [...g.cubes, cube] } : g));
  return withGroups(day, groups);
}

export function removeCubeFromGroup(day: Day, groupId: string, cube: CubeId): Day {
  const groups = day.animal_config.groups
    .map((g) => (g.id === groupId ? { ...g, cubes: g.cubes.filter((c) => c !== cube) } : g))
    .filter((g) => g.cubes.length > 0);
  return withGroups(day, groups);
}

// ----- L-shaped groups: a group can reach into one half of the cage beside it -----

export interface JoinOption {
  cube: CubeId;
  cageId: string;
  level: "top" | "bottom";
  side: "left" | "right";
  /** Names of a group that lives only in that half; they move into this group when joined. */
  occupants: string[];
}

/** Halves of side-by-side cages that this group could reach into. */
export function joinOptions(day: Day, groupId: string): JoinOption[] {
  const group = day.animal_config.groups.find((g) => g.id === groupId);
  if (!group) return [];
  const myCages = new Set(group.cubes.map((c) => parseCubeId(c).cage_id));
  const options: JoinOption[] = [];
  for (const cageId of myCages) {
    for (const { cage, side } of sideNeighbors(day.room, cageId)) {
      if (myCages.has(cage.id)) continue;
      // The neighbor sits on `side` of us, so its halves facing us are on its other side.
      for (const half of facingHalves(cage, side === "right" ? "left" : "right")) {
        if (group.cubes.includes(half.cube) || options.some((o) => o.cube === half.cube)) continue;
        const owner = groupOfCube(day, half.cube);
        const occupants = owner && owner.cubes.length === 1 ? owner.monkeys.filter((n) => n.trim()) : [];
        options.push({ cube: half.cube, cageId: cage.id, level: half.level, side, occupants });
      }
    }
  }
  return options;
}

/** Joins a neighboring half into the group. Animals already listed there join the group too. */
export function joinCube(day: Day, groupId: string, cube: CubeId): Day | null {
  if (!joinOptions(day, groupId).some((o) => o.cube === cube)) return null;
  const owner = groupOfCube(day, cube);
  let groups = day.animal_config.groups;
  let moved: string[] = [];
  if (owner && owner.id !== groupId) {
    if (owner.cubes.length === 1) {
      moved = owner.monkeys.filter((n) => n.trim());
      groups = groups.filter((g) => g.id !== owner.id);
    } else {
      groups = removeCubes(groups, [cube]); // that group keeps its animals in its other cubes
    }
  }
  groups = groups.map((g) => {
    if (g.id !== groupId) return g;
    const names = [...g.monkeys.filter((n) => n.trim()), ...moved];
    return { ...g, cubes: [...g.cubes, cube], monkeys: names.length ? names : g.monkeys, type: groupType(names.length ? names : g.monkeys) };
  });
  return withGroups(day, groups);
}

function removeCubes(groups: MonkeyGroup[], cubes: CubeId[]): MonkeyGroup[] {
  return groups.map((g) => ({ ...g, cubes: g.cubes.filter((c) => !cubes.includes(c)) })).filter((g) => g.cubes.length > 0);
}

// ----- layout -----

function cageRect(x: number, y: number): RectIn {
  return { x, y, w: CUBE_SIZE_IN, h: CUBE_SIZE_IN };
}

function overlaps(a: RectIn, b: RectIn): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function spotIsFree(day: Day, rect: RectIn, ignore: { cage?: string; door?: string }): boolean {
  if (!rectInsideOutline(day.room.outline, rect)) return false;
  if (day.room.cages.some((c) => c.id !== ignore.cage && overlaps(rect, cageRect(c.x_in, c.y_in)))) return false;
  if (day.room.doors.some((d) => d.id !== ignore.door && overlaps(rect, cageRect(d.x_in, d.y_in)))) return false;
  return true;
}

export function snap(value: number, grid: number): number {
  return Math.round(value / grid) * grid;
}

export function moveCage(day: Day, id: string, x: number, y: number): Day | null {
  const nx = snap(x, day.room.grid_in);
  const ny = snap(y, day.room.grid_in);
  if (!spotIsFree(day, cageRect(nx, ny), { cage: id })) return null;
  return withRoom(day, { cages: day.room.cages.map((c) => (c.id === id ? { ...c, x_in: nx, y_in: ny } : c)) });
}

export function addCage(day: Day, x: number, y: number): { day: Day; id: string } | null {
  const nx = snap(x, day.room.grid_in);
  const ny = snap(y, day.room.grid_in);
  if (!spotIsFree(day, cageRect(nx, ny), {})) return null;
  const used = new Set(day.room.cages.map((c) => c.id));
  let n = day.room.cages.length + 1;
  while (used.has(`cage_${n}`)) n++;
  const id = `cage_${n}`;
  return { id, day: withRoom(day, { cages: [...day.room.cages, { id, x_in: nx, y_in: ny, orientation_deg: 0 }] }) };
}

export function rotateCage(day: Day, id: string): Day {
  const order: CageOrientation[] = [0, 90, 270];
  return withRoom(day, {
    cages: day.room.cages.map((c) => (c.id === id ? { ...c, orientation_deg: order[(order.indexOf(c.orientation_deg ?? 0) + 1) % order.length] } : c))
  });
}

export function deleteCage(day: Day, id: string): Day {
  const cubes = [makeCubeId(id, "top"), makeCubeId(id, "bottom")];
  const next = withRoom(day, { cages: day.room.cages.filter((c) => c.id !== id) });
  return {
    ...withMics(next, { assignments: next.mic_config.assignments.filter((a) => !(isCubeMicAssignment(a) && parseCubeId(a.cube).cage_id === id)) }),
    animal_config: { ...next.animal_config, groups: removeCubes(next.animal_config.groups, cubes) }
  };
}

export function moveDoor(day: Day, id: string, x: number, y: number): Day | null {
  const nx = snap(x, day.room.grid_in);
  const ny = snap(y, day.room.grid_in);
  // Doors sit on walls, so they may stick out of the room; they just cannot cover a cage or another door.
  const rect = cageRect(nx, ny);
  if (day.room.cages.some((c) => overlaps(rect, cageRect(c.x_in, c.y_in)))) return null;
  if (day.room.doors.some((d) => d.id !== id && overlaps(rect, cageRect(d.x_in, d.y_in)))) return null;
  return withRoom(day, { doors: day.room.doors.map((d) => (d.id === id ? { ...d, x_in: nx, y_in: ny } : d)) });
}

export function addDoor(day: Day, x: number, y: number): { day: Day; id: string } | null {
  const used = new Set(day.room.doors.map((d) => d.id));
  let n = day.room.doors.length + 1;
  while (used.has(`door_${n}`)) n++;
  const id = `door_${n}`;
  const seeded = withRoom(day, { doors: [...day.room.doors, { id, x_in: -1000, y_in: -1000, orientation_deg: 0 }] });
  const moved = moveDoor(seeded, id, x, y);
  return moved ? { day: moved, id } : null;
}

export function rotateDoor(day: Day, id: string): Day {
  const order: DoorOrientation[] = [0, 90, 180, 270];
  return withRoom(day, {
    doors: day.room.doors.map((d) => (d.id === id ? { ...d, orientation_deg: order[(order.indexOf(d.orientation_deg ?? 0) + 1) % order.length] } : d))
  });
}

export function setDoorLabel(day: Day, id: string, label: string): Day {
  return withRoom(day, { doors: day.room.doors.map((d) => (d.id === id ? { ...d, label } : d)) });
}

export function deleteDoor(day: Day, id: string): Day {
  const next = withRoom(day, { doors: day.room.doors.filter((d) => d.id !== id) });
  return withMics(next, { assignments: next.mic_config.assignments.filter((a) => isCubeMicAssignment(a) || a.door.door_id !== id) });
}

/** Moves a wall; refuses a position that would cut through a cage. */
export function dragWall(day: Day, wall: number, value: number, extent: { w: number; h: number }): Day | null {
  const pts = day.room.outline;
  const horizontal = pts[wall].y_in === pts[(wall + 1) % pts.length].y_in;
  const v = Math.max(0, Math.min(horizontal ? extent.h : extent.w, snap(value, day.room.grid_in)));
  const outline = moveWall(pts, wall, v);
  if (day.room.cages.some((c) => !rectInsideOutline(outline, cageRect(c.x_in, c.y_in)))) return null;
  return withRoom(day, { outline });
}

export function finishWallDrag(day: Day): Day {
  return withRoom(day, { outline: cleanOutline(day.room.outline) });
}

export function addCorner(day: Day, wall: number): { day: Day; wall: number } | null {
  const result = addNotch(day.room.outline, wall, day.room.grid_in);
  if (day.room.cages.some((c) => !rectInsideOutline(result.outline, cageRect(c.x_in, c.y_in)))) {
    // the default 15 in notch would hit a cage: start it flat and let the user drag it
    const flat = addNotch(day.room.outline, wall, day.room.grid_in);
    const a = day.room.outline[wall];
    const horizontal = a.y_in === day.room.outline[(wall + 1) % day.room.outline.length].y_in;
    const outline = moveWall(flat.outline, flat.wall, horizontal ? a.y_in : a.x_in);
    return { day: withRoom(day, { outline }), wall: flat.wall };
  }
  return { day: withRoom(day, { outline: result.outline }), wall: result.wall };
}

/** Changes the drawing area (bounding box); walls beyond it are pulled in. */
export function setExtent(day: Day, w: number, h: number): Day | null {
  const width = Math.max(30, Math.round(w));
  const depth = Math.max(30, Math.round(h));
  const outline = cleanOutline(
    day.room.outline.map((p) => ({ x_in: Math.min(p.x_in, width), y_in: Math.min(p.y_in, depth) }))
  );
  if (day.room.cages.some((c) => !rectInsideOutline(outline, cageRect(c.x_in, c.y_in)))) return null;
  return withRoom(day, { width_in: width, depth_in: depth, outline });
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

// ----- copy from another day -----

export type CopyParts = { layout: boolean; animals: boolean; mics: boolean };

/**
 * Copies the chosen parts of another day onto this one. Animals and mics that point at a cage or door
 * this day's layout doesn't have are left out; `dropped` counts them so the UI can say so.
 */
export function copyFromDay(day: Day, source: Day, parts: CopyParts): { day: Day; dropped: number } {
  const src = structuredClone(source);
  const room = parts.layout ? { ...src.room, name: day.room.name } : day.room;
  const cages = new Set(room.cages.map((c) => c.id));
  const doors = new Set(room.doors.map((d) => d.id));
  const cubeExists = (cube: CubeId) => {
    try {
      return cages.has(parseCubeId(cube).cage_id);
    } catch {
      return false;
    }
  };
  let dropped = 0;

  const groupsIn = parts.animals ? src.animal_config.groups : day.animal_config.groups;
  const groups: MonkeyGroup[] = [];
  for (const g of groupsIn) {
    const cubes = g.cubes.filter(cubeExists);
    if (cubes.length < g.cubes.length && parts.animals) dropped += g.cubes.length - cubes.length;
    if (cubes.length > 0) groups.push({ ...g, cubes });
  }
  const mergedIn = parts.animals ? src.animal_config.merged_cages ?? [] : day.animal_config.merged_cages ?? [];
  const merged_cages = mergedIn.map((r) => ({ ...r, cubes: r.cubes.filter(cubeExists) })).filter((r) => r.cubes.length > 0);

  const assignmentsIn = parts.mics ? src.mic_config.assignments : day.mic_config.assignments;
  const assignments = assignmentsIn.filter((a) => {
    const ok = isCubeMicAssignment(a) ? cubeExists(a.cube) : doors.has(a.door.door_id);
    if (!ok && parts.mics) dropped += 1;
    return ok;
  });
  const wired_mics = parts.mics ? src.mic_config.wired_mics : day.mic_config.wired_mics;

  return {
    dropped,
    day: {
      ...day,
      room,
      animal_config: { ...day.animal_config, groups, merged_cages },
      mic_config: { ...day.mic_config, assignments, wired_mics }
    }
  };
}
