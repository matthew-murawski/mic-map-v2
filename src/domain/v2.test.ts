import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";

import * as edits from "../app/edits";
import { addDays, dayCsv, dayFrom, emptyDay, masterCsv, serializeDay } from "./day";
import { addNotch, cleanOutline, layoutDay, moveWall, rectInsideOutline, wrapLabel } from "./layout";
import { dateFromFileName, readLegacyFile, roomFolderName } from "./legacy";
import { parseMicMapBundle } from "./micMapBundle";
import { parseRoom, rectangleOutline } from "./model";

const FIXTURES = new URL("./fixtures/", import.meta.url);

function fixtureDay(name = "2026_07_16_mic_map.json") {
  const result = readLegacyFile(name, readFileSync(new URL(name, FIXTURES), "utf8"));
  assert.equal(result.kind, "day");
  if (result.kind !== "day") throw new Error("not a day");
  return result.day;
}

describe("legacy files", () => {
  it("reads dates from every v1 naming style", () => {
    assert.equal(dateFromFileName("2026-07-15_mic_map.json"), "2026-07-15");
    assert.equal(dateFromFileName("2026_07_16_mic_map.json"), "2026-07-16");
    assert.equal(dateFromFileName("animal_config_7-9-2026.json"), "2026-07-09");
    assert.equal(dateFromFileName("animal_config_6-17-26.json"), "2026-06-17");
    assert.equal(dateFromFileName("room_config_4055.json"), null);
  });

  it("strips the date v1 added to forked room names", () => {
    assert.equal(roomFolderName("4055-2026_07_15"), "4055");
    assert.equal(roomFolderName("4055"), "4055");
  });

  it("opens every v1 file in the fixtures", () => {
    for (const name of readdirSync(FIXTURES)) {
      const result = readLegacyFile(name, readFileSync(new URL(name, FIXTURES), "utf8"));
      assert.notEqual(result.kind, "invalid", `${name}: ${result.kind === "invalid" ? result.errors.join(" ") : ""}`);
    }
  });

  it("gives v1 rooms a rectangular outline", () => {
    const day = fixtureDay();
    assert.deepEqual(day.room.outline, rectangleOutline(375, 105));
    assert.equal(day.date, "2026-07-16");
  });
});

describe("days", () => {
  it("round-trips through day.json as bundle version 4", () => {
    const day = { ...fixtureDay(), date: "2026-12-10" };
    const parsed = parseMicMapBundle(JSON.parse(serializeDay(day)));
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.value.version, 4);
    assert.equal(parsed.value.date, "2026-12-10");
    assert.deepEqual(parsed.value.room.outline, day.room.outline);
  });

  it("starts a new day as a copy of the previous one", () => {
    const prev = fixtureDay();
    const next = dayFrom(prev, "2026-07-17");
    assert.equal(next.date, "2026-07-17");
    assert.equal(next.mic_config.name, "2026-07-17");
    assert.deepEqual(next.animal_config.groups, prev.animal_config.groups);
    assert.deepEqual(next.mic_config.wired_mics, prev.mic_config.wired_mics);
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  });

  it("writes one CSV row per placed mic, and a master across days", () => {
    let day: ReturnType<typeof fixtureDay> = { ...fixtureDay(), date: "2026-07-16" };
    day = edits.assignMic(day, "LK-1A", { cube: "cage_13_bottom" })!;
    const csv = dayCsv(day).trim().split("\r\n");
    assert.equal(csv[0], "date,room,mic,mic_type,target_type,cage_id,level,cube,door_id,door_side,x_in,y_in,z_in,group_type,monkeys");
    assert.equal(csv.length, 1 + 1 + day.mic_config.wired_mics.length);
    assert.match(csv[1], /^2026-07-16,4055-2026_07_15,LK-1A,lk,cube,cage_13,bottom,cage_13_bottom,,,215,15,15,single,Atlas$/);
    const master = masterCsv([day, { ...day, date: "2026-07-17" }]).trim().split("\r\n");
    assert.equal(master.length, 1 + 2 * (csv.length - 1));
  });
});

describe("edits", () => {
  it("allows two mics per cage level and rejects a third", () => {
    let day = emptyDay("r", "2026-12-10");
    day = edits.addCage(day, 0, 0)!.day;
    day = edits.assignMic(day, "LK-1A", { cube: "cage_1_top" })!;
    day = edits.assignMic(day, "LK-1B", { cube: "cage_1_top" })!;
    assert.equal(edits.assignMic(day, "LK-2A", { cube: "cage_1_top" }), null);
    // moving a mic frees its old spot
    day = edits.assignMic(day, "LK-1A", { cube: "cage_1_bottom" })!;
    assert.ok(edits.assignMic(day, "LK-2A", { cube: "cage_1_top" }));
  });

  it("keeps cages inside the room and off each other", () => {
    let day = emptyDay("r", "2026-12-10");
    day = edits.addCage(day, 0, 0)!.day;
    assert.equal(edits.addCage(day, 10, 10), null);
    assert.equal(edits.addCage(day, 230, 0), null);
    assert.ok(edits.addCage(day, 30, 0));
  });

  it("won't move a wall through a cage", () => {
    let day = emptyDay("r", "2026-12-10");
    day = edits.addCage(day, 100, 0)!.day;
    const corner = edits.addCorner(day, 0)!;
    // the notch over the cage starts flat, and cannot be pushed into it
    assert.equal(edits.dragWall(corner.day, corner.wall, 20, { w: 240, h: 120 }), null);
    assert.ok(edits.dragWall(day, 1, 200, { w: 240, h: 120 }));
    assert.equal(edits.dragWall(day, 1, 120, { w: 240, h: 120 }), null);
  });

  it("derives group type from the number of names", () => {
    assert.equal(edits.groupType(["A"]), "single");
    assert.equal(edits.groupType(["A", "B"]), "pair");
    assert.equal(edits.groupType(["A", "B", "C"]), "family");
  });
});

describe("room outline", () => {
  const rect = rectangleOutline(100, 60);

  it("adds a notch and moves its wall without diagonals", () => {
    const { outline, wall } = addNotch(rect, 0, 5);
    assert.equal(outline.length, 8);
    const moved = moveWall(outline, wall, 30);
    for (let i = 0; i < moved.length; i++) {
      const a = moved[i];
      const b = moved[(i + 1) % moved.length];
      assert.ok(a.x_in === b.x_in || a.y_in === b.y_in);
    }
    // dragging the notch flat removes it again
    assert.equal(cleanOutline(moveWall(outline, wall, 0)).length, 4);
  });

  it("knows when a cage would sit in a notch", () => {
    const { outline, wall } = addNotch(rect, 0, 5);
    const deep = moveWall(outline, wall, 30);
    assert.equal(rectInsideOutline(deep, { x: 40, y: 0, w: 20, h: 20 }), false);
    assert.equal(rectInsideOutline(deep, { x: 0, y: 30, w: 30, h: 30 }), true);
  });

  it("rejects diagonal walls when loading", () => {
    const result = parseRoom({
      name: "r", width_in: 100, depth_in: 60, grid_in: 5, cages: [], doors: [],
      outline: [{ x_in: 0, y_in: 0 }, { x_in: 100, y_in: 10 }, { x_in: 100, y_in: 60 }, { x_in: 0, y_in: 60 }]
    });
    assert.equal(result.ok, false);
  });
});

describe("map layout", () => {
  it("puts each level's mic on its own outer edge of the cage", () => {
    let day = fixtureDay();
    day = edits.assignMic(day, "LK-1A", { cube: "cage_13_top" })!; // Catelyn, top row: wall edge
    day = edits.assignMic(day, "LK-1B", { cube: "cage_13_bottom" })!; // Atlas, top row: aisle edge
    day = edits.assignMic(day, "LK-2A", { cube: "cage_7_top" })!; // Eirene, bottom row: aisle edge
    day = edits.assignMic(day, "LK-2B", { cube: "cage_7_bottom" })!; // Sherrington, bottom row: wall edge
    const chips = new Map(layoutDay(day).chips.map((c) => [c.mic, c]));
    assert.deepEqual([chips.get("LK-1A")!.x, chips.get("LK-1A")!.y], [215, 0]);
    assert.deepEqual([chips.get("LK-1B")!.x, chips.get("LK-1B")!.y], [215, 30]);
    assert.deepEqual([chips.get("LK-2A")!.x, chips.get("LK-2A")!.y], [165, 75]);
    assert.deepEqual([chips.get("LK-2B")!.x, chips.get("LK-2B")!.y], [165, 105]);
  });

  it("wraps long names onto two lines", () => {
    assert.deepEqual(wrapLabel("Sherrington · Marmalade", 28, 2.7), ["Sherrington ·", "Marmalade"]);
  });
});

describe("copy from another day", () => {
  it("copies animals and mics, keeps this day's layout, and drops what points at missing cages", () => {
    const source = fixtureDay();
    const target = emptyDay(source.room.name, "2026-12-10");
    // Give the target only the source's first cage.
    const first = source.room.cages[0];
    const withCage = { ...target, room: { ...target.room, ...source.room, cages: [first], doors: [] } };
    const { day, dropped } = edits.copyFromDay(withCage, source, { layout: false, animals: true, mics: true });
    assert.deepEqual(day.room.cages.map((c) => c.id), [first.id]);
    for (const g of day.animal_config.groups) for (const cube of g.cubes) assert.ok(cube.startsWith(`${first.id}_`));
    for (const a of day.mic_config.assignments) assert.ok("cube" in a && a.cube!.startsWith(`${first.id}_`));
    assert.ok(dropped > 0);
    assert.deepEqual(day.mic_config.wired_mics, source.mic_config.wired_mics);
    assert.equal(day.date, "2026-12-10");
  });

  it("copies everything when asked, and is identical to the source apart from the date", () => {
    const source = fixtureDay();
    const target = emptyDay(source.room.name, "2026-12-10");
    const { day, dropped } = edits.copyFromDay(target, source, { layout: true, animals: true, mics: true });
    assert.equal(dropped, 0);
    assert.deepEqual(day.room, source.room);
    assert.deepEqual(day.animal_config.groups, source.animal_config.groups);
    assert.deepEqual(day.mic_config.assignments, source.mic_config.assignments);
  });

  it("copying only mics leaves the animals alone", () => {
    const source = fixtureDay();
    const target = edits.copyFromDay(emptyDay(source.room.name, "2026-12-10"), source, { layout: true, animals: false, mics: false }).day;
    const { day } = edits.copyFromDay(target, source, { layout: false, animals: false, mics: true });
    assert.deepEqual(day.animal_config.groups, []);
    assert.equal(day.mic_config.assignments.length, source.mic_config.assignments.length);
  });
});

describe("L-shaped groups", () => {
  function setup() {
    const day = fixtureDay();
    const cages = [...day.room.cages].sort((a, b) => a.y_in - b.y_in || a.x_in - b.x_in);
    const [a, b] = [cages[0], cages[1]];
    // Make a's two levels one group, and b's top its own group.
    let d = edits.addGroup({ ...day, animal_config: { ...day.animal_config, groups: [] } }, `${a.id}_top` as never);
    const gid = d.animal_config.groups[0].id;
    d = edits.setGroupNames(d, gid, ["Atlas", "Catelyn"]);
    d = edits.addCubeToGroup(d, gid, `${a.id}_bottom` as never);
    d = edits.addGroup(d, `${b.id}_top` as never);
    d = edits.setGroupNames(d, d.animal_config.groups[1].id, ["Zeus"]);
    return { d, gid, a, b };
  }

  it("offers the facing halves of the cage beside", () => {
    const { d, gid, b } = setup();
    const options = edits.joinOptions(d, gid);
    assert.ok(options.some((o) => o.cube === `${b.id}_top` && o.side === "right" && o.occupants[0] === "Zeus"));
    assert.ok(options.some((o) => o.cube === `${b.id}_bottom`));
  });

  it("joins one half of the next cage, bringing its animals, and draws one bridge", () => {
    const { d, gid, a, b } = setup();
    const next = edits.joinCube(d, gid, `${b.id}_top` as never)!;
    const g = next.animal_config.groups.find((x) => x.id === gid)!;
    assert.deepEqual([...g.cubes].sort(), [`${a.id}_bottom`, `${a.id}_top`, `${b.id}_top`].sort());
    assert.deepEqual(g.monkeys, ["Atlas", "Catelyn", "Zeus"]);
    assert.equal(g.type, "family");
    assert.equal(next.animal_config.groups.length, 1);
    const { bridges, cages } = layoutDay(next);
    assert.equal(bridges.length, 1);
    const bTop = cages.find((c) => c.cage.id === b.id)!.halves.find((h) => h.level === "top")!;
    assert.ok(bridges[0].rect.y >= bTop.rect.y && bridges[0].rect.y + bridges[0].rect.h <= bTop.rect.y + bTop.rect.h);
    // Survives a save and reload.
    const reloaded = parseMicMapBundle(JSON.parse(serializeDay(next)));
    assert.ok(reloaded.ok);
  });

  it("refuses a cube that is not beside the group", () => {
    const { d, gid } = setup();
    const far = [...d.room.cages].sort((x, y) => y.x_in - x.x_in)[0];
    assert.equal(edits.joinCube(d, gid, `${far.id}_top` as never), null);
  });
});
