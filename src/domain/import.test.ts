import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { planImport, runImport } from "../app/importLegacy";
import { DataStore } from "../storage/dataStore";
import type { FileSystem } from "../storage/fs";

class MemoryFs implements FileSystem {
  readonly kind = "browser" as const;
  files = new Map<string, string>();
  async readText(p: string) { return this.files.get(p) ?? null; }
  async writeText(p: string, c: string) { this.files.set(p, c); }
  async writeBytes(p: string) { this.files.set(p, "png"); }
  async listDir(path: string) {
    const prefix = `${path}/`;
    const out = new Map<string, boolean>();
    for (const k of this.files.keys()) if (k.startsWith(prefix)) { const [n, ...rest] = k.slice(prefix.length).split("/"); out.set(n, rest.length > 0 || !!out.get(n)); }
    return [...out].map(([name, isDir]) => ({ name, isDir }));
  }
  async openFolder() {}
  async pickFolder() { return null; }
}

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

describe("importing v1 data", () => {
  it("turns each old mic map into a day folder and flags same-day duplicates", async () => {
    const fs = new MemoryFs();
    fs.files.set("old/data/mic_configs/2026-07-15_mic_map.json", fixture("2026-07-15_mic_map.json"));
    fs.files.set("old/data/mic_configs/2026_07_15_mic_map.json", fixture("2026-07-15_mic_map.json"));
    fs.files.set("old/data/mic_configs/2026_07_16_mic_map.json", fixture("2026_07_16_mic_map.json"));
    fs.files.set("old/data/room_configs/room_config_4056.json", fixture("room_config_4056.json"));
    const store = new DataStore(fs, "MicMapData");

    const plan = await planImport(fs, "old", store);
    const july15 = plan.items.find((i) => i.date === "2026-07-15")!;
    assert.equal(july15.candidates.length, 2);
    assert.deepEqual(plan.items.map((i) => `${i.room}/${i.date}`), ["4055/2026-07-15", "4055/2026-07-16"]);

    const written = await runImport(plan, { "4055/2026-07-15": 1 }, store);
    assert.equal(written, 2);
    assert.deepEqual(await store.listRooms(), ["4055"]);
    assert.deepEqual(await store.listDays("4055"), ["2026-07-15", "2026-07-16"]);
    const day = await store.readDay("4055", "2026-07-16");
    assert.equal(day?.room.name, "4055");
    assert.ok(fs.files.get("MicMapData/master_mic_map.csv")?.startsWith("date,room,mic"));

    // running it again leaves existing days alone
    const again = await planImport(fs, "old", store);
    assert.ok(again.items.every((i) => i.exists));
  });
});
