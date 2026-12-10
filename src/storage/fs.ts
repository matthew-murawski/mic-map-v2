/** The few file operations the app needs. The desktop build uses Rust commands; the browser dev build keeps files in memory. */
export interface FileSystem {
  readonly kind: "desktop" | "browser";
  readText(path: string): Promise<string | null>;
  writeText(path: string, contents: string): Promise<void>;
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  listDir(path: string): Promise<{ name: string; isDir: boolean }[]>;
  openFolder(path: string): Promise<void>;
  pickFolder(title: string): Promise<string | null>;
}

export function joinPath(...parts: string[]): string {
  return parts
    .filter((p) => p !== "")
    .map((p, i) => (i === 0 ? p.replace(/[\\/]+$/, "") : p.replace(/^[\\/]+|[\\/]+$/g, "")))
    .join("/");
}

export function isDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function createFileSystem(): Promise<FileSystem> {
  if (isDesktop()) {
    const { desktopFileSystem } = await import("./desktopFs");
    return desktopFileSystem;
  }
  const { BrowserFileSystem } = await import("./browserFs");
  return new BrowserFileSystem();
}
