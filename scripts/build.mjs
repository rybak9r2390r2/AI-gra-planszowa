// Budowanie bez zależności: tsc (globalny lub z node_modules) + kopiowanie plików statycznych
// + wstrzyknięcie listy plików i hasha wersji do Service Workera.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const dist = join(root, "dist");
const localTsc = join(root, "node_modules", ".bin", "tsc");
const tsc = existsSync(localTsc) ? localTsc : "tsc";

rmSync(dist, { recursive: true, force: true });
for (const cfg of ["tsconfig.build.json", "tsconfig.sw.json"]) {
  execFileSync(tsc, ["-p", join(root, cfg)], { stdio: "inherit" });
}
cpSync(join(root, "public"), dist, { recursive: true });

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
};
walk(dist);

const swPath = join(dist, "sw.js");
const precache = files
  .filter((p) => p !== swPath)
  .map((p) => "./" + relative(dist, p).split(sep).join("/"))
  .sort();
const hash = createHash("sha256");
for (const f of precache) hash.update(f).update(readFileSync(join(dist, f)));
const version = hash.digest("hex").slice(0, 12);

const sw = readFileSync(swPath, "utf8");
const token = '"__BUILD_MANIFEST__"';
if (sw.split(token).length !== 2) throw new Error("Znacznik __BUILD_MANIFEST__ musi wystąpić w sw.js dokładnie raz");
writeFileSync(swPath, sw.replace(token, JSON.stringify({ version, files: ["./", ...precache] })));
console.log(`dist/ gotowe: ${precache.length} plików, wersja ${version}`);
