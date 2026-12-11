import { createHash } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * The anatomy model (BodyParts3D, CC BY 4.0) is not in git or the package.
 * `nervo view` downloads it once from the GitHub Release below, checks every
 * file's SHA-256, keeps it in the user cache folder and works offline after
 * that. NERVO_ANATOMY_DIR points at a local folder instead (no download, no
 * checksum), for building the model or using a mirror.
 */
export const ANATOMY_RELEASE = {
  tag: "anatomy-v1",
  baseUrl: "https://github.com/Himkush1414/nervo/releases/download/anatomy-v1/",
  files: {
    "manifest.json": "f7b8d7fe137f06320c9459c787481db9cb873ee79af822839ac35d8919888f2e",
    "body-default.glb": "26470ad214986d5f65fb0226a979616ddf1d8fcf558b5dc0eae08b526e3719c1",
    "body-low.glb": "a165af6e63280d07b7e9af2c8731eb98ee6d51c0b4718a7463f0f4e7ac70e92a",
  } as Record<string, string>,
  /** Refuse anything larger than this per file (a wrong URL or a hostile mirror). */
  maxBytes: 64 * 1024 * 1024,
};

export type AnatomyState =
  | { state: "checking" }
  | { state: "downloading"; received: number; total: number; file: string }
  | { state: "ready"; source: "cache" | "download" | "local" }
  | { state: "error"; error: string; retryable: boolean };

export interface AnatomyRelease {
  tag: string;
  baseUrl: string;
  files: Record<string, string>;
  maxBytes: number;
}

/** The user cache folder for Nervo, by platform convention. */
export function cacheRoot(env: NodeJS.ProcessEnv = process.env, platform = process.platform) {
  if (env.NERVO_CACHE_DIR) return env.NERVO_CACHE_DIR;
  if (platform === "win32" && env.LOCALAPPDATA) return join(env.LOCALAPPDATA, "nervo", "Cache");
  if (platform === "darwin") return join(homedir(), "Library", "Caches", "nervo");
  return join(env.XDG_CACHE_HOME || join(homedir(), ".cache"), "nervo");
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

export interface AnatomyStoreOptions {
  release?: AnatomyRelease;
  /** Where downloaded files are kept (default: the cache root plus the tag). */
  dir?: string;
  /** A local folder that already holds the files: used as is. */
  localDir?: string;
  fetch?: typeof fetch;
}

/** Downloads, verifies and serves the anatomy files. One download at a time. */
export class AnatomyStore {
  readonly release: AnatomyRelease;
  readonly dir: string;
  readonly #local: string | undefined;
  readonly #fetch: typeof fetch;
  #state: AnatomyState = { state: "checking" };
  #running: Promise<void> | undefined;

  constructor(opts: AnatomyStoreOptions = {}) {
    this.release = opts.release ?? ANATOMY_RELEASE;
    this.#local = opts.localDir;
    this.dir = opts.localDir ?? opts.dir ?? join(cacheRoot(), this.release.tag);
    this.#fetch = opts.fetch ?? fetch;
  }

  get status(): AnatomyState {
    return this.#state;
  }

  /** The path of a model file when the model is ready, else undefined. */
  file(name: string): string | undefined {
    if (this.#state.state !== "ready" || !(name in this.release.files)) return undefined;
    const p = join(this.dir, name);
    return existsSync(p) ? p : undefined;
  }

  /** Makes the model ready: cache check, then download if needed. Safe to call again. */
  ensure(): Promise<void> {
    if (this.#state.state === "ready") return Promise.resolve();
    this.#running ??= this.#run().finally(() => {
      this.#running = undefined;
    });
    return this.#running;
  }

  async #run(): Promise<void> {
    this.#state = { state: "checking" };
    if (this.#local) {
      const absent = Object.keys(this.release.files).filter((f) => !existsSync(join(this.dir, f)));
      this.#state =
        absent.length === 0
          ? { state: "ready", source: "local" }
          : {
              state: "error",
              error: `NERVO_ANATOMY_DIR (${this.dir}) is missing ${absent.join(", ")}`,
              retryable: false,
            };
      return;
    }
    const unpinned = Object.entries(this.release.files).filter(
      ([, sum]) => !/^[0-9a-f]{64}$/.test(sum),
    );
    if (unpinned.length > 0) {
      this.#state = {
        state: "error",
        error: "This Nervo build has no checksums for the anatomy model, so it won't download it.",
        retryable: false,
      };
      return;
    }
    try {
      mkdirSync(this.dir, { recursive: true });
      let downloaded = false;
      for (const [name, sum] of Object.entries(this.release.files)) {
        const target = join(this.dir, name);
        if (existsSync(target) && (await sha256File(target)) === sum) continue;
        await this.#download(name, sum, target);
        downloaded = true;
      }
      this.#state = { state: "ready", source: downloaded ? "download" : "cache" };
    } catch (e) {
      this.#state = {
        state: "error",
        error: e instanceof Error ? e.message : String(e),
        retryable: true,
      };
    }
  }

  async #download(name: string, sum: string, target: string): Promise<void> {
    const url = new URL(name, this.release.baseUrl).toString();
    let res: Response;
    try {
      res = await this.#fetch(url, { redirect: "follow" });
    } catch (e) {
      throw new Error(
        `Couldn't download ${name} (${e instanceof Error ? e.message : String(e)}). Check the internet connection, then retry.`,
      );
    }
    if (!res.ok || !res.body)
      throw new Error(`Couldn't download ${name}: the server answered ${res.status}.`);
    const total = Number(res.headers.get("content-length") ?? 0);
    if (total > this.release.maxBytes)
      throw new Error(`${name} is larger than expected (${total} bytes); not downloading it.`);
    const tmp = `${target}.part-${process.pid}`;
    const hash = createHash("sha256");
    let received = 0;
    this.#state = { state: "downloading", received, total, file: name };
    const max = this.release.maxBytes;
    const counted = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream).map(
      (chunk: Buffer) => {
        received += chunk.length;
        if (received > max) throw new Error(`${name} is larger than expected; download stopped.`);
        hash.update(chunk);
        this.#state = { state: "downloading", received, total, file: name };
        return chunk;
      },
    );
    try {
      await pipeline(counted, createWriteStream(tmp));
      const got = hash.digest("hex");
      if (got !== sum)
        throw new Error(
          `${name} failed its checksum (expected ${sum.slice(0, 12)}…, got ${got.slice(0, 12)}…). The file was discarded.`,
        );
      renameSync(tmp, target);
    } finally {
      if (existsSync(tmp)) rmSync(tmp, { force: true });
    }
  }

  /** Size in bytes of each cached file, for status output. */
  sizes(): Record<string, number> {
    return Object.fromEntries(
      Object.keys(this.release.files).map((f) => {
        const p = join(this.dir, f);
        return [f, existsSync(p) ? statSync(p).size : 0];
      }),
    );
  }
}
