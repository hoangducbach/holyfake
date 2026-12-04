/**
 * Regenerates src/generated from the program IDL. Run with `pnpm --filter @holyfake/client generate`.
 * The output is committed and never edited by hand: change the program, rebuild the IDL, rerun this.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type AnchorIdl, rootNodeFromAnchor } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";
import { createFromRoot } from "codama";

const packageFolder = join(dirname(fileURLToPath(import.meta.url)), "..");
const idlPath = join(packageFolder, "../../programs/idl/holyfake.json");
const idl = JSON.parse(readFileSync(idlPath, "utf8")) as AnchorIdl;

const codama = createFromRoot(rootNodeFromAnchor(idl));
await codama.accept(
  renderVisitor(packageFolder, {
    generatedFolder: "src/generated",
    deleteFolderBeforeRendering: true,
    syncPackageJson: false,
    kitImportStrategy: "rootOnly",
    erasableSyntax: true,
  }),
);
console.log(`generated ${join(packageFolder, "src/generated")} from ${idlPath}`);
