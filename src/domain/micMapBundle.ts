import {
  isIsoDate,
  parseMicConfig,
  parseMonkeyConfig,
  parseRoom,
  type MicConfig,
  type MonkeyConfig,
  type ParseResult,
  type Room
} from "./model.js";
import {
  validateMicConfigForRoomAndMonkeys,
  validateMonkeyConfigForRoom
} from "./validation.js";

export const MIC_MAP_BUNDLE_FORMAT = "colony-mic-map-bundle";
export const MIC_MAP_BUNDLE_VERSION = 4;
const LEGACY_MIC_MAP_BUNDLE_VERSIONS = [1, 2, 3] as const;

export interface MicMapBundle {
  format: typeof MIC_MAP_BUNDLE_FORMAT;
  version: typeof MIC_MAP_BUNDLE_VERSION;
  /** Recording day, YYYY-MM-DD. Version 4+. Older bundles carry it only in their file name. */
  date?: string;
  room: Room;
  animal_config: MonkeyConfig;
  mic_config: MicConfig;
}

export function buildMicMapBundle(
  room: Room,
  monkeyConfig: MonkeyConfig,
  micConfig: MicConfig,
  date?: string
): MicMapBundle {
  return {
    format: MIC_MAP_BUNDLE_FORMAT,
    version: MIC_MAP_BUNDLE_VERSION,
    ...(date ? { date } : {}),
    room,
    animal_config: monkeyConfig,
    mic_config: micConfig
  };
}

export function serializeMicMapBundle(bundle: MicMapBundle): string {
  return `${JSON.stringify(bundle, null, 2)}\n`;
}

export function parseMicMapBundle(value: unknown): ParseResult<MicMapBundle> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return { ok: false, errors: ["Mic map bundle must be a JSON object."], warnings };
  }

  if (value.format !== MIC_MAP_BUNDLE_FORMAT) {
    errors.push(`Mic map bundle format must be "${MIC_MAP_BUNDLE_FORMAT}".`);
  }

  if (value.version !== MIC_MAP_BUNDLE_VERSION && !LEGACY_MIC_MAP_BUNDLE_VERSIONS.includes(value.version as 1 | 2 | 3)) {
    errors.push(`Mic map bundle version must be ${MIC_MAP_BUNDLE_VERSION}.`);
  } else if (value.version !== MIC_MAP_BUNDLE_VERSION) {
    warnings.push(`Legacy mic map bundle version ${value.version} was upgraded to version ${MIC_MAP_BUNDLE_VERSION}.`);
  }

  const roomResult = parseRoom(value.room);
  const animalConfigValue = value.animal_config ?? value.monkey_config;
  if (value.animal_config === undefined && value.monkey_config !== undefined) {
    warnings.push("Legacy mic map bundle monkey_config was converted to animal_config.");
  }
  const monkeyResult = parseMonkeyConfig(animalConfigValue);
  const micResult = parseMicConfig(value.mic_config);

  collectParseResult("Room", roomResult, errors, warnings);
  collectParseResult("Animal config", monkeyResult, errors, warnings);
  collectParseResult("Mic config", micResult, errors, warnings);

  if (!roomResult.ok || !monkeyResult.ok || !micResult.ok) {
    return { ok: false, errors: unique(errors), warnings: unique(warnings) };
  }

  const monkeyValidation = validateMonkeyConfigForRoom(monkeyResult.value, roomResult.value);
  const micValidation = validateMicConfigForRoomAndMonkeys(
    micResult.value,
    roomResult.value,
    monkeyResult.value
  );
  errors.push(...monkeyValidation.errors, ...micValidation.errors);
  warnings.push(...monkeyValidation.warnings, ...micValidation.warnings);

  if (errors.length > 0) {
    return { ok: false, errors: unique(errors), warnings: unique(warnings) };
  }

  return {
    ok: true,
    value: buildMicMapBundle(
      roomResult.value,
      monkeyResult.value,
      micResult.value,
      isIsoDate(value.date) ? value.date : undefined
    ),
    warnings: unique(warnings)
  };
}

function collectParseResult<T>(
  label: string,
  result: ParseResult<T>,
  errors: string[],
  warnings: string[]
) {
  warnings.push(...result.warnings.map((warning) => `${label}: ${warning}`));
  if (!result.ok) {
    errors.push(...result.errors.map((error) => `${label}: ${error}`));
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
