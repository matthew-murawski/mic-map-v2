import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ALL_MIC_LABELS,
  hasUniqueMicAssignments,
  hasUniqueMonkeyCubes,
  parseMicConfig,
  parseMonkeyConfig,
  parseRoom,
} from "./model";

describe("model", () => {
  it("generates the supported mic labels in receiver order", () => {
    assert.equal(ALL_MIC_LABELS.length, 30);
    assert.equal(ALL_MIC_LABELS[0], "LK-1A");
    assert.equal(ALL_MIC_LABELS[1], "LK-1B");
    assert.equal(ALL_MIC_LABELS[28], "LK-15A");
    assert.equal(ALL_MIC_LABELS[29], "LK-15B");
  });

  it("parses a valid room config", () => {
    const result = parseRoom({
      name: "colony_room_a",
      width_in: 240,
      depth_in: 180,
      grid_in: 6,
      cages: [{ id: "cage_1", x_in: 0, y_in: 0 }],
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.value.cages, [{ id: "cage_1", x_in: 0, y_in: 0, orientation_deg: 0 }]);
    assert.deepEqual(result.value.doors, []);
  });

  it("parses rotated cage orientation values", () => {
    const result = parseRoom({
      name: "colony_room_a",
      width_in: 240,
      depth_in: 180,
      grid_in: 6,
      cages: [{ id: "cage_1", x_in: 0, y_in: 0, orientation_deg: 90 }],
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.value.cages, [{ id: "cage_1", x_in: 0, y_in: 0, orientation_deg: 90 }]);
  });

  it("parses doors as an additive room config feature", () => {
    const result = parseRoom({
      name: "colony_room_a",
      width_in: 240,
      depth_in: 180,
      grid_in: 6,
      cages: [{ id: "cage_1", x_in: 0, y_in: 0 }],
      doors: [{ id: "door_1", x_in: 36, y_in: 0, orientation_deg: 180 }],
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.value.doors, [{ id: "door_1", x_in: 36, y_in: 0, orientation_deg: 180 }]);
  });

  it("rejects room configs with duplicate Cage ids", () => {
    const result = parseRoom({
      name: "colony_room_a",
      width_in: 240,
      depth_in: 180,
      grid_in: 6,
      cages: [
        { id: "cage_1", x_in: 0, y_in: 0 },
        { id: "cage_1", x_in: 36, y_in: 0 },
      ],
    });

    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /duplicate value cage_1/);
  });

  it("rejects room configs with overlapping or out-of-bounds Cages", () => {
    const result = parseRoom({
      name: "colony_room_a",
      width_in: 60,
      depth_in: 60,
      grid_in: 6,
      cages: [
        { id: "cage_1", x_in: 0, y_in: 0 },
        { id: "cage_2", x_in: 12, y_in: 0 },
        { id: "cage_3", x_in: 36, y_in: 36 },
      ],
    });

    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /overlap/);
    assert.match(result.errors.join("\n"), /inside the room bounds/);
  });

  it("rejects overlapping or out-of-bounds doors", () => {
    const result = parseRoom({
      name: "colony_room_a",
      width_in: 60,
      depth_in: 60,
      grid_in: 6,
      cages: [{ id: "cage_1", x_in: 0, y_in: 0 }],
      doors: [
        { id: "door_1", x_in: 0, y_in: 0 },
        { id: "door_2", x_in: 12, y_in: 24 },
        { id: "door_3", x_in: 36, y_in: 36 },
      ],
    });

    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /overlaps cage/);
    assert.match(result.errors.join("\n"), /Doors door_1 and door_2 overlap/);
    assert.match(result.errors.join("\n"), /inside the room bounds/);
  });

  it("parses a valid monkey config and flags soft type/name mismatches", () => {
    const result = parseMonkeyConfig({
      name: "july_2026",
      room: "colony_room_a",
      merged_cages: [{ id: "merged_cage_1", cubes: ["cage_1_top", "cage_1_bottom"] }],
      groups: [
        {
          id: "group_1",
          type: "single",
          monkeys: ["Pebble", "Extra"],
          cubes: ["cage_1_bottom"],
        },
      ],
    });

    assert.equal(result.ok, true);
    assert.equal(result.warnings.length, 1);
    assert.deepEqual(result.value.merged_cages, [{ id: "merged_cage_1", cubes: ["cage_1_top", "cage_1_bottom"] }]);
    assert.match(result.warnings[0], /type single/);
  });

  it("rejects monkey configs with duplicate cube ownership", () => {
    const result = parseMonkeyConfig({
      name: "july_2026",
      room: "colony_room_a",
      groups: [
        {
          id: "group_1",
          type: "single",
          monkeys: ["Pebble"],
          cubes: ["cage_1_bottom"],
        },
        {
          id: "group_2",
          type: "pair",
          monkeys: ["Mango", "Olive"],
          cubes: ["cage_1_bottom"],
        },
      ],
    });

    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /cage_1_bottom/);
  });

  it("parses a valid mic config", () => {
    const result = parseMicConfig({
      name: "baseline_layout",
      room: "colony_room_a",
      animal_config: "july_2026",
      assignments: [{ mic: "LK-1A", cube: "cage_1_bottom" }],
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.value.assignments, [{ mic: "LK-1A", cube: "cage_1_bottom" }]);
    assert.deepEqual(result.value.wired_mics, []);
    assert.equal(result.value.name, "baseline_layout");
  });

  it("parses optional wired mic floor placements", () => {
    const result = parseMicConfig({
      name: "baseline_layout",
      room: "colony_room_a",
      animal_config: "july_2026",
      assignments: [],
      wired_mics: [
        { mic: "PB-1", x_in: 30, y_in: 48 },
        { mic: "REF-2", x_in: 42, y_in: 54, elevation: "middle" },
        { mic: "EP-2", x_in: 60, y_in: 72, elevation: "bottom" },
      ],
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.value.wired_mics, [
      { mic: "PB-1", x_in: 30, y_in: 48, orientation_deg: 0, elevation: "top" },
      { mic: "REF-2", x_in: 42, y_in: 54, orientation_deg: 0, elevation: "middle" },
      { mic: "EP-2", x_in: 60, y_in: 72, orientation_deg: 0, elevation: "bottom" },
    ]);
  });

  it("converts the legacy Ref wired mic label to REF-1", () => {
    const result = parseMicConfig({
      name: "baseline_layout",
      room: "colony_room_a",
      animal_config: "july_2026",
      assignments: [],
      wired_mics: [{ mic: "Ref", x_in: 42, y_in: 54 }],
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.value.wired_mics, [
      { mic: "REF-1", x_in: 42, y_in: 54, orientation_deg: 0, elevation: "top" },
    ]);
  });

  it("rejects middle elevation for non-reference wired mics", () => {
    const result = parseMicConfig({
      name: "baseline_layout",
      room: "colony_room_a",
      animal_config: "july_2026",
      assignments: [],
      wired_mics: [{ mic: "PB-1", x_in: 30, y_in: 48, elevation: "middle" }],
    });

    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /middle is only supported for reference mics/);
  });

  it("rejects duplicate wired mic placements", () => {
    const result = parseMicConfig({
      name: "baseline_layout",
      room: "colony_room_a",
      animal_config: "july_2026",
      assignments: [],
      wired_mics: [
        { mic: "PB-1", x_in: 30, y_in: 48 },
        { mic: "PB-1", x_in: 42, y_in: 54 },
      ],
    });

    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /wired_mics\[\]\.mic/);
  });

  it("parses mics attached to door sides", () => {
    const result = parseMicConfig({
      name: "baseline_layout",
      room: "colony_room_a",
      animal_config: "july_2026",
      assignments: [{ mic: "LK-1A", door: { door_id: "door_1", side: "outside" } }],
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.value.assignments, [{ mic: "LK-1A", door: { door_id: "door_1", side: "outside" } }]);
  });

  it("uses a legacy mic config date as its name", () => {
    const result = parseMicConfig({
      date: "2026-06-16",
      room: "colony_room_a",
      monkey_config: "july_2026",
      assignments: [{ mic: "LK-1A", cube: "cage_1_bottom" }],
    });

    assert.equal(result.ok, true);
    assert.equal(result.value.name, "2026-06-16");
    assert.match(result.warnings.join("\n"), /converted to its config name/);
  });

  it("allows two mics per cube while rejecting duplicate labels and a third mic", () => {
    const pairedResult = parseMicConfig({
      name: "baseline_layout",
      room: "colony_room_a",
      animal_config: "july_2026",
      assignments: [
        { mic: "LK-1A", cube: "cage_1_bottom" },
        { mic: "LK-1B", cube: "cage_1_bottom" },
      ],
    });

    assert.equal(pairedResult.ok, true);

    const result = parseMicConfig({
      name: "baseline_layout",
      room: "colony_room_a",
      animal_config: "july_2026",
      assignments: [
        { mic: "LK-1A", cube: "cage_1_bottom" },
        { mic: "LK-1A", cube: "cage_1_bottom" },
        { mic: "LK-2A", cube: "cage_1_bottom" },
      ],
    });

    assert.equal(result.ok, false);
    assert.match(result.errors.join("\n"), /assignments\[\]\.mic/);
    assert.match(result.errors.join("\n"), /at most 2 mics/);
  });

  it("exposes uniqueness helpers for editor state", () => {
    assert.equal(
      hasUniqueMonkeyCubes([
        { id: "group_1", type: "single", monkeys: ["Pebble"], cubes: ["cage_1_bottom"] },
      ]),
      true,
    );
    assert.equal(
      hasUniqueMicAssignments([
        { mic: "LK-1A", cube: "cage_1_bottom" },
        { mic: "LK-1B", cube: "cage_1_bottom" },
      ]),
      true,
    );
    assert.equal(
      hasUniqueMicAssignments([
        { mic: "LK-1A", cube: "cage_1_bottom" },
        { mic: "LK-1A", cube: "cage_1_top" },
      ]),
      false,
    );
    assert.equal(
      hasUniqueMicAssignments([
        { mic: "LK-1A", cube: "cage_1_bottom" },
        { mic: "LK-1B", cube: "cage_1_bottom" },
        { mic: "LK-2A", cube: "cage_1_bottom" },
      ]),
      false,
    );
  });
});
