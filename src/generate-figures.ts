import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { renderAllFigures } from "./figures.js";
import { assertSafeFilePath } from "./sanitize.js";

function parseOutDir(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out" && argv[i + 1]) {
      return argv[i + 1]!;
    }
  }
  return "docs/figures";
}

function main(): void {
  const outArg = parseOutDir(process.argv.slice(2));
  assertSafeFilePath(outArg);
  const outDir = resolve(outArg);
  mkdirSync(outDir, { recursive: true });

  const figures = renderAllFigures();
  for (const fig of figures) {
    assertSafeFilePath(fig.filename);
    const fullPath = join(outDir, fig.filename);
    writeFileSync(fullPath, fig.svg, "utf8");
    console.log(`Generated ${fullPath} (${fig.svg.length} bytes)`);
  }
}

main();
