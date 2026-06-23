import { copyFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const files = [
  ["build/shared/splitcap-core.js", "shared/splitcap-core.js"],
  ["build/web/app.js", "web/app.js"]
];

for (const [from, to] of files) {
  const target = resolve(to);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(resolve(from), target);
}
