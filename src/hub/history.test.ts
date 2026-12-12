import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseLog, readHistory } from "./history.js";

function repo(): string {
  const root = mkdtempSync(join(tmpdir(), "nervo-history-"));
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args],
      {
        cwd: root,
        stdio: "pipe",
      },
    );
  git("init", "-q", "-b", "main");
  writeFileSync(join(root, "a.txt"), "1");
  git("add", ".");
  git("commit", "-q", "-m", "feat: first");
  git("checkout", "-q", "-b", "feat/two");
  writeFileSync(join(root, "b.txt"), "2");
  git("add", ".");
  git("commit", "-q", "-m", "feat: two");
  git("checkout", "-q", "main");
  git("merge", "-q", "--no-ff", "feat/two", "-m", "Merge pull request #7 from someone/feat/two");
  git("revert", "--no-edit", "HEAD", "-m", "1");
  return root;
}

describe("history", () => {
  it("reads first-parent history with merged PRs and reverts marked", async () => {
    const h = await readHistory(repo());
    expect(h.available).toBe(true);
    expect(h.head).toBe("main");
    expect(h.commits.map((c) => c.subject)).toEqual([
      expect.stringMatching(/^Revert "Merge pull request #7/),
      "Merge pull request #7 from someone/feat/two",
      "feat: first",
    ]);
    const merge = h.commits[1];
    expect(merge).toMatchObject({ pr: 7, branch: "feat/two", kind: "merge" });
    expect(merge?.parents).toHaveLength(2);
    expect(h.commits[0]?.kind).toBe("revert");
    expect(Date.parse(h.commits[2]?.ts ?? "")).not.toBeNaN();
  });

  it("says why when the folder is not a repository", async () => {
    const h = await readHistory(mkdtempSync(join(tmpdir(), "nervo-nogit-")));
    expect(h).toMatchObject({ available: false, commits: [] });
    expect(h.reason).toMatch(/not a git repository/);
  });

  it("parses subjects with the field separator only between fields", () => {
    const [c] = parseLog(
      "abc\x1fp1 p2\x1f2026-12-12T00:00:00+05:30\x1fMerge pull request #61 from x/feat/app-shell-v3\n",
    );
    expect(c).toMatchObject({
      sha: "abc",
      parents: ["p1", "p2"],
      pr: 61,
      branch: "feat/app-shell-v3",
    });
  });
});
