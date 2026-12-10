import { forwardRef, type ReactNode } from "react";

import type { Day } from "../domain/day";
import { CHIP_H, CHIP_W, layoutDay, roomExtent, wrapLabel, type HalfLayout } from "../domain/layout";
import { isParabolicMicLabel } from "../domain/model";

export type Mode = "mics" | "animals" | "layout";
export type Selection =
  | { kind: "cube"; id: string }
  | { kind: "cage"; id: string }
  | { kind: "door"; id: string }
  | { kind: "wall"; index: number }
  | { kind: "wired"; id: string }
  | null;

export interface MapSvgProps {
  day: Day;
  mode: Mode | "export";
  selection?: Selection;
  /** Cubes of the selected group, highlighted in Animals mode. */
  groupCubes?: string[];
  title?: string;
  width?: number;
  height?: number;
}

export const PAD_IN = 14;
const INK = "#18181B";
const MUTED = "#71717A";
const ACCENT = "#2563EB";
const PALETTE = ["#DCE6F5", "#F5E1D3", "#E0EDD6", "#ECE0F2", "#F3E8C4", "#D5ECEA", "#F3D9DD", "#E7E3DA", "#DDE3F0", "#EFE6D8"];

export function groupColor(groupId: string, index: number): string {
  const n = Number(/\d+$/.exec(groupId)?.[0]);
  return PALETTE[(Number.isFinite(n) ? n : index) % PALETTE.length];
}

export const MapSvg = forwardRef<SVGSVGElement, MapSvgProps>(function MapSvg(
  { day, mode, selection = null, groupCubes = [], title, width, height },
  ref
) {
  const { cages, chips, doors, bridges } = layoutDay(day);
  const extent = roomExtent(day.room);
  const top = title ? PAD_IN + 8 : PAD_IN;
  const viewBox = `${-PAD_IN} ${-top} ${extent.w + PAD_IN * 2} ${extent.h + top + PAD_IN}`;
  const layout = mode === "layout";
  const interactive = mode !== "export";
  const groupIndex = new Map(day.animal_config.groups.map((g, i) => [g.id, i]));
  const points = day.room.outline.map((p) => `${p.x_in},${p.y_in}`).join(" ");

  const halfFill = (h: HalfLayout) => (layout ? "#F4F4F2" : h.group ? groupColor(h.group.id, groupIndex.get(h.group.id) ?? 0) : "#FFFFFF");

  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      width={width}
      height={height}
      preserveAspectRatio="xMidYMid meet"
      style={{ display: "block", width: width ? undefined : "100%", height: height ? undefined : "100%", fontFamily: "Inter, 'Segoe UI', system-ui, sans-serif" }}
      data-drop={interactive ? "floor" : undefined}
    >
      {mode === "export" ? <rect x={-PAD_IN} y={-top} width={extent.w + PAD_IN * 2} height={extent.h + top + PAD_IN} fill="#FFFFFF" /> : null}
      {title ? (
        <text x={0} y={-top + 7} fontSize={4} fontWeight={600} fill={INK}>
          {title}
        </text>
      ) : null}

      {layout ? (
        <>
          <defs>
            <pattern id="dots" width={day.room.grid_in} height={day.room.grid_in} patternUnits="userSpaceOnUse">
              <circle cx={0} cy={0} r={0.35} fill="#D4D4D8" />
            </pattern>
          </defs>
          <rect x={0} y={0} width={extent.w} height={extent.h} fill="url(#dots)" />
        </>
      ) : null}

      <polygon
        points={points}
        fill="#FFFFFF"
        fillOpacity={layout ? 0.6 : 1}
        stroke={layout ? "#A1A1AA" : "#D4D4D2"}
        strokeWidth={0.6}
        strokeLinejoin="round"
        data-drop={interactive ? "floor" : undefined}
      />

      {doors.map((d) => {
        const selected = selection?.kind === "door" && selection.id === d.door.id;
        return (
          <g key={d.door.id} data-drag={layout ? `door:${d.door.id}` : undefined} data-click={layout ? `door:${d.door.id}` : undefined} style={layout ? { cursor: "grab" } : undefined}>
            {layout ? (
              <rect
                x={d.footprint.x}
                y={d.footprint.y}
                width={d.footprint.w}
                height={d.footprint.h}
                fill={selected ? "rgba(37,99,235,.08)" : "rgba(24,24,27,.03)"}
                stroke={selected ? ACCENT : "#C4C4C0"}
                strokeWidth={0.4}
                strokeDasharray="1.5 1.5"
              />
            ) : null}
            <line {...d.line} stroke={INK} strokeWidth={1.4} strokeLinecap="round" />
            {d.label ? (
              <text
                x={d.label.x}
                y={d.label.y}
                fontSize={2.8}
                fontWeight={500}
                fill={MUTED}
                textAnchor="middle"
                dominantBaseline="middle"
                transform={d.label.rotate ? `rotate(${d.label.rotate} ${d.label.x} ${d.label.y})` : undefined}
              >
                {d.label.text}
              </text>
            ) : null}
            {mode === "mics"
              ? d.sides.map((s) => (
                  <rect
                    key={s.side}
                    x={s.rect.x}
                    y={s.rect.y}
                    width={s.rect.w}
                    height={s.rect.h}
                    fill="transparent"
                    data-drop={`door:${d.door.id}:${s.side}`}
                  />
                ))
              : null}
          </g>
        );
      })}

      {cages.map((c) => {
        const cageSelected = selection?.kind === "cage" && selection.id === c.cage.id;
        return (
          <g
            key={c.cage.id}
            data-drag={layout ? `cage:${c.cage.id}` : undefined}
            data-click={layout ? `cage:${c.cage.id}` : undefined}
            style={layout ? { cursor: "grab" } : undefined}
          >
            {c.halves.map((h) => {
              const lines = layout ? [] : wrapLabel(h.label, h.rect.w - 2, 2.7);
              const cx = h.rect.x + h.rect.w / 2;
              const cy = h.rect.y + h.rect.h / 2;
              const highlighted = mode === "animals" && (groupCubes.includes(h.cube) || (selection?.kind === "cube" && selection.id === h.cube));
              return (
                <g key={h.cube}>
                  <rect
                    x={h.rect.x}
                    y={h.rect.y}
                    width={h.rect.w}
                    height={h.rect.h}
                    fill={halfFill(h)}
                    data-drop={interactive && !layout ? `cube:${h.cube}` : undefined}
                    data-click={interactive && !layout ? `cube:${h.cube}` : undefined}
                    style={interactive && !layout ? { cursor: "pointer" } : undefined}
                  />
                  {lines.map((line, i) => (
                    <text
                      key={i}
                      x={cx}
                      y={cy + (i - (lines.length - 1) / 2) * 3.2}
                      fontSize={2.7}
                      fill="#3F3F46"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      pointerEvents="none"
                    >
                      {line}
                    </text>
                  ))}
                  {highlighted ? (
                    <rect
                      x={h.rect.x + 0.4}
                      y={h.rect.y + 0.4}
                      width={h.rect.w - 0.8}
                      height={h.rect.h - 0.8}
                      fill="none"
                      stroke={ACCENT}
                      strokeWidth={0.8}
                      pointerEvents="none"
                    />
                  ) : null}
                </g>
              );
            })}
            {!c.merged ? <Divider h={c.halves[0]} /> : null}
            <rect
              x={c.rect.x}
              y={c.rect.y}
              width={c.rect.w}
              height={c.rect.h}
              fill="none"
              stroke={cageSelected ? ACCENT : layout ? "#B4B4B0" : "rgba(24,24,27,.16)"}
              strokeWidth={cageSelected ? 0.9 : 0.35}
              rx={0.6}
              pointerEvents="none"
            />
          </g>
        );
      })}

      {!layout
        ? bridges.map((b, i) => {
            const fill = groupColor(b.group.id, groupIndex.get(b.group.id) ?? 0);
            const highlighted = mode === "animals" && b.group.cubes.some((c) => groupCubes.includes(c));
            const { x, y, w, h } = b.rect;
            return (
              <g key={`bridge-${i}`} pointerEvents="none">
                <rect x={x} y={y} width={w} height={h} fill={fill} />
                <line x1={x} y1={y} x2={x + w} y2={y} stroke={highlighted ? ACCENT : "rgba(24,24,27,.16)"} strokeWidth={highlighted ? 0.8 : 0.35} />
                <line x1={x} y1={y + h} x2={x + w} y2={y + h} stroke={highlighted ? ACCENT : "rgba(24,24,27,.16)"} strokeWidth={highlighted ? 0.8 : 0.35} />
              </g>
            );
          })
        : null}

      {mode !== "layout"
        ? day.mic_config.wired_mics.map((w) => {
            const selected = selection?.kind === "wired" && selection.id === w.mic;
            return (
              <g
                key={w.mic}
                transform={`translate(${w.x_in} ${w.y_in})`}
                data-drag={interactive ? `wired:${w.mic}` : undefined}
                data-click={interactive ? `wired:${w.mic}` : undefined}
                style={interactive ? { cursor: "grab" } : undefined}
              >
                <circle r={5} fill="transparent" />
                {isParabolicMicLabel(w.mic) ? (
                  <path
                    d="M -3.6 -1.4 A 5.2 5.2 0 0 1 3.6 -1.4"
                    transform={`rotate(${w.orientation_deg ?? 0})`}
                    fill="none"
                    stroke={ACCENT}
                    strokeWidth={0.9}
                    strokeLinecap="round"
                  />
                ) : null}
                <circle r={1.4} fill={ACCENT} stroke={selected ? INK : "none"} strokeWidth={0.5} />
                <text y={-4.6} fontSize={2.3} fontWeight={600} fill="#52525B" textAnchor="middle">
                  {w.mic}
                </text>
                {w.elevation && w.elevation !== "top" ? (
                  <text y={6.2} fontSize={1.9} fill={MUTED} textAnchor="middle">
                    {w.elevation === "middle" ? "mid" : "low"}
                  </text>
                ) : null}
              </g>
            );
          })
        : null}

      {mode !== "layout"
        ? chips.map((chip) => <Chip key={chip.mic} x={chip.x} y={chip.y} mic={chip.mic} draggable={interactive} />)
        : null}

      {layout && interactive ? <WallHandles day={day} selection={selection} /> : null}
    </svg>
  );
});

function Divider({ h }: { h: HalfLayout }): ReactNode {
  const r = h.rect;
  const line =
    h.outerEdge === "top"
      ? { x1: r.x, y1: r.y + r.h, x2: r.x + r.w, y2: r.y + r.h }
      : h.outerEdge === "right"
        ? { x1: r.x, y1: r.y, x2: r.x, y2: r.y + r.h }
        : { x1: r.x + r.w, y1: r.y, x2: r.x + r.w, y2: r.y + r.h };
  return <line {...line} stroke="rgba(24,24,27,.10)" strokeWidth={0.3} pointerEvents="none" />;
}

function Chip({ x, y, mic, draggable }: { x: number; y: number; mic: string; draggable: boolean }) {
  return (
    <g
      transform={`translate(${x} ${y})`}
      data-drag={draggable ? `lk:${mic}` : undefined}
      data-click={draggable ? `chip:${mic}` : undefined}
      style={draggable ? { cursor: "grab" } : undefined}
    >
      <rect x={-CHIP_W / 2} y={-CHIP_H / 2} width={CHIP_W} height={CHIP_H} rx={CHIP_H / 2} fill={INK} stroke="#FFFFFF" strokeWidth={0.6} />
      <text fontSize={2.7} fontWeight={600} fill="#FFFFFF" textAnchor="middle" dominantBaseline="central" pointerEvents="none">
        {mic}
      </text>
    </g>
  );
}

function WallHandles({ day, selection }: { day: Day; selection: Selection }) {
  const pts = day.room.outline;
  return (
    <g>
      {pts.map((a, i) => {
        const b = pts[(i + 1) % pts.length];
        const horizontal = a.y_in === b.y_in;
        const length = Math.abs(horizontal ? b.x_in - a.x_in : b.y_in - a.y_in);
        if (length < 6) return null;
        const mx = (a.x_in + b.x_in) / 2;
        const my = (a.y_in + b.y_in) / 2;
        const selected = selection?.kind === "wall" && selection.index === i;
        const w = horizontal ? 10 : 2.4;
        const h = horizontal ? 2.4 : 10;
        return (
          <g key={i} data-drag={`wall:${i}`} data-click={`wall:${i}`} style={{ cursor: horizontal ? "ns-resize" : "ew-resize" }}>
            <rect x={mx - w / 2 - 2} y={my - h / 2 - 2} width={w + 4} height={h + 4} fill="transparent" />
            <rect x={mx - w / 2} y={my - h / 2} width={w} height={h} rx={1.2} fill={selected ? ACCENT : "#FFFFFF"} stroke={ACCENT} strokeWidth={0.5} />
          </g>
        );
      })}
    </g>
  );
}
