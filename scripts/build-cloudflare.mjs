import { mkdir, readdir, copyFile, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const output = new URL("../.cloudflare/assets/", import.meta.url);
const entry = await readFile(new URL("../ctrb_web_editor_v5.html", import.meta.url));
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const name of await readdir(root)) {
  if (name.endsWith(".html")) await copyFile(new URL("../" + name, import.meta.url), new URL(name, output));
}
await writeFile(new URL("index.html", output), entry);
console.log("CTRBooster v5 and browser editor pages staged for Cloudflare");
