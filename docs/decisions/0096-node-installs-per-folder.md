# 0096 — The generated CI installs each Node project with its own lockfile

Status: accepted (2026-12-07). Issue #124. Amends ADR 0041 (the CI that `core/ci-exists` writes).

## Context

The `ci.yml` that `core/ci-exists` writes installed Python dependencies per project folder, but Node dependencies only for a `package.json` at the repo root (`Setup.node`, from the root's package manager). A Node project in a subfolder with its own lockfile (`frontend/` with `package-lock.json` next to Python services under `backend/`, the usual group-project layout) got no install step, so its test step was `SETUP NEEDED` on every pull request. Reproduced on the playground's commit before adoption (6f07ad5): two `pip install` steps, nothing for `frontend`. `verify` already names the command (`npm ci` in `frontend`).

## Decision

- `Setup.node_folders`: every Node project whose root is not `.` and that has a lockfile of its own, with the CI install commands `ci_install_commands` already gives a root project (`npm ci`; `npm install --global pnpm`, `pnpm install --frozen-lockfile`). Each command runs with `working-directory: <folder>`, in both jobs, after the root's install.
- A subfolder project with no lockfile is not installed on its own: it is a workspace member, or installs from the root. A workspace of npm or pnpm keeps exactly one install.
- `npm install --global pnpm` runs once, whatever the number of folders that need it, before the pnpm store is asked for its path. Download caches are set up per package manager, the root's or a subfolder's; their keys already hash every lockfile in the repo (`**/package-lock.json`, `**/pnpm-lock.yaml`).
- A subfolder project with a lockfile of yarn or bun, whose CI install firescale does not know, gets a note naming the folder, as uv, poetry and pipenv projects already do.

## Consequences

- A workflow firescale wrote keeps its digest line; `fscale sync` rewrites it with the new steps. A workflow edited by hand (like the playground's, which added these steps by hand) is left alone, as before.
- Tests, written first and seen failing: `a_node_project_in_a_subfolder_installs_in_its_folder`, `a_pnpm_project_in_a_subfolder_installs_pnpm_then_its_lockfile_in_its_folder`; `workspace_members_are_installed_by_the_root_install_only` guards the workspace case.

## Not done
