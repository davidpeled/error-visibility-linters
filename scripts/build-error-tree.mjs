// Builds the error tree page from tools/error-tree/ and writes one copy into each package.
//
//   node scripts/build-error-tree.mjs           write the copies
//   node scripts/build-error-tree.mjs --check   fail when a copy is stale (CI)
//
// The page is one self-contained HTML file: `erv-tree` of each language replaces the data marker with its
// graph. The copies are generated; edit tools/error-tree/ and run `npm run build:error-tree`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const source = (name) => readFileSync(path.join(root, "tools/error-tree", name), "utf8").trimEnd();

const COPIES = [
  "packages/eslint-plugin/assets/error-tree.html",
  "packages/python-plugin/src/flake8_error_visibility/error_tree.html",
  "packages/csharp-analyzers/src/ErrorVisibility.Tree/error-tree.html",
];

const model = source("model.js").replace(/^export /gm, "");
const script = `"use strict";\n${model}\n${source("view.js")}`;
if (/<\/script/i.test(script))
  throw new Error("tools/error-tree: a closing script tag in the page");

// Functions as replacements, so `$` in the sources is not read as a replacement pattern.
const page = `${source("template.src.html")
  .replace("/*TREE_CSS*/", () => source("style.css"))
  .replace("/*TREE_JS*/", () => script)}\n`;
if (page.split("/*TREE_DATA*/").length !== 2) {
  throw new Error("tools/error-tree: the page needs exactly one /*TREE_DATA*/ marker");
}

const check = process.argv.includes("--check");
const stale = COPIES.filter(
  (file) =>
    !existsSync(path.join(root, file)) || readFileSync(path.join(root, file), "utf8") !== page,
);
if (check && stale.length > 0) {
  stale.forEach((file) => console.error(`✗ ${file} is stale. Run \`npm run build:error-tree\`.`));
  process.exit(1);
}
if (!check) {
  for (const file of stale) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), page);
  }
}
console.log(`✓ error tree page: ${COPIES.length} copies up to date (${page.length} bytes)`);
