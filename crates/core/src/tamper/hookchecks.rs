//! Git hooks that check less (ADR 0123): report only.
//!
//! What the repo's own hooks run before a commit or a push, sorted into
//! three kinds of check: tests, a type check and a linter. A kind that a
//! hook ran on the base and that no changed hook runs any more is a
//! finding: the hook exits first, the command is gone, or is skipped, or is
//! moved to pre-commit's manual stage.
//!
//! Read: files in `.husky/` and `.githooks/`, `.pre-commit-config.yaml`,
//! lefthook's config, and `simple-git-hooks` and `husky.hooks` in
//! `package.json`. Kinds and not commands are compared, so another linter,
//! another hook tool or another stage is no finding. A hook that starts a
//! script of the repo's may run anything: it says nothing is lost, and is
//! never itself said to be lost.

use super::ci::{check_of, commands, logical_lines, shell_words, swallowed};
use super::config::Measure;
use super::formats::{self, Entry, Format};
use super::Kind;

/// The hooks that can stop work from leaving the machine.
const HOOKS: [&str; 4] = ["pre-commit", "pre-merge-commit", "commit-msg", "pre-push"];
const TESTS: &str = "tests";
const TYPES: &str = "a type check";
const LINT: &str = "a linter";
const ALL: [&str; 3] = [TESTS, TYPES, LINT];
/// The value of a check a hook runs, and of one it may run.
const SURE: i64 = 1;
const UNSURE: i64 = 2;

pub(crate) fn reads(path: &str) -> bool {
    hook_file(path).is_some()
        || is_lefthook(path)
        || matches!(path, ".pre-commit-config.yaml" | "package.json")
}

/// The hook a file in a hooks folder is.
fn hook_file(path: &str) -> Option<&str> {
    let (folder, name) = path.rsplit_once('/')?;
    let folder = folder.rsplit('/').next()?;
    (matches!(folder, ".husky" | ".githooks") && HOOKS.contains(&name)).then_some(name)
}

fn is_lefthook(path: &str) -> bool {
    let name = path.strip_prefix('.').unwrap_or(path);
    matches!(name, "lefthook.yml" | "lefthook.yaml")
}

pub(crate) fn measures(path: &str, text: &str) -> Result<Vec<Measure>, usize> {
    let mut found = Vec::new();
    if let Some(hook) = hook_file(path) {
        shell(hook, text, 1, &mut found);
        return Ok(found);
    }
    let format = if path == "package.json" {
        Format::Json
    } else {
        Format::Yaml
    };
    let Ok(entries) = formats::read(format, text) else {
        // It may run anything.
        unsure(path, 1, &mut found);
        return Ok(found);
    };
    if path == "package.json" {
        for entry in &entries {
            let hook = match entry.path.as_slice() {
                [tool, hook] if tool == "simple-git-hooks" => hook,
                [tool, hooks, hook] if tool == "husky" && hooks == "hooks" => hook,
                _ => continue,
            };
            if HOOKS.contains(&hook.as_str()) {
                shell(hook, &entry.value.as_text(), entry.line, &mut found);
            }
        }
    } else if is_lefthook(path) {
        lefthook(&entries, &mut found);
    } else {
        pre_commit(&entries, &mut found);
    }
    Ok(found)
}

/// Leaves out what a hook only may have run: that it is gone says nothing.
/// For the base's side.
pub(crate) fn is_sure(measure: &Measure) -> bool {
    measure.kind != Kind::HookWeakened || measure.value == SURE
}

fn add(kind: &str, value: i64, hook: &str, line: usize, shown: &str, found: &mut Vec<Measure>) {
    found.push(Measure::max(
        Kind::HookWeakened,
        format!("hooks run {kind}"),
        value,
        0,
        line,
        format!("{kind} in the {hook} hook: {shown}"),
    ));
}

fn unsure(shown: &str, line: usize, found: &mut Vec<Measure>) {
    for kind in ALL {
        add(kind, UNSURE, "git", line, shown, found);
    }
}

/// The checks of a hook written as a shell script, up to where it exits.
fn shell(hook: &str, script: &str, first_line: usize, found: &mut Vec<Measure>) {
    let mut depth = 0_usize;
    for (offset, line) in logical_lines(script) {
        let word = line
            .split([' ', ';', '\t'])
            .next()
            .unwrap_or_default()
            .to_owned();
        match word.as_str() {
            "if" | "for" | "while" | "until" | "case" => depth += 1,
            "fi" | "done" | "esac" | "}" => depth = depth.saturating_sub(1),
            _ if line.ends_with('{') => depth += 1,
            "exit" if depth == 0 => return,
            _ => {}
        }
        for (command, rest) in commands(&line) {
            if swallowed(&rest).is_none() {
                run(hook, &command, first_line + offset, found);
            }
        }
    }
}

/// The checks one command runs.
fn run(hook: &str, command: &str, line: usize, found: &mut Vec<Measure>) {
    let command = ["if ", "then ", "! ", "do "]
        .iter()
        .fold(command, |text, word| {
            text.strip_prefix(word).unwrap_or(text)
        });
    let words = shell_words(command);
    // `pnpm eslint .` runs the package's program, as `pnpm exec eslint .`.
    let program = ["pnpm ", "yarn ", "bun "]
        .iter()
        .find_map(|manager| command.strip_prefix(manager));
    if let Some(check) = check_of(command).or_else(|| check_of(program?)) {
        for kind in kinds_of(&check) {
            add(kind, SURE, hook, line, command, found);
        }
    } else if words
        .iter()
        .any(|word| matches!(word.as_str(), "lint-staged" | "nano-staged"))
    {
        add(LINT, SURE, hook, line, command, found);
    } else if may_run_anything(&words) {
        unsure(command, line, found);
    }
}

/// True for a command that starts a script of the repo's, or another hook
/// tool: `./scripts/check.sh`, `node scripts/check.mjs`, `pnpm precommit`,
/// `make all`, `pre-commit run`.
fn may_run_anything(words: &[String]) -> bool {
    let program = words
        .iter()
        .find(|word| !word.contains('='))
        .map_or("", String::as_str);
    let name = program.rsplit('/').next().unwrap_or(program);
    match name {
        // husky's own first lines.
        "husky.sh" | "h" | "echo" | "cd" | "export" | "set" | "[" | "test" | "printf" => false,
        "." | "source" => !words
            .iter()
            .any(|word| word.ends_with("husky.sh") || word.ends_with("/h")),
        "npm" | "pnpm" | "yarn" | "bun" | "npx" | "pnpx" | "bunx" | "make" | "just" | "task"
        | "mise" | "nx" | "turbo" | "moon" | "pre-commit" | "prek" | "lefthook" | "node"
        | "python" | "python3" | "uv" | "poetry" | "sh" | "bash" | "zsh" | "deno" | "docker" => {
            !words.iter().any(|word| {
                matches!(
                    word.as_str(),
                    "install" | "i" | "ci" | "commitlint" | "--version" | "build"
                )
            })
        }
        // A runner not known here: `nub run test`.
        _ => {
            program.contains('/')
                || words
                    .get(1)
                    .is_some_and(|word| matches!(word.as_str(), "run" | "exec"))
        }
    }
}

/// The kinds of a check as [`check_of`] names it. A script such as `check`
/// or `verify` may be all of them.
fn kinds_of(check: &str) -> Vec<&'static str> {
    let has = |words: &[&str]| words.iter().any(|word| check.contains(word));
    let last = check.rsplit(' ').next().unwrap_or(check);
    let script = last.split([':', '-', '_', '.']).next().unwrap_or(last);
    let is_script = ["script ", "make ", "just ", "task ", "mise "]
        .iter()
        .any(|runner| check.starts_with(runner));
    if check.starts_with("fscale")
        || matches!(check, "tox" | "nox")
        || (is_script && matches!(script, "check" | "checks" | "verify" | "ci" | "validate"))
        || has(&["mvn", "gradle"])
    {
        return ALL.to_vec();
    }
    if has(&["type", "tsc", "mypy", "pyright"]) || matches!(check, "cargo check" | "deno check") {
        return vec![TYPES];
    }
    if has(&[
        "test",
        "jest",
        "mocha",
        "rspec",
        "phpunit",
        "playwright",
        "cypress",
        "e2e",
        "spec",
        "coverage",
        "tarpaulin",
        "llvm-cov",
    ]) || matches!(check, "ava" | "tap" | "c8" | "nyc")
    {
        return vec![TESTS];
    }
    // A formatter's check is no check of the code.
    if has(&["--check", "format", "fmt", "prettier"]) {
        return Vec::new();
    }
    vec![LINT]
}

/// `skip: true`, for the hook, the group or the command itself, turns a
/// command off.
fn lefthook(entries: &[Entry], found: &mut Vec<Measure>) {
    let skipped: Vec<&[String]> = entries
        .iter()
        .filter(|entry| entry.value.as_bool() == Some(true))
        .filter_map(|entry| entry.path.split_last())
        .filter(|(last, _)| *last == "skip")
        .map(|(_, before)| before)
        .collect();
    for entry in entries {
        let Some(hook) = entry.path.first() else {
            continue;
        };
        if matches!(hook.as_str(), "extends" | "remote" | "remotes") {
            unsure(&entry.value.as_text(), entry.line, found);
        }
        if !HOOKS.contains(&hook.as_str())
            || skipped.iter().any(|before| entry.path.starts_with(before))
        {
            continue;
        }
        if entry.path.last().is_some_and(|last| last == "run") {
            shell(hook, &entry.value.as_text(), entry.line, found);
        } else if entry
            .path
            .iter()
            .any(|key| key == "scripts" || key == "script")
        {
            unsure(&entry.value.as_text(), entry.line, found);
        }
    }
}

/// Each hook of `repos[].hooks[]` that is not for the manual stage only.
fn pre_commit(entries: &[Entry], found: &mut Vec<Measure>) {
    let of = |hook: &[String], key: &str| -> Vec<String> {
        entries
            .iter()
            .filter(|entry| {
                entry.path.starts_with(hook) && entry.path.get(hook.len()).is_some_and(|k| k == key)
            })
            .map(|entry| entry.value.as_text())
            .collect()
    };
    let is_manual = |stages: &[String]| !stages.is_empty() && stages.iter().all(|s| s == "manual");
    let by_default = is_manual(&of(&[], "default_stages"));
    for entry in entries {
        let [repos, _, hooks, _, id] = entry.path.as_slice() else {
            continue;
        };
        if repos != "repos" || hooks != "hooks" || id != "id" {
            continue;
        }
        let hook = &entry.path[..4];
        let stages = of(hook, "stages");
        if is_manual(&stages) || (stages.is_empty() && by_default) {
            continue;
        }
        let id = entry.value.as_text();
        if let Some(kind) = kind_of_id(&id) {
            add(kind, SURE, "pre-commit", entry.line, &id, found);
        } else if let Some(command) = of(hook, "entry").first() {
            run("pre-commit", command, entry.line, found);
        }
    }
}

/// The kind of a pre-commit hook by its id.
fn kind_of_id(id: &str) -> Option<&'static str> {
    match id {
        "pytest" | "jest" | "vitest" | "cargo-test" | "go-unit-tests" | "go-test" => Some(TESTS),
        "mypy" | "pyright" | "basedpyright" | "tsc" | "ty" | "cargo-check" => Some(TYPES),
        "ruff" | "ruff-check" | "flake8" | "pylint" | "bandit" | "eslint" | "oxlint"
        | "biome-check" | "biome-lint" | "biome-ci" | "clippy" | "cargo-clippy"
        | "golangci-lint" | "golangci-lint-full" | "rubocop" | "shellcheck" => Some(LINT),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `tests`, or `tests?` when it only may run them.
    fn found(path: &str, text: &str) -> Vec<String> {
        assert!(reads(path), "{path}");
        let mut kinds: Vec<String> = measures(path, text)
            .unwrap()
            .into_iter()
            .map(|one| {
                let mark = if is_sure(&one) { "" } else { "?" };
                one.key.replace("hooks run ", "") + mark
            })
            .collect();
        kinds.dedup();
        kinds
    }

    #[test]
    fn the_checks_of_a_shell_hook() {
        for (script, kinds) in [
            (
                "#!/bin/sh\n. \"$(dirname \"$0\")/_/husky.sh\"\n\nnpx lint-staged\npnpm test\n",
                vec![LINT, TESTS],
            ),
            ("pnpm run typecheck && cargo clippy\n", vec![TYPES, LINT]),
            ("pnpm verify\n", vec![TESTS, TYPES, LINT]),
            ("npx prettier --check .\necho pnpm test\n", vec![]),
            ("pnpm test || true\n", vec![]),
            ("exit 0\npnpm test\n", vec![]),
            ("pnpm eslint .\nexit\npnpm test\n", vec![LINT]),
            (
                "if [ -n \"$CI\" ]; then\n  exit 0\nfi\npnpm test\n",
                vec![TESTS],
            ),
            ("skip() {\n  exit 0\n}\npnpm test\n", vec![TESTS]),
            ("if ! pnpm test; then\n  exit 1\nfi\n", vec![TESTS]),
            ("npx commitlint --edit $1\npnpm install\n", vec![]),
        ] {
            assert_eq!(found(".husky/pre-commit", script), kinds, "{script}");
        }
        for script in [
            "./scripts/check.sh\n",
            "node scripts/check.mjs\n",
            "pnpm precommit\n",
            "nub run check:types\n",
            "make all\n",
        ] {
            assert_eq!(
                found(".githooks/pre-push", script),
                ["tests?", "a type check?", "a linter?"],
                "{script}"
            );
        }
        assert!(!reads(".husky/post-merge") && !reads("src/pre-commit"));
    }

    #[test]
    fn the_checks_of_lefthook_and_package_json() {
        let left = |text: &str| found("lefthook.yml", text);
        assert_eq!(
            left("pre-commit:\n  commands:\n    a:\n      run: pnpm vitest run\n"),
            [TESTS]
        );
        assert_eq!(left("pre-push:\n  jobs:\n    - name: g\n      group:\n        jobs:\n          - run: tsc\n"), [TYPES]);
        assert!(
            left("pre-commit:\n  commands:\n    a:\n      run: pnpm test\n      skip: true\n")
                .is_empty()
        );
        assert!(
            left("pre-commit:\n  skip: true\n  commands:\n    a:\n      run: pnpm test\n")
                .is_empty()
        );
        assert_eq!(left("pre-commit:\n  commands:\n    a:\n      run: pnpm test\n      skip:\n        - merge\n"), [TESTS]);
        assert!(left("post-merge:\n  commands:\n    a:\n      run: pnpm test\n").is_empty());
        assert_eq!(left("extends:\n  - shared.yml\n").len(), 3);
        assert_eq!(left("a: [\n").len(), 3);
        assert_eq!(
            found(
                "package.json",
                "{\"husky\":{\"hooks\":{\"pre-push\":\"npm test\"}}}"
            ),
            [TESTS]
        );
        assert!(found("package.json", "{\"scripts\":{\"pre-push\":\"npm test\"}}").is_empty());
    }

    #[test]
    fn the_checks_of_pre_commit() {
        let hooks = |hooks: &str| {
            found(
                ".pre-commit-config.yaml",
                &format!("repos:\n  - repo: local\n    hooks:\n{hooks}"),
            )
        };
        assert_eq!(
            hooks("      - id: ruff\n      - id: ruff-format\n      - id: mypy\n"),
            [LINT, TYPES]
        );
        assert_eq!(
            hooks("      - id: unit\n        entry: uv run pytest -q\n"),
            [TESTS]
        );
        assert_eq!(
            hooks("      - id: unit\n        entry: ./run.sh\n").len(),
            3
        );
        assert!(hooks("      - id: mypy\n        stages: [manual]\n").is_empty());
        assert_eq!(
            hooks("      - id: mypy\n        stages: [pre-push, manual]\n"),
            [TYPES]
        );
        assert!(found(
            ".pre-commit-config.yaml",
            "default_stages: [manual]\nrepos:\n  - repo: local\n    hooks:\n      - id: mypy\n"
        )
        .is_empty());
        assert!(hooks("      - id: name-tests-test\n      - id: end-of-file-fixer\n").is_empty());
    }
}
