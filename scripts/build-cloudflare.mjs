import { mkdir, readdir, copyFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, ".cloudflare", "assets");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const name of await readdir(root)) {
  if (name.endsWith(".html")) await copyFile(join(root, name), join(output, name));
}
await copyFile(join(output, "ctrb_web_editor_v5.html"), join(output, "index.html"));
console.log("CTRBooster v5 and browser editor pages staged for Cloudflare");
