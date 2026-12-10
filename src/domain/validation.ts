import { getRoomCubes, getRoomDoorTargets } from "./geometry.js";
import {
  findDuplicateMicLabels,
  findMicDoorTargetsOverCapacity,
  findMicCubesOverCapacity,
  findDuplicateMonkeyCubes,
  getMicTargetKey,
  isCubeMicAssignment,
  isDoorMicAssignment,
  MAX_MICS_PER_DOOR_SIDE,
  MAX_MICS_PER_CUBE,
  type CubeId,
  type MicConfig,
  type MonkeyConfig,
  type Room
} from "./model.js";

export interface ValidationSummary {
  errors: string[];
  warnings: string[];
}

export function validateMonkeyConfigForRoom(config: MonkeyConfig, room: Room | null): ValidationSummary {
  const errors: string[] = [];
  const warnings = getMonkeyConfigWarnings(config);

  if (!room) {
    errors.push("An animal config must be associated with a loaded room.");
  } else {
    if (config.room !== room.name) {
      errors.push(`Animal config references room ${config.room}, but the loaded room is ${room.name}.`);
    }

    const validCubes = getRoomCubeIdSet(room);
    for (const group of config.groups) {
      for (const cube of group.cubes) {
        if (!validCubes.has(cube)) {
          errors.push(`Group ${group.id} references cube ${cube}, which does not exist in room ${room.name}.`);
        }
      }
    }

    for (const region of config.merged_cages ?? []) {
      for (const cube of region.cubes) {
        if (!validCubes.has(cube)) {
          errors.push(`Merged cage ${region.id} references cube ${cube}, which does not exist in room ${room.name}.`);
        }
      }
    }
  }

  for (const cube of findDuplicateMonkeyCubes(config.groups)) {
    errors.push(`Cube ${cube} appears in more than one monkey group.`);
  }

  const mergedCubeOwners = new Map<CubeId, string>();
  for (const region of config.merged_cages ?? []) {
    for (const cube of region.cubes) {
      const owner = mergedCubeOwners.get(cube);
      if (owner) {
        errors.push(`Cube ${cube} appears in both merged cage ${owner} and ${region.id}.`);
      } else {
        mergedCubeOwners.set(cube, region.id);
      }
    }
  }

  if (config.name.trim() === "") {
    errors.push("Animal config name is required.");
  }

  if (config.room.trim() === "") {
    errors.push("Animal config room is required.");
  }

  return { errors: unique(errors), warnings };
}

export function getMonkeyConfigWarnings(config: MonkeyConfig): string[] {
  const warnings: string[] = [];

  for (const group of config.groups) {
    if (group.type === "single" && group.monkeys.length !== 1) {
      warnings.push(`Group ${group.id} is type single but has ${group.monkeys.length} monkey names.`);
    }

    if (group.type === "pair" && group.monkeys.length !== 2) {
      warnings.push(`Group ${group.id} is type pair but has ${group.monkeys.length} monkey names.`);
    }

    if (group.monkeys.length === 0) {
      warnings.push(`Group ${group.id} has no monkey names.`);
    }
  }

  return warnings;
}

export function validateMicConfigForRoomAndMonkeys(
  config: MicConfig,
  room: Room | null,
  monkeyConfig: MonkeyConfig | null
): ValidationSummary {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!room) {
    errors.push("A mic config must be associated with a loaded room.");
  } else {
    if (config.room !== room.name) {
      errors.push(`Mic config references room ${config.room}, but the loaded room is ${room.name}.`);
    }

    const validCubes = getRoomCubeIdSet(room);
    const validDoorTargets = getRoomDoorTargetKeySet(room);
    for (const assignment of config.assignments) {
      if (isCubeMicAssignment(assignment) && !validCubes.has(assignment.cube)) {
        errors.push(`Mic ${assignment.mic} references cube ${assignment.cube}, which does not exist in room ${room.name}.`);
      }
      if (isDoorMicAssignment(assignment) && !validDoorTargets.has(getMicTargetKey(assignment.door))) {
        errors.push(`Mic ${assignment.mic} references door ${assignment.door.door_id} ${assignment.door.side}, which does not exist in room ${room.name}.`);
      }
    }

    for (const placement of config.wired_mics) {
      if (
        placement.x_in < 0 ||
        placement.x_in > room.width_in ||
        placement.y_in < 0 ||
        placement.y_in > room.depth_in
      ) {
        errors.push(`Wired mic ${placement.mic} must stay inside room ${room.name}.`);
      }
    }
  }

  if (!monkeyConfig) {
    warnings.push("No animal config is loaded, so CSV group_type and monkeys columns will be blank.");
  } else {
    if (config.animal_config !== monkeyConfig.name) {
      errors.push(`Mic config references animal config ${config.animal_config}, but the loaded animal config is ${monkeyConfig.name}.`);
    }

    if (room && monkeyConfig.room !== room.name) {
      errors.push(`Animal config ${monkeyConfig.name} references room ${monkeyConfig.room}, not ${room.name}.`);
    }
  }

  for (const mic of findDuplicateMicLabels(config.assignments)) {
    errors.push(`Mic ${mic} appears more than once.`);
  }

  for (const cube of findMicCubesOverCapacity(config.assignments)) {
    errors.push(`Cube ${cube} has more than ${MAX_MICS_PER_CUBE} mics assigned.`);
  }

  for (const doorTarget of findMicDoorTargetsOverCapacity(config.assignments)) {
    errors.push(`Door target ${doorTarget} has more than ${MAX_MICS_PER_DOOR_SIDE} mics assigned.`);
  }

  for (const mic of findDuplicates(config.wired_mics.map((placement) => placement.mic))) {
    errors.push(`Wired mic ${mic} appears more than once.`);
  }

  if (config.name.trim() === "") {
    errors.push("Mic config name is required.");
  }

  if (config.room.trim() === "") {
    errors.push("Mic config room is required.");
  }

  if (config.animal_config.trim() === "") {
    errors.push("Mic config animal_config is required.");
  }

  return { errors: unique(errors), warnings: unique(warnings) };
}

export function getRoomCubeIdSet(room: Room): Set<CubeId> {
  return new Set(getRoomCubes(room).map((cube) => cube.id));
}

export function getRoomDoorTargetKeySet(room: Room): Set<string> {
  return new Set(getRoomDoorTargets(room).map(getMicTargetKey));
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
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
