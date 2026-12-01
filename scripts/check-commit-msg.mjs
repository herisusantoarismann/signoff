// Enforces Conventional Commits (docs/CODING_RULES.md §6): `<type>(<scope>)?: <summary>`.
// Runs as the husky commit-msg hook; no extra dependency needed.
import { readFileSync } from "node:fs";

const PATTERN =
  /^(feat|fix|perf|refactor|test|docs|chore|build|ci|style|revert)(\([a-z0-9-]+\))?!?: .{1,100}$/;

const file = process.argv[2];
const firstLine = readFileSync(file, "utf8").split("\n")[0].trim();

// Messages git writes itself (merges, reverts, rebase fixups) are fine as they are.
if (/^(Merge|Revert|fixup!|squash!)/.test(firstLine)) process.exit(0);

if (!PATTERN.test(firstLine)) {
  console.error(
    [
      "✖ Commit message tidak sesuai Conventional Commits:",
      `  "${firstLine}"`,
      "",
      "  Format: <type>(<scope>): <ringkasan imperatif, bahasa Inggris>",
      "  Type:   feat, fix, perf, refactor, test, docs, chore, build, ci, style, revert",
      "  Contoh: fix(api): reject pins on older versions",
    ].join("\n")
  );
  process.exit(1);
}
