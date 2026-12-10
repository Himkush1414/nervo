# Concepts

Nervo is organised like a nervous system. This page explains the words used in the code and the docs.

## Signals

A **signal** is one message. Every signal has the same envelope:

| Field | Meaning |
|---|---|
| `v` | Envelope version (always `1` for now). |
| `id` | A ULID: unique and sortable by creation time. |
| `ts` | When it was created (ISO 8601). |
| `nerve` | Which nerve it travels on, e.g. `lint.finding`. |
| `source` | The organ that sent it, e.g. `reflex.linter`. |
| `traceId` | Groups signals from one chain of cause and effect. The first signal's id. |
| `parentId` | The signal that caused this one (optional). |
| `payload` | The data, checked against the nerve's schema. |

Signals are small (64 KB at most). Bigger data goes into a file under `.nervo/blobs/`, and the signal carries its path. File paths in signals are always relative to the project, so logs never contain your home folder.

## Nerves

A **nerve** is a typed channel. Each nerve has a name, a direction and a payload schema:

- **afferent**: information coming in, such as `cc.file.written` (Claude Code edited a file) or `lint.request`.
- **efferent**: results going out, such as `lint.finding` or `scaffold.done`.
- **internal**: bookkeeping, such as `health.beat` or `organ.lifecycle`.

A signal with a payload that doesn't match its nerve's schema is refused when it is sent, so mistakes show up early.

## Organs

An **organ** is a part that does one job: the linter, the Claude Code hooks, the MCP server, the viewer. Organs talk only through signals. Organ ids look like `reflex.linter` or `sense.cc-hooks`.

## The bus and the event log

Inside one process, the **event bus** (the "spinal cord") checks each signal and delivers it to subscribers. If a subscriber crashes, the others still get the signal, and the crash becomes a `pain.error` signal: errors are never hidden.

Between processes there is no daemon. Every process appends its signals to one shared file, `.nervo/events.jsonl`. Appends run under a short lock, because some filesystems (Windows drives used from WSL) lose lines otherwise. The file rotates at 5 MB and three old files are kept. The viewer follows the file and shows signals as they arrive.

## Health

Each organ has a **health colour**, always shown with a text label:

| Colour | Meaning |
|---|---|
| green | Healthy and active in the last minute. |
| blue | Healthy and idle. |
| amber | Degraded: one or two missed heartbeats, one or two recoverable errors in the last minute, slow responses, or the organ says it is degraded. |
| red | Failed: three or more missed heartbeats, an unrecoverable error, three or more errors in a minute, a failed last run, or quarantined. |
| gray | No data. An organ is **never** shown green without evidence. |

Long-running organs send a `health.beat` on a timer. Short-lived ones (a hook run, a CLI command) are judged by their last run.
