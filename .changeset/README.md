# Changesets

Every pull request that changes what users get adds a small file here with `npx changeset`. It describes the change in one or two sentences and picks a version bump (patch, minor or major). At release time, `npx changeset version` collects them into `CHANGELOG.md` and bumps the version.
