// Sprawdza, że zbudowana aplikacja działa w podkatalogu (np. GitHub Pages: /AI-gra-planszowa/):
// żadnych ścieżek od korzenia domeny w HTML, manifeście, Service Workerze i importach modułów.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const dist = join(new URL("..", import.meta.url).pathname, "dist");
const problems = [];
const check = (file, re, what) => {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(re)) problems.push(`${relative(dist, file)}: ${what}: ${m[0].slice(0, 80)}`);
};

check(join(dist, "index.html"), /\b(?:href|src)="\/(?!\/)[^"]*"/g, "ścieżka od korzenia");
const manifest = JSON.parse(readFileSync(join(dist, "manifest.webmanifest"), "utf8"));
for (const k of ["start_url", "scope"]) if (String(manifest[k]).startsWith("/")) problems.push(`manifest.webmanifest: ${k} = ${manifest[k]}`);
for (const icon of manifest.icons ?? []) if (String(icon.src).startsWith("/")) problems.push(`manifest.webmanifest: ikona ${icon.src}`);
const sw = readFileSync(join(dist, "sw.js"), "utf8");
const build = JSON.parse(/const BUILD = (\{.*?\});/.exec(sw)?.[1] ?? "null");
if (!build) problems.push("sw.js: brak listy plików (BUILD)");
else for (const f of build.files) if (!f.startsWith("./")) problems.push(`sw.js: plik spoza katalogu aplikacji: ${f}`);

const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
for (const f of walk(join(dist, "js")).filter((f) => f.endsWith(".js"))) {
  check(f, /\bfrom\s+["']\/[^"']*["']|\bimport\(\s*["']\/[^"']*["']/g, "import od korzenia");
  check(f, /\bfrom\s+["'][^"']*\.ts["']/g, "import pliku .ts");
  check(f, /register\(\s*["']\/[^"']*["']/g, "rejestracja SW od korzenia");
}

if (problems.length) {
  console.error("Ścieżki nie pozwolą uruchomić aplikacji w podkatalogu:\n" + problems.map((p) => " - " + p).join("\n"));
  process.exit(1);
}
console.log(`Ścieżki względne: OK (${build.files.length} plików w precache).`);
