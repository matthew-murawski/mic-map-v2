import type { FileSystem } from "./fs";

/** In-memory files for running the UI in a plain browser (npm run dev). Text files persist in localStorage. */
export class BrowserFileSystem implements FileSystem {
  readonly kind = "browser" as const;
  private files = new Map<string, string>();
  private static KEY = "mic-map-browser-files";

  constructor() {
    try {
      const saved = localStorage.getItem(BrowserFileSystem.KEY);
      if (saved) this.files = new Map(Object.entries(JSON.parse(saved) as Record<string, string>));
    } catch {
      this.files = new Map();
    }
  }

  private persist() {
    try {
      const text: Record<string, string> = {};
      for (const [k, v] of this.files) if (!v.startsWith("data:")) text[k] = v;
      localStorage.setItem(BrowserFileSystem.KEY, JSON.stringify(text));
    } catch {
      // storage full: keep working in memory
    }
  }

  async readText(path: string) {
    return this.files.get(path) ?? null;
  }

  async writeText(path: string, contents: string) {
    this.files.set(path, contents);
    this.persist();
  }

  async writeBytes(path: string, bytes: Uint8Array) {
    this.files.set(path, `data:${bytes.length}`);
  }

  async listDir(path: string) {
    const prefix = `${path.replace(/\/+$/, "")}/`;
    const entries = new Map<string, boolean>();
    for (const key of this.files.keys()) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      const [name, ...more] = rest.split("/");
      entries.set(name, more.length > 0 || entries.get(name) === true);
    }
    return [...entries].map(([name, isDir]) => ({ name, isDir }));
  }

  async openFolder() {}

  async pickFolder() {
    return "browser-data";
  }
}
