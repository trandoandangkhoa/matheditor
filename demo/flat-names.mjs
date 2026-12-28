// Built on Windows, Next.js 16.5 writes "__next.a/b/__PAGE__.txt" where the browser asks for "__next.a.b.__PAGE__.txt"
// (pages then load without being fetched ahead). Puts the files where they are asked for; on Linux there is nothing to do.
import { existsSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("./out", import.meta.url));
const folders = readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((f) => f.isDirectory() && f.name.startsWith("__next.")).map((f) => join(f.parentPath, f.name));
for (const folder of folders) {
  for (const file of readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())) {
    const from = join(file.parentPath, file.name), to = join(dirname(folder), relative(dirname(folder), from).split(sep).join("."));
    if (existsSync(to)) throw new Error(`${to} is already there`);
    renameSync(from, to);
  }
  rmSync(folder, { recursive: true });
}
