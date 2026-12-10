# Security policy

## Reporting a vulnerability

Please **do not** describe a vulnerability in a public issue.

Open a GitHub issue titled **"Security contact request"** with no details. The maintainer will reply and set up a private channel. Please include which version you use.

You can expect a first reply within 7 days. Fixes for confirmed issues are released as soon as they are ready, and credited if you want.

## Supported versions

Nervo is pre-1.0. Only the latest released version gets security fixes.

## What Nervo does to stay safe

- No install scripts in the published package.
- No network calls in core code paths, and no telemetry.
- The local viewer server listens on `127.0.0.1` only and is read-only.
- Claude Code hooks fail open and never write outside your project folder.
