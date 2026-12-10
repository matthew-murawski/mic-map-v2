import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CUBE_SIZE_IN,
  clampCageOrigin,
  distanceBetweenCubes,
  getCubeCenter,
  getRoomCubes,
  hasAnyCageOverlap,
  makeCubeId,
  parseCubeId,
  snapAndClampCageOrigin,
  snapToGrid,
  cageIsInsideRoom,
  cagesOverlap,
} from "./geometry";
import { rectangleOutline, type Room, type Cage } from "./model";

const room: Room = {
  name: "colony_room_a",
  width_in: 120,
  depth_in: 90,
  grid_in: 6,
  outline: rectangleOutline(120, 90),
  cages: [
    { id: "cage_1", x_in: 0, y_in: 0 },
    { id: "cage_2", x_in: 36, y_in: 0 },
  ],
  doors: [],
};

describe("geometry", () => {
  it("snaps values and Cage origins to the room grid", () => {
    assert.equal(snapToGrid(14, 6), 12);
    assert.equal(snapToGrid(15, 6), 18);
    assert.deepEqual(snapAndClampCageOrigin(room, { x_in: 17, y_in: 20 }), {
      x_in: 18,
      y_in: 18,
    });
  });

  it("clamps Cage origins inside the room footprint", () => {
    assert.deepEqual(clampCageOrigin(room, { x_in: -10, y_in: 1000 }), {
      x_in: 0,
      y_in: 60,
    });
  });

  it("detects Cage footprint overlap while allowing edge contact", () => {
    const CageA: Cage = { id: "cage_a", x_in: 0, y_in: 0 };
    const CageB: Cage = { id: "cage_b", x_in: 29, y_in: 0 };
    const CageC: Cage = { id: "cage_c", x_in: CUBE_SIZE_IN, y_in: 0 };

    assert.equal(cagesOverlap(CageA, CageB), true);
    assert.equal(cagesOverlap(CageA, CageC), false);
    assert.equal(hasAnyCageOverlap([CageA, CageB]), true);
    assert.equal(hasAnyCageOverlap([CageA, CageC]), false);
  });

  it("checks whether a Cage stays inside the room", () => {
    assert.equal(cageIsInsideRoom(room, { id: "cage_3", x_in: 90, y_in: 60 }), true);
    assert.equal(cageIsInsideRoom(room, { id: "cage_4", x_in: 91, y_in: 60 }), false);
  });

  it("derives and parses cube ids", () => {
    assert.equal(makeCubeId("cage_3", "bottom"), "cage_3_bottom");
    assert.deepEqual(parseCubeId("cage_3_top"), { cage_id: "cage_3", level: "top" });
  });

  it("derives cube centers", () => {
    const Cage: Cage = { id: "cage_1", x_in: 36, y_in: 12 };

    assert.deepEqual(getCubeCenter(Cage, "bottom"), { x_in: 51, y_in: 27, z_in: 15 });
    assert.deepEqual(getCubeCenter(Cage, "top"), { x_in: 51, y_in: 27, z_in: 45 });
  });

  it("derives all room cubes in bottom/top order per Cage", () => {
    assert.deepEqual(
      getRoomCubes(room).map((cube) => cube.id),
      ["cage_1_bottom", "cage_1_top", "cage_2_bottom", "cage_2_top"],
    );
  });

  it("computes Euclidean distance between cube centers", () => {
    assert.equal(distanceBetweenCubes(room, "cage_1_bottom", "cage_1_top"), 30);
    assert.equal(distanceBetweenCubes(room, "cage_1_bottom", "missing_cage_top"), undefined);
  });
});
