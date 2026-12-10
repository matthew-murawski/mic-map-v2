import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildMicMapBundle,
  parseMicMapBundle,
  serializeMicMapBundle
} from "./micMapBundle";
import { rectangleOutline, type MicConfig, type MonkeyConfig, type Room } from "./model";

const room: Room = {
  name: "colony_room_a",
  width_in: 120,
  depth_in: 90,
  grid_in: 6,
  outline: rectangleOutline(120, 90),
  cages: [{ id: "cage_1", x_in: 0, y_in: 0, orientation_deg: 0 }],
  doors: []
};

const monkeyConfig: MonkeyConfig = {
  name: "july_2026",
  room: room.name,
  groups: [
    {
      id: "group_1",
      type: "pair",
      monkeys: ["Pebble", "Mango"],
      cubes: ["cage_1_bottom"]
    }
  ],
  merged_cages: []
};

const micConfig: MicConfig = {
  name: "baseline_layout",
  room: room.name,
  animal_config: monkeyConfig.name,
  assignments: [
    { mic: "LK-1A", cube: "cage_1_bottom" },
    { mic: "LK-1B", cube: "cage_1_bottom" }
  ],
  wired_mics: []
};

describe("mic map bundle", () => {
  it("round-trips a complete room, monkey, and mic configuration", () => {
    const bundle = buildMicMapBundle(room, monkeyConfig, micConfig);
    const result = parseMicMapBundle(JSON.parse(serializeMicMapBundle(bundle)));

    assert.equal(result.ok, true);
    assert.deepEqual(result.value, bundle);
  });

  it("rejects cross-references that do not recreate one coherent map", () => {
    const bundle = buildMicMapBundle(room, monkeyConfig, {
      ...micConfig,
      room: "different_room"
    });
    const result = parseMicMapBundle(bundle);

    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /different_room/);
  });

  it("accepts mic assignments attached to room door sides", () => {
    const roomWithDoor: Room = {
      ...room,
      doors: [{ id: "door_1", x_in: 36, y_in: 0, orientation_deg: 90 }]
    };
    const bundle = buildMicMapBundle(roomWithDoor, monkeyConfig, {
      ...micConfig,
      assignments: [{ mic: "LK-1A", door: { door_id: "door_1", side: "inside" } }]
    });
    const result = parseMicMapBundle(bundle);

    assert.equal(result.ok, true);
  });

  it("accepts wired mic placements on the room floor", () => {
    const bundle = buildMicMapBundle(room, monkeyConfig, {
      ...micConfig,
      wired_mics: [{ mic: "PB-1", x_in: 30, y_in: 48 }]
    });
    const result = parseMicMapBundle(bundle);

    assert.equal(result.ok, true);
  });

  it("rejects unsupported bundle versions", () => {
    const result = parseMicMapBundle({
      ...buildMicMapBundle(room, monkeyConfig, micConfig),
      version: 99
    });

    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /version must be 4/);
  });

  it("loads a version 1 date-based bundle using the date as its name", () => {
    const currentBundle = buildMicMapBundle(room, monkeyConfig, micConfig);
    const { animal_config: _animalConfig, ...legacyBase } = currentBundle;
    const legacyBundle = {
      ...legacyBase,
      version: 1,
      monkey_config: monkeyConfig,
      mic_config: {
        date: "2026-07-02",
        room: room.name,
        monkey_config: monkeyConfig.name,
        assignments: micConfig.assignments
      }
    };
    const result = parseMicMapBundle(legacyBundle);

    assert.equal(result.ok, true);
    assert.equal(result.value.mic_config.name, "2026-07-02");
    assert.equal(result.value.version, 4);
  });
});
