import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";
import { z } from "zod";
import { scrub } from "../../scrub.js";
import type { Limb, Plan } from "../engine.js";
import { safeOutPath } from "../outdir.js";

/**
 * limb.note: writes a Markdown note to `<output>/notes/YYYY-MM-DD-slug.md`.
 * Secrets are removed before the card is shown, so the card shows exactly
 * what will be written. It never overwrites: a taken name gets -2, -3, ...
 */

const input = z.object({
  title: z.string().trim().min(1).max(120),
  text: z.string().max(100_000),
});

export function slug(title: string): string {
  const s = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return s || "note";
}

export function noteLimb(opts: { root: string; outDir: () => string; now?: () => Date }): Limb {
  const now = opts.now ?? (() => new Date());
  return {
    id: "limb.note",
    label: "Write a Markdown note",
    plan(raw): Plan {
      const parsed = input.safeParse(raw);
      if (!parsed.success) throw new Error("A note needs a title (up to 120 characters) and text.");
      const title = scrub(parsed.data.title).text.replace(/\s+/g, " ");
      const body = scrub(parsed.data.text).text;
      const content = `# ${title}\n\n${body.trim()}\n`;
      const base = opts.outDir();
      const day = now().toISOString().slice(0, 10);
      let name = `${day}-${slug(title)}.md`;
      for (let i = 2; existsSync(safeOutPath(base, `notes/${name}`)); i++)
        name = `${day}-${slug(title)}-${i}.md`;
      const abs = safeOutPath(base, `notes/${name}`);
      const path = relative(opts.root, abs).split("\\").join("/");
      const bytes = Buffer.byteLength(content);
      return {
        summary: `Write a note to ${path} (${bytes} bytes)`,
        preview: content,
        path,
        bytes,
        data: { abs, content },
      };
    },
    execute(plan) {
      const abs = String(plan.data.abs);
      const content = String(plan.data.content);
      // Checked again at write time: a symlink could have appeared since the card.
      const base = opts.outDir();
      const rel = relative(base, abs).split("\\").join("/");
      const target = safeOutPath(base, rel);
      mkdirSync(dirname(target), { recursive: true });
      safeOutPath(base, rel);
      writeFileSync(target, content, { flag: "wx" });
      return {
        result: `Wrote ${plan.path}`,
        ...(plan.path ? { path: plan.path } : {}),
        bytes: plan.bytes,
      };
    },
  };
}
