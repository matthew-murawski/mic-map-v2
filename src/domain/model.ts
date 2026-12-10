export const GROUP_TYPES = ["single", "pair", "family"] as const;
export type GroupType = (typeof GROUP_TYPES)[number];

export const CUBE_LEVELS = ["bottom", "top"] as const;
export type CubeLevel = (typeof CUBE_LEVELS)[number];
export const CAGE_ORIENTATIONS = [0, 90, 270] as const;
export type CageOrientation = (typeof CAGE_ORIENTATIONS)[number];
export const DOOR_ORIENTATIONS = [0, 90, 180, 270] as const;
export type DoorOrientation = (typeof DOOR_ORIENTATIONS)[number];
export const DOOR_SIDES = ["inside", "outside"] as const;
export type DoorSide = (typeof DOOR_SIDES)[number];
export const WIRED_MIC_LABELS = ["PB-1", "PB-2", "PB-3", "PB-4", "REF-1", "REF-2", "REF-3", "REF-4", "EP-1", "EP-2"] as const;
export type WiredMicLabel = (typeof WIRED_MIC_LABELS)[number];
export const WIRED_MIC_ORIENTATIONS = [0, 90, 180, 270] as const;
export type WiredMicOrientation = (typeof WIRED_MIC_ORIENTATIONS)[number];
export const WIRED_MIC_ELEVATIONS = ["bottom", "middle", "top"] as const;
export type WiredMicElevation = (typeof WIRED_MIC_ELEVATIONS)[number];

export type CubeId = `${string}_${CubeLevel}`;
export type MicLabel = `LK-${number}${"A" | "B"}`;

export interface Cage {
  id: string;
  x_in: number;
  y_in: number;
  orientation_deg?: CageOrientation;
}

export interface Door {
  id: string;
  x_in: number;
  y_in: number;
  orientation_deg?: DoorOrientation;
  /** Short orientation label shown next to the door, e.g. "Front Entrance". */
  label?: string;
}

export interface OutlinePoint {
  x_in: number;
  y_in: number;
}

export interface Room {
  name: string;
  width_in: number;
  depth_in: number;
  grid_in: number;
  /**
   * Corners of the room's walls, in order. Every wall is horizontal or vertical.
   * width_in/depth_in stay as the outline's bounding box so older readers still work.
   * Rooms saved before v2 have no outline: they load as their width x depth rectangle.
   */
  outline: OutlinePoint[];
  cages: Cage[];
  doors: Door[];
}

export interface MonkeyGroup {
  id: string;
  type: GroupType;
  monkeys: string[];
  cubes: CubeId[];
}

export interface MergedCageRegion {
  id: string;
  cubes: CubeId[];
}

export interface MonkeyConfig {
  name: string;
  room: string;
  groups: MonkeyGroup[];
  merged_cages?: MergedCageRegion[];
}

export interface DoorMicTarget {
  door_id: string;
  side: DoorSide;
}

export interface CubeMicTarget {
  cube: CubeId;
}

export interface CubeMicAssignment {
  mic: MicLabel;
  cube: CubeId;
  door?: never;
}

export interface DoorMicAssignment {
  mic: MicLabel;
  door: DoorMicTarget;
  cube?: never;
}

export type MicAssignment = CubeMicAssignment | DoorMicAssignment;
export type MicTarget = CubeMicTarget | DoorMicTarget;

export interface WiredMicPlacement {
  mic: WiredMicLabel;
  x_in: number;
  y_in: number;
  orientation_deg?: WiredMicOrientation;
  elevation?: WiredMicElevation;
}

export interface MicConfig {
  name: string;
  room: string;
  animal_config: string;
  assignments: MicAssignment[];
  wired_mics: WiredMicPlacement[];
}

export type ParseResult<T> =
  | { ok: true; value: T; warnings: string[] }
  | { ok: false; errors: string[]; warnings: string[] };

export const ALL_MIC_LABELS: readonly MicLabel[] = Array.from(
  { length: 15 },
  (_, index) => index + 1,
).flatMap((number) => [`LK-${number}A`, `LK-${number}B`] as MicLabel[]);
export const MAX_MICS_PER_CUBE = 2;
export const MAX_MICS_PER_DOOR_SIDE = 2;

const MIC_LABEL_SET = new Set<string>(ALL_MIC_LABELS);
const WIRED_MIC_LABEL_SET = new Set<string>(WIRED_MIC_LABELS);
const LEGACY_WIRED_MIC_LABEL_ALIASES = new Map<string, WiredMicLabel>([["Ref", "REF-1"]]);
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CUBE_SIZE_IN = 30;

export function isGroupType(value: unknown): value is GroupType {
  return typeof value === "string" && GROUP_TYPES.includes(value as GroupType);
}

export function isCubeLevel(value: unknown): value is CubeLevel {
  return typeof value === "string" && CUBE_LEVELS.includes(value as CubeLevel);
}

export function isCageOrientation(value: unknown): value is CageOrientation {
  return typeof value === "number" && CAGE_ORIENTATIONS.includes(value as CageOrientation);
}

export function isDoorOrientation(value: unknown): value is DoorOrientation {
  return typeof value === "number" && DOOR_ORIENTATIONS.includes(value as DoorOrientation);
}

export function isDoorSide(value: unknown): value is DoorSide {
  return typeof value === "string" && DOOR_SIDES.includes(value as DoorSide);
}

export function isCubeId(value: unknown): value is CubeId {
  return (
    typeof value === "string" &&
    (value.endsWith("_bottom") || value.endsWith("_top")) &&
    value.length > "_bottom".length
  );
}

export function isMicLabel(value: unknown): value is MicLabel {
  return typeof value === "string" && MIC_LABEL_SET.has(value);
}

export function isWiredMicLabel(value: unknown): value is WiredMicLabel {
  return typeof value === "string" && WIRED_MIC_LABEL_SET.has(value);
}

export function isReferenceMicLabel(value: unknown): value is WiredMicLabel {
  return isWiredMicLabel(value) && value.startsWith("REF-");
}

export function isParabolicMicLabel(value: unknown): value is WiredMicLabel {
  return isWiredMicLabel(value) && value.startsWith("PB-");
}

export function isWiredMicOrientation(value: unknown): value is WiredMicOrientation {
  return typeof value === "number" && WIRED_MIC_ORIENTATIONS.includes(value as WiredMicOrientation);
}

export function isWiredMicElevation(value: unknown): value is WiredMicElevation {
  return typeof value === "string" && WIRED_MIC_ELEVATIONS.includes(value as WiredMicElevation);
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE_PATTERN.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function parseRoom(value: unknown): ParseResult<Room> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return failure(["Room config must be a JSON object."], warnings);
  }

  expectString(value, "name", "Room", errors);
  expectPositiveNumber(value, "width_in", "Room", errors);
  expectPositiveNumber(value, "depth_in", "Room", errors);
  expectPositiveNumber(value, "grid_in", "Room", errors);

  const outline = parseOutline(value.outline, value.width_in, value.depth_in, errors);
  const Cages = parseArray(value.cages, "room.cages", parseCage, errors);
  const doors =
    value.doors === undefined ? [] : parseArray(value.doors, "room.doors", parseDoor, errors);

  if (Cages) {
    addDuplicateErrors(
      Cages.map((Cage) => Cage.id),
      "room.cages[].id",
      errors,
    );

    if (typeof value.width_in === "number" && typeof value.depth_in === "number") {
      for (const Cage of Cages) {
        if (!CageIsInsideRoom(value.width_in, value.depth_in, Cage)) {
          errors.push(`Cage ${Cage.id} must stay fully inside the room bounds.`);
        }
      }

      for (let index = 0; index < Cages.length; index += 1) {
        for (let otherIndex = index + 1; otherIndex < Cages.length; otherIndex += 1) {
          if (CagesOverlap(Cages[index], Cages[otherIndex])) {
            errors.push(`Cages ${Cages[index].id} and ${Cages[otherIndex].id} overlap.`);
          }
        }
      }
    }
  }

  if (doors) {
    addDuplicateErrors(
      doors.map((door) => door.id),
      "room.doors[].id",
      errors,
    );

    if (typeof value.width_in === "number" && typeof value.depth_in === "number") {
      for (const door of doors) {
        if (!DoorIsInsideRoom(value.width_in, value.depth_in, door)) {
          errors.push(`Door ${door.id} must stay fully inside the room bounds.`);
        }
      }

      for (let index = 0; index < doors.length; index += 1) {
        for (let otherIndex = index + 1; otherIndex < doors.length; otherIndex += 1) {
          if (DoorsOverlap(doors[index], doors[otherIndex])) {
            errors.push(`Doors ${doors[index].id} and ${doors[otherIndex].id} overlap.`);
          }
        }
      }

      for (const door of doors) {
        for (const Cage of Cages ?? []) {
          if (DoorOverlapsCage(door, Cage)) {
            errors.push(`Door ${door.id} overlaps cage ${Cage.id}.`);
          }
        }
      }
    }
  }

  if (errors.length > 0) {
    return failure(errors, warnings);
  }

  return success(
    {
      name: value.name as string,
      width_in: value.width_in as number,
      depth_in: value.depth_in as number,
      grid_in: value.grid_in as number,
      outline: outline ?? rectangleOutline(value.width_in as number, value.depth_in as number),
      cages: Cages ?? [],
      doors: doors ?? [],
    },
    warnings,
  );
}

export function parseMonkeyConfig(value: unknown): ParseResult<MonkeyConfig> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return failure(["Animal config must be a JSON object."], warnings);
  }

  expectString(value, "name", "Animal config", errors);
  expectString(value, "room", "Animal config", errors);

  const groups = parseArray(value.groups, "Animal config.groups", parseMonkeyGroup, errors);
  const mergedCages =
    value.merged_cages === undefined
      ? []
      : parseArray(value.merged_cages, "Animal config.merged_cages", parseMergedCageRegion, errors);

  if (groups) {
    addDuplicateErrors(
      groups.map((group) => group.id),
      "Animal config.groups[].id",
      errors,
    );

    const cubeOwners = new Map<CubeId, string>();
    for (const group of groups) {
      if (group.type === "single" && group.monkeys.length !== 1) {
        warnings.push(
          `Group ${group.id} is type single but has ${group.monkeys.length} monkey names.`,
        );
      }

      if (group.type === "pair" && group.monkeys.length !== 2) {
        warnings.push(
          `Group ${group.id} is type pair but has ${group.monkeys.length} monkey names.`,
        );
      }

      for (const cube of group.cubes) {
        const existingOwner = cubeOwners.get(cube);
        if (existingOwner) {
          errors.push(`Cube ${cube} appears in both ${existingOwner} and ${group.id}.`);
        } else {
          cubeOwners.set(cube, group.id);
        }
      }
    }
  }

  if (errors.length > 0) {
    return failure(errors, warnings);
  }

  return success(
    {
      name: value.name as string,
      room: value.room as string,
      groups: groups ?? [],
      merged_cages: mergedCages ?? [],
    },
    warnings,
  );
}

export function parseMicConfig(value: unknown): ParseResult<MicConfig> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return failure(["Mic config must be a JSON object."], warnings);
  }

  let name: string | undefined;
  if (typeof value.name === "string") {
    name = value.name;
  } else if (isIsoDate(value.date)) {
    name = value.date;
    warnings.push(`Legacy mic config date ${value.date} was converted to its config name.`);
  } else {
    errors.push("Mic config.name must be a string.");
  }

  expectString(value, "room", "Mic config", errors);
  let animalConfig: string | undefined;
  if (typeof value.animal_config === "string") {
    animalConfig = value.animal_config;
  } else if (typeof value.monkey_config === "string") {
    animalConfig = value.monkey_config;
    warnings.push(`Legacy mic config monkey_config ${value.monkey_config} was converted to animal_config.`);
  } else {
    errors.push("Mic config.animal_config must be a string.");
  }

  const assignments = parseArray(
    value.assignments,
    "Mic config.assignments",
    parseMicAssignment,
    errors,
  );
  const wiredMics =
    value.wired_mics === undefined
      ? []
      : parseArray(value.wired_mics, "Mic config.wired_mics", parseWiredMicPlacement, errors);

  if (assignments) {
    addDuplicateErrors(
      assignments.map((assignment) => assignment.mic),
      "Mic config.assignments[].mic",
      errors,
    );
    for (const cube of findMicCubesOverCapacity(assignments)) {
      errors.push(
        `Mic config.assignments[].cube ${cube} may have at most ${MAX_MICS_PER_CUBE} mics.`,
      );
    }
    for (const doorTarget of findMicDoorTargetsOverCapacity(assignments)) {
      errors.push(
        `Mic config.assignments[].door ${doorTarget} may have at most ${MAX_MICS_PER_DOOR_SIDE} mics.`,
      );
    }
  }

  if (wiredMics) {
    addDuplicateErrors(
      wiredMics.map((placement) => placement.mic),
      "Mic config.wired_mics[].mic",
      errors,
    );
  }

  if (errors.length > 0) {
    return failure(errors, warnings);
  }

  return success(
    {
      name: name as string,
      room: value.room as string,
      animal_config: animalConfig as string,
      assignments: assignments ?? [],
      wired_mics: wiredMics ?? [],
    },
    warnings,
  );
}

export function findDuplicateMonkeyCubes(groups: MonkeyGroup[]): CubeId[] {
  return findDuplicates(groups.flatMap((group) => group.cubes));
}

export function hasUniqueMonkeyCubes(groups: MonkeyGroup[]): boolean {
  return findDuplicateMonkeyCubes(groups).length === 0;
}

export function findDuplicateMicLabels(assignments: MicAssignment[]): MicLabel[] {
  return findDuplicates(assignments.map((assignment) => assignment.mic));
}

export function findDuplicateMicCubes(assignments: MicAssignment[]): CubeId[] {
  return findDuplicates(assignments.filter(isCubeMicAssignment).map((assignment) => assignment.cube));
}

export function findMicCubesOverCapacity(
  assignments: MicAssignment[],
  capacity = MAX_MICS_PER_CUBE,
): CubeId[] {
  const counts = new Map<CubeId, number>();

  for (const assignment of assignments) {
    if (!isCubeMicAssignment(assignment)) continue;
    counts.set(assignment.cube, (counts.get(assignment.cube) ?? 0) + 1);
  }

  return [...counts.entries()]
    .filter(([, count]) => count > capacity)
    .map(([cube]) => cube);
}

export function findMicDoorTargetsOverCapacity(
  assignments: MicAssignment[],
  capacity = MAX_MICS_PER_DOOR_SIDE,
): string[] {
  const counts = new Map<string, number>();

  for (const assignment of assignments) {
    if (!isDoorMicAssignment(assignment)) continue;
    const key = getDoorMicTargetKey(assignment.door);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return [...counts.entries()]
    .filter(([, count]) => count > capacity)
    .map(([target]) => target);
}

export function hasUniqueMicAssignments(assignments: MicAssignment[]): boolean {
  return (
    findDuplicateMicLabels(assignments).length === 0 &&
    findMicCubesOverCapacity(assignments).length === 0 &&
    findMicDoorTargetsOverCapacity(assignments).length === 0
  );
}

export function isCubeMicAssignment(assignment: MicAssignment): assignment is CubeMicAssignment {
  return "cube" in assignment;
}

export function isDoorMicAssignment(assignment: MicAssignment): assignment is DoorMicAssignment {
  return "door" in assignment;
}

export function isDoorMicTarget(target: MicTarget): target is DoorMicTarget {
  return "door_id" in target;
}

export function getMicAssignmentTarget(assignment: MicAssignment): MicTarget {
  return isCubeMicAssignment(assignment) ? { cube: assignment.cube } : assignment.door;
}

export function getMicTargetKey(target: MicTarget): string {
  return isDoorMicTarget(target) ? getDoorMicTargetKey(target) : target.cube;
}

export function getMicTargetLabel(target: MicTarget): string {
  return isDoorMicTarget(target) ? `${target.door_id} ${target.side}` : target.cube;
}

export function getDoorMicTargetKey(target: DoorMicTarget): string {
  return `${target.door_id}:${target.side}`;
}

export function micTargetToAssignment(mic: MicLabel, target: MicTarget): MicAssignment {
  return isDoorMicTarget(target) ? { mic, door: target } : { mic, cube: target.cube };
}

function parseCage(value: unknown, path: string): ParseResult<Cage> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return failure([`${path} must be a JSON object.`], warnings);
  }

  expectString(value, "id", path, errors);
  expectFiniteNumber(value, "x_in", path, errors);
  expectFiniteNumber(value, "y_in", path, errors);
  let orientation: CageOrientation = 0;
  if (value.orientation_deg !== undefined) {
    if (isCageOrientation(value.orientation_deg)) {
      orientation = value.orientation_deg;
    } else {
      errors.push(`${path}.orientation_deg must be one of: ${CAGE_ORIENTATIONS.join(", ")}.`);
    }
  }

  if (errors.length > 0) {
    return failure(errors, warnings);
  }

  return success(
    {
      id: value.id as string,
      x_in: value.x_in as number,
      y_in: value.y_in as number,
      orientation_deg: orientation,
    },
    warnings,
  );
}

function parseDoor(value: unknown, path: string): ParseResult<Door> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return failure([`${path} must be a JSON object.`], warnings);
  }

  expectString(value, "id", path, errors);
  expectFiniteNumber(value, "x_in", path, errors);
  expectFiniteNumber(value, "y_in", path, errors);
  if (value.label !== undefined && typeof value.label !== "string") {
    errors.push(`${path}.label must be a string.`);
  }
  let orientation: DoorOrientation = 0;
  if (value.orientation_deg !== undefined) {
    if (isDoorOrientation(value.orientation_deg)) {
      orientation = value.orientation_deg;
    } else {
      errors.push(`${path}.orientation_deg must be one of: ${DOOR_ORIENTATIONS.join(", ")}.`);
    }
  }

  if (errors.length > 0) {
    return failure(errors, warnings);
  }

  return success(
    {
      id: value.id as string,
      x_in: value.x_in as number,
      y_in: value.y_in as number,
      orientation_deg: orientation,
      ...(typeof value.label === "string" && value.label.trim() !== "" ? { label: value.label } : {}),
    },
    warnings,
  );
}

export function rectangleOutline(widthIn: number, depthIn: number): OutlinePoint[] {
  return [
    { x_in: 0, y_in: 0 },
    { x_in: widthIn, y_in: 0 },
    { x_in: widthIn, y_in: depthIn },
    { x_in: 0, y_in: depthIn },
  ];
}

function parseOutline(
  value: unknown,
  widthIn: unknown,
  depthIn: unknown,
  errors: string[],
): OutlinePoint[] | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!Array.isArray(value) || value.length < 4) {
    errors.push("room.outline must be an array of at least 4 corner points.");
    return undefined;
  }

  const points: OutlinePoint[] = [];
  value.forEach((point, index) => {
    if (
      !isRecord(point) ||
      typeof point.x_in !== "number" ||
      typeof point.y_in !== "number" ||
      !Number.isFinite(point.x_in) ||
      !Number.isFinite(point.y_in)
    ) {
      errors.push(`room.outline[${index}] must have numeric x_in and y_in.`);
      return;
    }
    points.push({ x_in: point.x_in, y_in: point.y_in });
  });

  if (points.length !== value.length) {
    return undefined;
  }

  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    if (a.x_in !== b.x_in && a.y_in !== b.y_in) {
      errors.push(`room.outline wall ${index + 1} must be horizontal or vertical.`);
    }
    if (
      typeof widthIn === "number" &&
      typeof depthIn === "number" &&
      (a.x_in < 0 || a.y_in < 0 || a.x_in > widthIn || a.y_in > depthIn)
    ) {
      errors.push(`room.outline[${index}] must stay inside width_in x depth_in.`);
    }
  }

  return points;
}

function parseMonkeyGroup(value: unknown, path: string): ParseResult<MonkeyGroup> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return failure([`${path} must be a JSON object.`], warnings);
  }

  expectString(value, "id", path, errors);

  if (!isGroupType(value.type)) {
    errors.push(`${path}.type must be one of: ${GROUP_TYPES.join(", ")}.`);
  }

  const monkeys = parseStringArray(value.monkeys, `${path}.monkeys`, errors);
  const cubes = parseCubeIdArray(value.cubes, `${path}.cubes`, errors);

  if (cubes) {
    addDuplicateErrors(cubes, `${path}.cubes`, errors);
  }

  if (errors.length > 0) {
    return failure(errors, warnings);
  }

  return success(
    {
      id: value.id as string,
      type: value.type as GroupType,
      monkeys: monkeys ?? [],
      cubes: cubes ?? [],
    },
    warnings,
  );
}

function parseMergedCageRegion(value: unknown, path: string): ParseResult<MergedCageRegion> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return failure([`${path} must be a JSON object.`], warnings);
  }

  expectString(value, "id", path, errors);
  const cubes = parseCubeIdArray(value.cubes, `${path}.cubes`, errors);

  if (cubes) {
    addDuplicateErrors(cubes, `${path}.cubes`, errors);
  }

  if (errors.length > 0) {
    return failure(errors, warnings);
  }

  return success(
    {
      id: value.id as string,
      cubes: cubes ?? [],
    },
    warnings,
  );
}

function parseMicAssignment(value: unknown, path: string): ParseResult<MicAssignment> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return failure([`${path} must be a JSON object.`], warnings);
  }

  if (!isMicLabel(value.mic)) {
    errors.push(`${path}.mic must be one of the supported LK-1A through LK-15B labels.`);
  }

  const hasCube = value.cube !== undefined;
  const hasDoor = value.door !== undefined;

  if (hasCube === hasDoor) {
    errors.push(`${path} must reference exactly one target: cube or door.`);
  }

  if (hasCube && !isCubeId(value.cube)) {
    errors.push(`${path}.cube must be a cube id ending in _bottom or _top.`);
  }

  let door: DoorMicTarget | undefined;
  if (hasDoor) {
    if (!isRecord(value.door)) {
      errors.push(`${path}.door must be a JSON object.`);
    } else {
      if (typeof value.door.door_id !== "string") {
        errors.push(`${path}.door.door_id must be a string.`);
      }
      if (!isDoorSide(value.door.side)) {
        errors.push(`${path}.door.side must be one of: ${DOOR_SIDES.join(", ")}.`);
      }
      if (typeof value.door.door_id === "string" && isDoorSide(value.door.side)) {
        door = { door_id: value.door.door_id, side: value.door.side };
      }
    }
  }

  if (errors.length > 0) {
    return failure(errors, warnings);
  }

  if (door) {
    return success({ mic: value.mic as MicLabel, door }, warnings);
  }

  return success(
    {
      mic: value.mic as MicLabel,
      cube: value.cube as CubeId,
    },
    warnings,
  );
}

function parseWiredMicPlacement(value: unknown, path: string): ParseResult<WiredMicPlacement> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return failure([`${path} must be a JSON object.`], warnings);
  }

  const mic = normalizeWiredMicLabel(value.mic);
  if (!mic) {
    errors.push(`${path}.mic must be one of: ${WIRED_MIC_LABELS.join(", ")}.`);
  } else if (mic !== value.mic) {
    warnings.push(`${path}.mic ${value.mic} was converted to ${mic}.`);
  }
  expectFiniteNumber(value, "x_in", path, errors);
  expectFiniteNumber(value, "y_in", path, errors);

  let orientation: WiredMicOrientation = 0;
  if (value.orientation_deg !== undefined) {
    if (isWiredMicOrientation(value.orientation_deg)) {
      orientation = value.orientation_deg;
    } else {
      errors.push(`${path}.orientation_deg must be one of: ${WIRED_MIC_ORIENTATIONS.join(", ")}.`);
    }
  }

  let elevation: WiredMicElevation = "top";
  if (value.elevation !== undefined) {
    if (isWiredMicElevation(value.elevation)) {
      elevation = value.elevation;
    } else {
      errors.push(`${path}.elevation must be one of: ${WIRED_MIC_ELEVATIONS.join(", ")}.`);
    }
  }
  if (elevation === "middle" && mic && !isReferenceMicLabel(mic)) {
    errors.push(`${path}.elevation middle is only supported for reference mics.`);
  }

  if (errors.length > 0) {
    return failure(errors, warnings);
  }

  return success(
    {
      mic: mic as WiredMicLabel,
      x_in: value.x_in as number,
      y_in: value.y_in as number,
      orientation_deg: orientation,
      elevation,
    },
    warnings,
  );
}

function normalizeWiredMicLabel(value: unknown): WiredMicLabel | undefined {
  if (isWiredMicLabel(value)) {
    return value;
  }

  if (typeof value === "string") {
    return LEGACY_WIRED_MIC_LABEL_ALIASES.get(value);
  }

  return undefined;
}

function parseArray<T>(
  value: unknown,
  path: string,
  parser: (item: unknown, path: string) => ParseResult<T>,
  errors: string[],
): T[] | undefined {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array.`);
    return undefined;
  }

  const items: T[] = [];
  for (const [index, item] of value.entries()) {
    const result = parser(item, `${path}[${index}]`);
    if (result.ok) {
      items.push(result.value);
    } else {
      errors.push(...result.errors);
    }
  }

  return items;
}

function parseStringArray(value: unknown, path: string, errors: string[]): string[] | undefined {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array of strings.`);
    return undefined;
  }

  const strings: string[] = [];
  for (const [index, item] of value.entries()) {
    if (typeof item !== "string") {
      errors.push(`${path}[${index}] must be a string.`);
    } else {
      strings.push(item);
    }
  }

  return strings;
}

function parseCubeIdArray(value: unknown, path: string, errors: string[]): CubeId[] | undefined {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array of cube ids.`);
    return undefined;
  }

  const cubeIds: CubeId[] = [];
  for (const [index, item] of value.entries()) {
    if (!isCubeId(item)) {
      errors.push(`${path}[${index}] must be a cube id ending in _bottom or _top.`);
    } else {
      cubeIds.push(item);
    }
  }

  return cubeIds;
}

function expectString(
  record: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): void {
  if (typeof record[key] !== "string") {
    errors.push(`${path}.${key} must be a string.`);
  }
}

function expectFiniteNumber(
  record: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): void {
  if (typeof record[key] !== "number" || !Number.isFinite(record[key])) {
    errors.push(`${path}.${key} must be a finite number.`);
  }
}

function expectPositiveNumber(
  record: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
): void {
  if (typeof record[key] !== "number" || !Number.isFinite(record[key]) || record[key] <= 0) {
    errors.push(`${path}.${key} must be a positive finite number.`);
  }
}

function addDuplicateErrors(values: readonly string[], path: string, errors: string[]): void {
  for (const duplicate of findDuplicates(values)) {
    errors.push(`${path} contains duplicate value ${duplicate}.`);
  }
}

function findDuplicates<T extends string>(values: readonly T[]): T[] {
  const seen = new Set<T>();
  const duplicates = new Set<T>();

  for (const value of values) {
    if (seen.has(value)) {
      duplicates.add(value);
    } else {
      seen.add(value);
    }
  }

  return [...duplicates];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function CageIsInsideRoom(widthIn: number, depthIn: number, Cage: Cage): boolean {
  return (
    Cage.x_in >= 0 &&
    Cage.y_in >= 0 &&
    Cage.x_in + CUBE_SIZE_IN <= widthIn &&
    Cage.y_in + CUBE_SIZE_IN <= depthIn
  );
}

function CagesOverlap(a: Cage, b: Cage): boolean {
  return (
    a.x_in < b.x_in + CUBE_SIZE_IN &&
    a.x_in + CUBE_SIZE_IN > b.x_in &&
    a.y_in < b.y_in + CUBE_SIZE_IN &&
    a.y_in + CUBE_SIZE_IN > b.y_in
  );
}

function DoorIsInsideRoom(widthIn: number, depthIn: number, door: Door): boolean {
  return (
    door.x_in >= 0 &&
    door.y_in >= 0 &&
    door.x_in + CUBE_SIZE_IN <= widthIn &&
    door.y_in + CUBE_SIZE_IN <= depthIn
  );
}

function DoorsOverlap(a: Door, b: Door): boolean {
  return (
    a.x_in < b.x_in + CUBE_SIZE_IN &&
    a.x_in + CUBE_SIZE_IN > b.x_in &&
    a.y_in < b.y_in + CUBE_SIZE_IN &&
    a.y_in + CUBE_SIZE_IN > b.y_in
  );
}

function DoorOverlapsCage(door: Door, Cage: Cage): boolean {
  return (
    door.x_in < Cage.x_in + CUBE_SIZE_IN &&
    door.x_in + CUBE_SIZE_IN > Cage.x_in &&
    door.y_in < Cage.y_in + CUBE_SIZE_IN &&
    door.y_in + CUBE_SIZE_IN > Cage.y_in
  );
}

function success<T>(value: T, warnings: string[]): ParseResult<T> {
  return { ok: true, value, warnings };
}

function failure<T>(errors: string[], warnings: string[]): ParseResult<T> {
  return { ok: false, errors, warnings };
}
