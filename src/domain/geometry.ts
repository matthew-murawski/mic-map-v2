import type { CubeId, CubeLevel, Door, DoorMicTarget, Room, Cage } from "./model.js";

export const CUBE_SIZE_IN = 30;
export const DOOR_SIZE_IN = CUBE_SIZE_IN;
export const CAGE_HEIGHT_IN = 60;
export const PX_PER_IN = 4;

export interface Point2D {
  x_in: number;
  y_in: number;
}

export interface Point3D extends Point2D {
  z_in: number;
}

export interface Rect {
  x_in: number;
  y_in: number;
  width_in: number;
  height_in: number;
}

export interface Cube {
  id: CubeId;
  cage_id: string;
  level: CubeLevel;
  center: Point3D;
}

export interface DoorSideCenter extends Point2D {
  door_id: string;
  side: DoorMicTarget["side"];
}

export interface ParsedCubeId {
  cage_id: string;
  level: CubeLevel;
}

export function snapToGrid(value: number, gridIn: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  if (!Number.isFinite(gridIn) || gridIn <= 0) {
    return value;
  }

  return Math.round(value / gridIn) * gridIn;
}

export function snapPointToGrid(point: Point2D, gridIn: number): Point2D {
  return {
    x_in: snapToGrid(point.x_in, gridIn),
    y_in: snapToGrid(point.y_in, gridIn),
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function clampCageOrigin(room: Room, origin: Point2D): Point2D {
  return {
    x_in: clamp(origin.x_in, 0, Math.max(0, room.width_in - CUBE_SIZE_IN)),
    y_in: clamp(origin.y_in, 0, Math.max(0, room.depth_in - CUBE_SIZE_IN)),
  };
}

export function clampDoorOrigin(room: Room, origin: Point2D): Point2D {
  return {
    x_in: clamp(origin.x_in, 0, Math.max(0, room.width_in - DOOR_SIZE_IN)),
    y_in: clamp(origin.y_in, 0, Math.max(0, room.depth_in - DOOR_SIZE_IN)),
  };
}

export function snapAndClampCageOrigin(room: Room, origin: Point2D): Point2D {
  return clampCageOrigin(room, snapPointToGrid(origin, room.grid_in));
}

export function snapAndClampDoorOrigin(room: Room, origin: Point2D): Point2D {
  return clampDoorOrigin(room, snapPointToGrid(origin, room.grid_in));
}

export function getCageFootprint(Cage: Cage): Rect {
  return {
    x_in: Cage.x_in,
    y_in: Cage.y_in,
    width_in: CUBE_SIZE_IN,
    height_in: CUBE_SIZE_IN,
  };
}

export function getDoorFootprint(door: Door): Rect {
  return {
    x_in: door.x_in,
    y_in: door.y_in,
    width_in: DOOR_SIZE_IN,
    height_in: DOOR_SIZE_IN,
  };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x_in < b.x_in + b.width_in &&
    a.x_in + a.width_in > b.x_in &&
    a.y_in < b.y_in + b.height_in &&
    a.y_in + a.height_in > b.y_in
  );
}

export function cagesOverlap(a: Cage, b: Cage): boolean {
  return rectsOverlap(getCageFootprint(a), getCageFootprint(b));
}

export function doorsOverlap(a: Door, b: Door): boolean {
  return rectsOverlap(getDoorFootprint(a), getDoorFootprint(b));
}

export function doorOverlapsCage(door: Door, cage: Cage): boolean {
  return rectsOverlap(getDoorFootprint(door), getCageFootprint(cage));
}

export function cageOverlapsAny(cage: Cage, cages: readonly Cage[]): boolean {
  return cages.some((otherCage) => otherCage.id !== cage.id && cagesOverlap(cage, otherCage));
}

export function doorOverlapsAny(
  door: Door,
  doors: readonly Door[],
  cages: readonly Cage[] = [],
): boolean {
  return (
    doors.some((otherDoor) => otherDoor.id !== door.id && doorsOverlap(door, otherDoor)) ||
    cages.some((cage) => doorOverlapsCage(door, cage))
  );
}

export function hasAnyCageOverlap(cages: readonly Cage[]): boolean {
  return cages.some((cage, index) =>
    cages.slice(index + 1).some((otherCage) => cagesOverlap(cage, otherCage)),
  );
}

export function cageIsInsideRoom(room: Room, Cage: Cage): boolean {
  return (
    Cage.x_in >= 0 &&
    Cage.y_in >= 0 &&
    Cage.x_in + CUBE_SIZE_IN <= room.width_in &&
    Cage.y_in + CUBE_SIZE_IN <= room.depth_in
  );
}

export function doorIsInsideRoom(room: Room, door: Door): boolean {
  return (
    door.x_in >= 0 &&
    door.y_in >= 0 &&
    door.x_in + DOOR_SIZE_IN <= room.width_in &&
    door.y_in + DOOR_SIZE_IN <= room.depth_in
  );
}

export function makeCubeId(CageId: string, level: CubeLevel): CubeId {
  return `${CageId}_${level}`;
}

export function parseCubeId(cubeId: CubeId): ParsedCubeId {
  if (cubeId.endsWith("_bottom")) {
    return {
      cage_id: cubeId.slice(0, -"_bottom".length),
      level: "bottom",
    };
  }

  return {
    cage_id: cubeId.slice(0, -"_top".length),
    level: "top",
  };
}

export function getCageCubeIds(CageId: string): [CubeId, CubeId] {
  return [makeCubeId(CageId, "bottom"), makeCubeId(CageId, "top")];
}

export function getCubeCenter(Cage: Cage, level: CubeLevel): Point3D {
  return {
    x_in: Cage.x_in + CUBE_SIZE_IN / 2,
    y_in: Cage.y_in + CUBE_SIZE_IN / 2,
    z_in: level === "bottom" ? CUBE_SIZE_IN / 2 : CUBE_SIZE_IN + CUBE_SIZE_IN / 2,
  };
}

export function getCubeCenterById(room: Room, cubeId: CubeId): Point3D | undefined {
  const parsed = parseCubeId(cubeId);
  const Cage = room.cages.find((candidate) => candidate.id === parsed.cage_id);

  if (!Cage) {
    return undefined;
  }

  return getCubeCenter(Cage, parsed.level);
}

export function getDoorCenterByTarget(room: Room, target: DoorMicTarget): Point2D | undefined {
  const door = room.doors.find((candidate) => candidate.id === target.door_id);
  if (!door) {
    return undefined;
  }

  const sideOffset = DOOR_SIZE_IN / 4;
  const orientation = door.orientation_deg ?? 0;
  const centerX = door.x_in + DOOR_SIZE_IN / 2;
  const centerY = door.y_in + DOOR_SIZE_IN / 2;

  if (orientation === 0) {
    const lineX = door.x_in + DOOR_SIZE_IN;
    return { x_in: target.side === "inside" ? lineX - sideOffset : lineX + sideOffset, y_in: centerY };
  }

  if (orientation === 180) {
    const lineX = door.x_in;
    return { x_in: target.side === "inside" ? lineX + sideOffset : lineX - sideOffset, y_in: centerY };
  }

  if (orientation === 90) {
    const lineY = door.y_in + DOOR_SIZE_IN;
    return { x_in: centerX, y_in: target.side === "inside" ? lineY - sideOffset : lineY + sideOffset };
  }

  const lineY = door.y_in;
  return { x_in: centerX, y_in: target.side === "inside" ? lineY + sideOffset : lineY - sideOffset };
}

export function getRoomDoorTargets(room: Room): DoorMicTarget[] {
  return room.doors.flatMap((door) => [
    { door_id: door.id, side: "inside" as const },
    { door_id: door.id, side: "outside" as const },
  ]);
}

export function getRoomCubes(room: Room): Cube[] {
  return room.cages.flatMap((Cage) =>
    CUBE_LEVEL_ORDER.map((level) => ({
      id: makeCubeId(Cage.id, level),
      cage_id: Cage.id,
      level,
      center: getCubeCenter(Cage, level),
    })),
  );
}

export function distanceBetweenPoints(a: Point3D, b: Point3D): number {
  return Math.hypot(a.x_in - b.x_in, a.y_in - b.y_in, a.z_in - b.z_in);
}

export function distanceBetweenCubes(room: Room, a: CubeId, b: CubeId): number | undefined {
  const centerA = getCubeCenterById(room, a);
  const centerB = getCubeCenterById(room, b);

  if (!centerA || !centerB) {
    return undefined;
  }

  return distanceBetweenPoints(centerA, centerB);
}

export function inchesToPixels(inches: number, pxPerIn = PX_PER_IN): number {
  return inches * pxPerIn;
}

export function pointInchesToPixels(point: Point2D, pxPerIn = PX_PER_IN): { x: number; y: number } {
  return {
    x: inchesToPixels(point.x_in, pxPerIn),
    y: inchesToPixels(point.y_in, pxPerIn),
  };
}

export function rectInchesToPixels(
  rect: Rect,
  pxPerIn = PX_PER_IN,
): { x: number; y: number; width: number; height: number } {
  return {
    x: inchesToPixels(rect.x_in, pxPerIn),
    y: inchesToPixels(rect.y_in, pxPerIn),
    width: inchesToPixels(rect.width_in, pxPerIn),
    height: inchesToPixels(rect.height_in, pxPerIn),
  };
}

const CUBE_LEVEL_ORDER: readonly CubeLevel[] = ["bottom", "top"];
