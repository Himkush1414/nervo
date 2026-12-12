import { execFile } from "node:child_process";
import type { ServerResponse } from "node:http";
import type { ApiRoute } from "../ui/server.js";

/**
 * The project's real git history, read-only, for the Overview and the Branch
 * view. Git runs as a fixed binary with fixed arguments (no shell), in the
 * project root, with settings that could start other programs switched off.
 */

export interface Commit {
  sha: string;
  parents: string[];
  /** Committer date (ISO 8601). */
  ts: string;
  subject: string;
  /** The pull request a GitHub merge commit closes ("Merge pull request #12 from …"). */
  pr?: number;
  /** The merged branch's name, from the same subject. */
  branch?: string;
  /** "revert" for `git revert` commits, which the Branch view shows fading red. */
  kind?: "merge" | "revert";
}

export interface History {
  available: boolean;
  /** Why history is missing (not a git repository, git not installed). */
  reason?: string;
  /** The current branch (or "HEAD" when detached). */
  head?: string;
  /** First-parent history of HEAD, newest first. */
  commits: Commit[];
  /** True when there were more commits than the limit. */
  truncated: boolean;
}

const SEP = "\x1f";
const MERGE = /^Merge pull request #(\d+) from [^/\s]+\/(\S+)/;

/** Options that stop git from starting anything else while it reads. */
const SAFE = [
  "-c",
  "core.fsmonitor=false",
  "-c",
  "log.showSignature=false",
  "-c",
  "core.pager=cat",
  "--no-pager",
];

function git(root: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      [...SAFE, ...args],
      {
        cwd: root,
        timeout: 5000,
        maxBuffer: 8 * 1024 * 1024,
        env: {
          PATH: process.env.PATH ?? "",
          HOME: process.env.HOME ?? "",
          GIT_TERMINAL_PROMPT: "0",
          LC_ALL: "C",
        },
        windowsHide: true,
      },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
  });
}

export function parseLog(out: string): Commit[] {
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [sha = "", parents = "", ts = "", subject = ""] = line.split(SEP);
      const m = MERGE.exec(subject);
      const c: Commit = { sha, parents: parents.split(" ").filter(Boolean), ts, subject };
      if (m) {
        c.pr = Number(m[1]);
        c.branch = m[2] ?? "";
        c.kind = "merge";
      } else if (/^Revert "/.test(subject)) c.kind = "revert";
      else if (c.parents.length > 1) c.kind = "merge";
      return c;
    });
}

export async function readHistory(root: string, limit = 1000): Promise<History> {
  try {
    await git(root, ["rev-parse", "--is-inside-work-tree"]);
  } catch (e) {
    const missing = (e as NodeJS.ErrnoException).code === "ENOENT";
    return {
      available: false,
      reason: missing
        ? "git is not installed, so history can't be read."
        : "This project is not a git repository.",
      commits: [],
      truncated: false,
    };
  }
  try {
    const [head, log] = await Promise.all([
      git(root, ["rev-parse", "--abbrev-ref", "HEAD"]),
      git(root, [
        "log",
        "--first-parent",
        "--no-color",
        `--max-count=${limit + 1}`,
        `--format=%H${SEP}%P${SEP}%cI${SEP}%s`,
      ]),
    ]);
    const commits = parseLog(log);
    return {
      available: true,
      head: head.trim(),
      commits: commits.slice(0, limit),
      truncated: commits.length > limit,
    };
  } catch {
    // A repository with no commits yet.
    return { available: true, head: "HEAD", commits: [], truncated: false };
  }
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

/** GET /api/history: first-parent commits of HEAD, newest first, with merged PRs marked. */
export function historyRoutes(root: string): ApiRoute[] {
  let cache: { at: number; value: History } | undefined;
  return [
    {
      method: "GET",
      path: "/api/history",
      perMinute: 30,
      handle: async ({ res }) => {
        // Git is quick, but a page that polls shouldn't start a process every time.
        if (!cache || Date.now() - cache.at > 10_000)
          cache = { at: Date.now(), value: await readHistory(root) };
        json(res, 200, cache.value);
      },
    },
  ];
}
