import { CUBE_SIZE_IN, DOOR_SIZE_IN, makeCubeId, parseCubeId } from "./geometry";
import {
  isCubeMicAssignment,
  type Cage,
  type CubeId,
  type CubeLevel,
  type Door,
  type DoorSide,
  type MonkeyGroup,
  type OutlinePoint,
  type Room
} from "./model";
import type { Day } from "./day";

/** Pure geometry for drawing a day's map, in inches. Shared by the live map and the PNG export. */

export interface RectIn {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Edge = "top" | "bottom" | "left" | "right";

export interface HalfLayout {
  cube: CubeId;
  level: CubeLevel;
  rect: RectIn;
  /** Edge of the cage this half touches, where its mics sit. */
  outerEdge: Edge;
  group?: MonkeyGroup;
  label: string;
}

export interface CageLayout {
  cage: Cage;
  rect: RectIn;
  halves: [HalfLayout, HalfLayout];
  /** One group fills both levels: drawn as one block. */
  merged: boolean;
}

export interface ChipLayout {
  mic: string;
  x: number;
  y: number;
  target: { cube: CubeId } | { door: { door_id: string; side: DoorSide } };
}

export interface DoorLayout {
  door: Door;
  footprint: RectIn;
  line: { x1: number; y1: number; x2: number; y2: number };
  label?: { text: string; x: number; y: number; rotate: number; anchor: "middle" };
  sides: { side: DoorSide; rect: RectIn }[];
}

export const CHIP_W = 15;
export const CHIP_H = 5.2;
const CHIP_GAP = 1.2;

/** The connection drawn across the gap between two cages when one group spans both (an L-shaped group). */
export interface BridgeLayout {
  group: MonkeyGroup;
  rect: RectIn;
}

/** Cages beside each other in the same row can be joined; this is the widest gap still counted as "beside". */
export const MAX_JOIN_GAP_IN = CUBE_SIZE_IN;

export function layoutDay(day: Day): { cages: CageLayout[]; chips: ChipLayout[]; doors: DoorLayout[]; bridges: BridgeLayout[] } {
  const { room, animal_config: animals, mic_config: mics } = day;
  const groupOf = new Map<CubeId, MonkeyGroup>();
  for (const group of animals.groups) for (const cube of group.cubes) groupOf.set(cube, group);

  const cages = room.cages.map((cage) => layoutCage(cage, groupOf));
  const halfByCube = new Map<CubeId, HalfLayout>();
  for (const c of cages) for (const h of c.halves) halfByCube.set(h.cube, h);

  const bridges: BridgeLayout[] = [];
  for (const group of animals.groups) {
    const halves = group.cubes.map((cube) => halfByCube.get(cube)).filter((h): h is HalfLayout => !!h);
    const cageIds = [...new Set(halves.map((h) => parseCubeId(h.cube).cage_id))];
    if (cageIds.length < 2) continue;
    // Names flow across every half of the group, top to bottom, then left to right.
    const names = group.monkeys.filter((n) => n.trim() !== "");
    const ordered = [...halves].sort((a, b) => a.rect.x - b.rect.x || a.rect.y - b.rect.y);
    const per = Math.ceil(names.length / ordered.length);
    ordered.forEach((h, i) => (h.label = names.slice(i * per, (i + 1) * per).join(" · ")));
    // A bridge across each gap between two of the group's cages that sit side by side.
    const unionOf = (cageId: string) => unionRect(halves.filter((h) => parseCubeId(h.cube).cage_id === cageId).map((h) => h.rect));
    for (let i = 0; i < cageIds.length; i++) {
      for (let j = i + 1; j < cageIds.length; j++) {
        const rectOf = (id: string) => cages.find((c) => c.cage.id === id)!.rect;
        const [li, ri] = rectOf(cageIds[i]).x <= rectOf(cageIds[j]).x ? [cageIds[i], cageIds[j]] : [cageIds[j], cageIds[i]];
        const left = unionOf(li);
        const right = unionOf(ri);
        const leftCage = rectOf(li);
        const rightCage = rectOf(ri);
        const gap = rightCage.x - (leftCage.x + leftCage.w);
        const y1 = Math.max(left.y, right.y);
        const y2 = Math.min(left.y + left.h, right.y + right.h);
        if (gap < 0 || gap > MAX_JOIN_GAP_IN || y2 - y1 <= 0) continue;
        const inset = Math.min(3, (y2 - y1) / 4);
        bridges.push({ group, rect: { x: leftCage.x + leftCage.w - 0.6, y: y1 + inset, w: gap + 1.2, h: y2 - y1 - 2 * inset } });
      }
    }
  }

  const doors = room.doors.map(layoutDoor);
  const doorById = new Map(doors.map((d) => [d.door.id, d]));

  const chips: ChipLayout[] = [];
  const byTarget = new Map<string, { mic: string; target: ChipLayout["target"] }[]>();
  for (const a of mics.assignments) {
    const key = isCubeMicAssignment(a) ? `c:${a.cube}` : `d:${a.door.door_id}:${a.door.side}`;
    const target = isCubeMicAssignment(a) ? { cube: a.cube } : { door: a.door };
    byTarget.set(key, [...(byTarget.get(key) ?? []), { mic: a.mic, target }]);
  }

  for (const [key, list] of byTarget) {
    let anchor: { x: number; y: number; axis: "h" | "v" } | undefined;
    if (key.startsWith("c:")) {
      const half = halfByCube.get(key.slice(2) as CubeId);
      if (half) anchor = edgeCenter(half.rect, half.outerEdge);
    } else {
      const [, doorId, side] = key.split(":");
      const door = doorById.get(doorId);
      const sideRect = door?.sides.find((s) => s.side === side)?.rect;
      if (door && sideRect) {
        const horizontalLine = door.line.y1 === door.line.y2;
        anchor = { x: sideRect.x + sideRect.w / 2, y: sideRect.y + sideRect.h / 2, axis: horizontalLine ? "h" : "v" };
      }
    }
    if (!anchor) continue;
    list.forEach((item, index) => {
      const offset = (index - (list.length - 1) / 2) * (anchor!.axis === "h" ? CHIP_W + CHIP_GAP : CHIP_H + CHIP_GAP);
      chips.push({
        mic: item.mic,
        target: item.target,
        x: anchor!.axis === "h" ? anchor!.x + offset : anchor!.x,
        y: anchor!.axis === "h" ? anchor!.y : anchor!.y + offset
      });
    });
  }

  return { cages, chips, doors, bridges };
}

function unionRect(rects: RectIn[]): RectIn {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
}

/** The nearest cage on each side of a cage, in the same row, close enough to join. */
export function sideNeighbors(room: Room, cageId: string): { cage: Cage; side: "left" | "right" }[] {
  const me = room.cages.find((c) => c.id === cageId);
  if (!me) return [];
  const s = CUBE_SIZE_IN;
  let left: Cage | undefined;
  let right: Cage | undefined;
  for (const c of room.cages) {
    if (c.id === me.id || Math.abs(c.y_in - me.y_in) > 2) continue;
    const gapRight = c.x_in - (me.x_in + s);
    const gapLeft = me.x_in - (c.x_in + s);
    if (gapRight >= 0 && gapRight <= MAX_JOIN_GAP_IN && (!right || c.x_in < right.x_in)) right = c;
    if (gapLeft >= 0 && gapLeft <= MAX_JOIN_GAP_IN && (!left || c.x_in > left.x_in)) left = c;
  }
  return [...(left ? [{ cage: left, side: "left" as const }] : []), ...(right ? [{ cage: right, side: "right" as const }] : [])];
}

/** The halves of `cage` that touch its edge facing a neighbor on `side` of it. */
export function facingHalves(cage: Cage, side: "left" | "right"): HalfLayout[] {
  const layout = layoutCage(cage, new Map());
  const edge = side === "left" ? cage.x_in : cage.x_in + CUBE_SIZE_IN;
  return layout.halves.filter((h) => (side === "left" ? h.rect.x === edge : h.rect.x + h.rect.w === edge));
}

function edgeCenter(rect: RectIn, edge: Edge): { x: number; y: number; axis: "h" | "v" } {
  if (edge === "top") return { x: rect.x + rect.w / 2, y: rect.y, axis: "h" };
  if (edge === "bottom") return { x: rect.x + rect.w / 2, y: rect.y + rect.h, axis: "h" };
  if (edge === "left") return { x: rect.x, y: rect.y + rect.h / 2, axis: "v" };
  return { x: rect.x + rect.w, y: rect.y + rect.h / 2, axis: "v" };
}

/**
 * A cage is drawn as a square split in two: one half per level.
 * orientation 0: top level above, bottom level below. 90: top level on the right. 270: top level on the left.
 * Each level's mics sit centered on that half's outer edge of the cage.
 */
export function layoutCage(cage: Cage, groupOf: Map<CubeId, MonkeyGroup>): CageLayout {
  const s = CUBE_SIZE_IN;
  const h = s / 2;
  const { x_in: x, y_in: y } = cage;
  const o = cage.orientation_deg ?? 0;
  const topRect: RectIn = o === 90 ? { x: x + h, y, w: h, h: s } : o === 270 ? { x, y, w: h, h: s } : { x, y, w: s, h };
  const bottomRect: RectIn = o === 90 ? { x, y, w: h, h: s } : o === 270 ? { x: x + h, y, w: h, h: s } : { x, y: y + h, w: s, h };
  const topEdge: Edge = o === 90 ? "right" : o === 270 ? "left" : "top";
  const bottomEdge: Edge = o === 90 ? "left" : o === 270 ? "right" : "bottom";

  const topCube = makeCubeId(cage.id, "top");
  const bottomCube = makeCubeId(cage.id, "bottom");
  const topGroup = groupOf.get(topCube);
  const bottomGroup = groupOf.get(bottomCube);
  const merged = !!topGroup && topGroup === bottomGroup;
  const names = (g?: MonkeyGroup) => (g ? g.monkeys.filter((n) => n.trim() !== "") : []);

  let topLabel = names(topGroup).join(" · ");
  let bottomLabel = names(bottomGroup).join(" · ");
  if (merged) {
    const all = names(topGroup);
    const k = Math.ceil(all.length / 2);
    topLabel = all.slice(0, k).join(" · ");
    bottomLabel = all.slice(k).join(" · ");
  }

  return {
    cage,
    rect: { x, y, w: s, h: s },
    merged,
    halves: [
      { cube: topCube, level: "top", rect: topRect, outerEdge: topEdge, group: topGroup, label: topLabel },
      { cube: bottomCube, level: "bottom", rect: bottomRect, outerEdge: bottomEdge, group: bottomGroup, label: bottomLabel }
    ]
  };
}

/** Doors are a 30 in square with the door line on one edge: 0 right, 90 bottom, 180 left, 270 top. */
export function layoutDoor(door: Door): DoorLayout {
  const s = DOOR_SIZE_IN;
  const { x_in: x, y_in: y } = door;
  const o = door.orientation_deg ?? 0;
  const q = s / 2;
  let line: DoorLayout["line"];
  let inside: RectIn;
  let outside: RectIn;
  let label: DoorLayout["label"];
  const gap = 4;
  const text = door.label?.trim();

  if (o === 90) {
    line = { x1: x, y1: y + s, x2: x + s, y2: y + s };
    inside = { x, y: y + s - q, w: s, h: q };
    outside = { x, y: y + s, w: s, h: q };
    if (text) label = { text, x: x + s / 2, y: y + s + gap + 3, rotate: 0, anchor: "middle" };
  } else if (o === 180) {
    line = { x1: x, y1: y, x2: x, y2: y + s };
    inside = { x, y, w: q, h: s };
    outside = { x: x - q, y, w: q, h: s };
    if (text) label = { text, x: x - gap - 1, y: y + s / 2, rotate: -90, anchor: "middle" };
  } else if (o === 270) {
    line = { x1: x, y1: y, x2: x + s, y2: y };
    inside = { x, y, w: s, h: q };
    outside = { x, y: y - q, w: s, h: q };
    if (text) label = { text, x: x + s / 2, y: y - gap, rotate: 0, anchor: "middle" };
  } else {
    line = { x1: x + s, y1: y, x2: x + s, y2: y + s };
    inside = { x: x + s - q, y, w: q, h: s };
    outside = { x: x + s, y, w: q, h: s };
    if (text) label = { text, x: x + s + gap + 1, y: y + s / 2, rotate: 90, anchor: "middle" };
  }

  return {
    door,
    footprint: { x, y, w: s, h: s },
    line,
    label,
    sides: [
      { side: "inside", rect: inside },
      { side: "outside", rect: outside }
    ]
  };
}

// ----- room outline (rectilinear polygon) -----

export function pointInPolygon(points: OutlinePoint[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    if (a.y_in > y !== b.y_in > y && x < ((b.x_in - a.x_in) * (y - a.y_in)) / (b.y_in - a.y_in) + a.x_in) inside = !inside;
  }
  return inside;
}

/** True when the rectangle lies inside the room outline (no wall crosses it). */
export function rectInsideOutline(points: OutlinePoint[], r: RectIn): boolean {
  const e = 0.001;
  const corners: [number, number][] = [
    [r.x + e, r.y + e],
    [r.x + r.w - e, r.y + e],
    [r.x + r.w - e, r.y + r.h - e],
    [r.x + e, r.y + r.h - e]
  ];
  if (!corners.every(([cx, cy]) => pointInPolygon(points, cx, cy))) return false;
  // A notch can poke into the rectangle without covering a corner: reject any wall that passes through its interior.
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (a.y_in === b.y_in) {
      const [x1, x2] = [Math.min(a.x_in, b.x_in), Math.max(a.x_in, b.x_in)];
      if (a.y_in > r.y + e && a.y_in < r.y + r.h - e && x2 > r.x + e && x1 < r.x + r.w - e) return false;
    } else {
      const [y1, y2] = [Math.min(a.y_in, b.y_in), Math.max(a.y_in, b.y_in)];
      if (a.x_in > r.x + e && a.x_in < r.x + r.w - e && y2 > r.y + e && y1 < r.y + r.h - e) return false;
    }
  }
  return true;
}

/** Drops repeated corners and corners in the middle of a straight wall. */
export function cleanOutline(points: OutlinePoint[]): OutlinePoint[] {
  let pts = points.filter((p, i) => {
    const q = points[(i + 1) % points.length];
    return !(p.x_in === q.x_in && p.y_in === q.y_in);
  });
  let changed = true;
  while (changed && pts.length > 4) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      if ((a.x_in === b.x_in && b.x_in === c.x_in) || (a.y_in === b.y_in && b.y_in === c.y_in)) {
        pts = pts.filter((_, j) => j !== i);
        changed = true;
        break;
      }
    }
  }
  return pts;
}

/** Moves wall i (from corner i to i+1) to a new x (vertical wall) or y (horizontal wall). */
export function moveWall(points: OutlinePoint[], wall: number, value: number): OutlinePoint[] {
  const next = (wall + 1) % points.length;
  const horizontal = points[wall].y_in === points[next].y_in;
  return points.map((p, i) => (i === wall || i === next ? (horizontal ? { ...p, y_in: value } : { ...p, x_in: value }) : p));
}

/** Adds a 15 in notch in the middle third of wall i, pointing into the room. Returns the new outline and the notch's wall index. */
export function addNotch(points: OutlinePoint[], wall: number, grid: number): { outline: OutlinePoint[]; wall: number } {
  const a = points[wall];
  const b = points[(wall + 1) % points.length];
  const snap = (v: number) => Math.round(v / grid) * grid;
  const depth = 15;
  let notch: OutlinePoint[];
  if (a.y_in === b.y_in) {
    const x1 = snap(a.x_in + (b.x_in - a.x_in) / 3);
    const x2 = snap(a.x_in + ((b.x_in - a.x_in) * 2) / 3);
    const dy = pointInPolygon(points, (x1 + x2) / 2, a.y_in + 0.5) ? depth : -depth;
    notch = [
      { x_in: x1, y_in: a.y_in },
      { x_in: x1, y_in: a.y_in + dy },
      { x_in: x2, y_in: a.y_in + dy },
      { x_in: x2, y_in: a.y_in }
    ];
  } else {
    const y1 = snap(a.y_in + (b.y_in - a.y_in) / 3);
    const y2 = snap(a.y_in + ((b.y_in - a.y_in) * 2) / 3);
    const dx = pointInPolygon(points, a.x_in + 0.5, (y1 + y2) / 2) ? depth : -depth;
    notch = [
      { x_in: a.x_in, y_in: y1 },
      { x_in: a.x_in + dx, y_in: y1 },
      { x_in: a.x_in + dx, y_in: y2 },
      { x_in: a.x_in, y_in: y2 }
    ];
  }
  return { outline: [...points.slice(0, wall + 1), ...notch, ...points.slice(wall + 1)], wall: wall + 2 };
}

export function roomExtent(room: Room): { w: number; h: number } {
  return {
    w: Math.max(room.width_in, ...room.outline.map((p) => p.x_in)),
    h: Math.max(room.depth_in, ...room.outline.map((p) => p.y_in))
  };
}

/** Splits a label into at most two lines that fit a box of the given width (approximate glyph widths). */
export function wrapLabel(text: string, widthIn: number, fontIn: number): string[] {
  if (!text) return [];
  const maxChars = Math.max(4, Math.floor(widthIn / (fontIn * 0.56)));
  if (text.length <= maxChars) return [text];
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  if (lines.length > 2) {
    const second = lines.slice(1).join(" ");
    return [lines[0], second.length > maxChars ? `${second.slice(0, maxChars - 1)}…` : second];
  }
  return lines.map((l) => (l.length > maxChars ? `${l.slice(0, maxChars - 1)}…` : l));
}
