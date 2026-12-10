import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { formatDayLabel, type Day } from "../domain/day";
import { roomExtent } from "../domain/layout";
import { MapSvg, PAD_IN } from "./MapSvg";

/** Renders the day's map (as in Mics mode, with room and date in the corner) to PNG bytes. */
export async function renderDayPng(day: Day, roomName: string, date: string, pxPerIn = 6): Promise<Uint8Array> {
  const extent = roomExtent(day.room);
  const width = Math.round((extent.w + PAD_IN * 2) * pxPerIn);
  const height = Math.round((extent.h + PAD_IN * 2 + 8) * pxPerIn);
  const svg = renderToStaticMarkup(
    createElement(MapSvg, { day, mode: "export", title: `${roomName} · ${formatDayLabel(date)}`, width, height })
  );
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available.");
    ctx.drawImage(image, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Could not encode the map image.");
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
