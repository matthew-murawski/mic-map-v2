import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

import type { FileSystem } from "./fs";

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

export const desktopFileSystem: FileSystem = {
  kind: "desktop",
  readText: (path) => invoke<string | null>("read_text", { path }),
  writeText: (path, contents) => invoke("write_text", { path, contents }),
  writeBytes: (path, bytes) => invoke("write_base64", { path, data: toBase64(bytes) }),
  listDir: (path) => invoke<{ name: string; isDir: boolean }[]>("list_dir", { path }),
  openFolder: (path) => invoke("open_folder", { path }),
  pickFolder: async (title) => {
    const picked = await open({ directory: true, multiple: false, title });
    return typeof picked === "string" ? picked : null;
  }
};
