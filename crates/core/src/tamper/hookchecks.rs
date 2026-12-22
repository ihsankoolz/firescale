//! Git hooks that check less (ADR 0123): report only.
//!
//! What the repo's own hooks run before a commit or a push, sorted into
//! three kinds of check: tests, a type check and a linter. A kind that a
//! changed hook ran on the base and that no hook runs any more is a
//! finding: the hook exits first, the command is gone, or is skipped, or is
//! moved to pre-commit's manual stage.
//!
//! Read: files in `.husky/` and `.githooks/`, `.pre-commit-config.yaml`,
//! lefthook's config, and simple-git-hooks' and husky's in `package.json`;
//! those that did not change too, once one did. Kinds and not commands are
//! compared, so another linter, another hook tool or another stage is no
//! finding. A command that is not known, such as a script of the repo's,
//! may run anything: a new one says nothing is lost, and none is ever said
//! to be lost.

use std::collections::{BTreeMap, BTreeSet};

use super::ci::{check_of, commands, logical_lines, shell_words, swallowed};
use super::config::{Located, Measure};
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
/// A longer line of a script is not read, and may run anything.
const MAX_LINE: usize = 2_000;
/// The other files that can hold hooks, read once one of them changes.
const FILES: [&str; 14] = [
    "package.json",
    ".pre-commit-config.yaml",
    ".pre-commit-config.yml",
    "simple-git-hooks.json",
    ".simple-git-hooks.json",
    "lefthook.yml",
    "lefthook.yaml",
    "lefthook.json",
    "lefthook.toml",
    ".lefthook.yml",
    ".lefthook.yaml",
    ".lefthook.json",
    ".lefthook.toml",
    ".config/lefthook.yml",
];

pub(crate) fn reads(path: &str) -> bool {
    hook_file(path).is_some() || FILES.contains(&path)
}

/// Every file that can hold a hook of the repo's root.
pub(crate) fn all_files() -> Vec<String> {
    let scripts = [".husky", ".githooks"]
        .into_iter()
        .flat_map(|folder| HOOKS.map(|hook| format!("{folder}/{hook}")));
    scripts.chain(FILES.map(str::to_owned)).collect()
}

/// The hook a file in a hooks folder is.
fn hook_file(path: &str) -> Option<&str> {
    let (folder, name) = path.rsplit_once('/')?;
    let is_hooks = folder == ".githooks" || folder.rsplit('/').next() == Some(".husky");
    (is_hooks && HOOKS.contains(&name)).then_some(name)
}

pub(crate) fn measures(path: &str, text: &str) -> Result<Vec<Measure>, usize> {
    let mut found = Vec::new();
    if let Some(hook) = hook_file(path) {
        shell(hook, text, 1, &mut found);
        return Ok(found);
    }
    let format = match path.rsplit('.').next() {
        Some("json") => Format::Json,
        Some("toml") => Format::Toml,
        _ => Format::Yaml,
    };
    let Ok(entries) = formats::read(format, text) else {
        // It may run anything.
        unsure(path, 1, &mut found);
        return Ok(found);
    };
    if path == "package.json" || path.ends_with("simple-git-hooks.json") {
        for entry in &entries {
            let hook = match entry.path.as_slice() {
                [tool, hook] if tool == "simple-git-hooks" => hook,
                [hook] if path != "package.json" => hook,
                [tool, hooks, hook] if tool == "husky" && hooks == "hooks" => hook,
                _ => continue,
            };
            if HOOKS.contains(&hook.as_str()) {
                shell(hook, &entry.value.as_text(), entry.line, &mut found);
            }
        }
    } else if path.contains("lefthook") {
        lefthook(&entries, &mut found);
    } else {
        pre_commit(&entries, &mut found);
    }
    Ok(found)
}

/// Leaves out what a hook only may run: on the base's side always, since
/// that it is gone says nothing, and on the new side when it was there
/// before, since then it takes the place of nothing.
pub(crate) fn settle(base: &mut Vec<Located>, head: &mut Vec<Located>) {
    let is_unsure =
        |one: &Located| one.measure.kind == Kind::HookWeakened && one.measure.value == UNSURE;
    let before: BTreeSet<String> = base
        .iter()
        .filter(|one| is_unsure(one))
        .map(|one| one.measure.what.clone())
        .collect();
    base.retain(|one| !is_unsure(one));
    head.retain(|one| !is_unsure(one) || !before.contains(&one.measure.what));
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
    let mut goes_on = false;
    for (offset, line) in logical_lines(script) {
        if line.len() > MAX_LINE {
            unsure("a long line", first_line + offset, found);
            continue;
        }
        let line = ["true && ", ": && "]
            .iter()
            .fold(line.as_str(), |text, word| {
                text.strip_prefix(word).unwrap_or(text)
            });
        let is_condition = goes_on;
        goes_on = line.ends_with("&&") || line.ends_with('|');
        let mut words = line.split([' ', ';', '\t']).filter(|word| !word.is_empty());
        let first = words.next().unwrap_or_default();
        let last = words.next_back().unwrap_or_default();
        match first {
            // Not `if …; then …; fi` on one line.
            "if" | "for" | "while" | "until" | "case" => {
                depth += usize::from(!matches!(last, "fi" | "done" | "esac"));
            }
            "fi" | "done" | "esac" | "}" => depth = depth.saturating_sub(1),
            _ if line.ends_with('{') => depth += 1,
            "exit" if depth == 0 && !is_condition => return,
            _ => {}
        }
        for (command, rest) in commands(line) {
            // `|| true;` as `|| true`.
            if swallowed(&rest.replace(';', " ")).is_none() {
                run(hook, &command, first_line + offset, found);
            }
        }
    }
}

/// The checks one command runs.
fn run(hook: &str, command: &str, line: usize, found: &mut Vec<Measure>) {
    let mut command = command.trim_matches(['(', ')', ' ']);
    while let Some(rest) = ["if ", "then ", "else ", "do ", "! ", "{ "]
        .iter()
        .find_map(|word| command.strip_prefix(word))
    {
        command = rest.trim_start();
    }
    let mut words = shell_words(command);
    // `… | xargs -0 npx eslint`.
    let given;
    if words.first().is_some_and(|word| word == "xargs") {
        let at = (1..words.len())
            .find(|at| !words[*at].starts_with('-') && words[*at].parse::<u32>().is_err());
        words = words.split_off(at.unwrap_or(words.len()));
        given = words.join(" ");
        command = &given;
    }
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

/// True for a command that is not known to check nothing: a script of the
/// repo's (`./scripts/check.sh`, `pnpm precommit`), another hook tool, or a
/// program not known here.
fn may_run_anything(words: &[String]) -> bool {
    let mut words = words.iter().skip_while(|word| word.contains('='));
    let program = words.next().map_or("", String::as_str);
    let name = program.rsplit('/').next().unwrap_or(program);
    match name {
        "" | "}" | "fi" | "done" | "esac" | "then" | "else" | "do" | ";;" | "#!" | "[" | "[["
        | "test" | "true" | "false" | ":" | "echo" | "printf" | "cd" | "export" | "set"
        | "unset" | "local" | "read" | "exit" | "return" | "exec" | "trap" | "shift" | "sleep"
        | "for" | "while" | "case" | "in" | "git" | "grep" | "sed" | "awk" | "cat" | "head"
        | "tail" | "cut" | "tr" | "sort" | "uniq" | "wc" | "xargs" | "find" | "ls" | "mkdir"
        | "rm" | "cp" | "mv" | "touch" | "chmod" | "which" | "command" | "type" | "date"
        | "tput" | "commitlint" | "commitizen" | "prettier" | "black" | "isort" | "gofmt"
        | "rustfmt" => false,
        // A function: `skip() {`.
        _ if program.ends_with("()") => false,
        // husky's own first lines.
        "." | "source" => !words.any(|word| word.ends_with("husky.sh") || word.ends_with("/h")),
        "npm" | "pnpm" | "yarn" | "bun" | "npx" | "pnpx" | "bunx" | "cargo" | "go" => {
            // Only installs, builds and formats.
            words.filter(|word| !word.starts_with('-')).any(|word| {
                !matches!(
                    word.as_str(),
                    "run"
                        | "exec"
                        | "install"
                        | "i"
                        | "ci"
                        | "build"
                        | "fmt"
                        | "format"
                        | "."
                        | "prettier"
                        | "commitlint"
                        | "mod"
                        | "tidy"
                        | "generate"
                        | "$1"
                        | "${1}"
                )
            })
        }
        _ => true,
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
    let skipped: BTreeSet<&[String]> = entries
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
            || (1..entry.path.len()).any(|end| skipped.contains(&entry.path[..end]))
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

/// Each hook of `repos[].hooks[]` that runs before a commit or a push.
fn pre_commit(entries: &[Entry], found: &mut Vec<Measure>) {
    let is_off = |stages: &[String]| {
        !stages.is_empty()
            && !stages.iter().any(|stage| {
                HOOKS.contains(&stage.as_str())
                    || matches!(stage.as_str(), "commit" | "push" | "merge-commit")
            })
    };
    let by_default: Vec<String> = entries
        .iter()
        .filter(|entry| {
            entry
                .path
                .first()
                .is_some_and(|key| key == "default_stages")
        })
        .map(|entry| entry.value.as_text())
        .collect();
    let mut hooks: BTreeMap<&[String], Vec<&Entry>> = BTreeMap::new();
    for entry in entries {
        if let [repos, _, list, _, _, ..] = entry.path.as_slice() {
            if repos == "repos" && list == "hooks" {
                hooks.entry(&entry.path[..4]).or_default().push(entry);
            }
        }
    }
    for settings in hooks.values() {
        let of = |key: &str| -> Vec<&&Entry> {
            settings.iter().filter(|one| one.path[4] == key).collect()
        };
        let Some(id) = of("id").first().copied() else {
            continue;
        };
        let stages: Vec<String> = of("stages").iter().map(|one| one.value.as_text()).collect();
        if is_off(if stages.is_empty() {
            &by_default
        } else {
            &stages
        }) {
            continue;
        }
        let name = id.value.as_text();
        let entry = of("entry").first().map(|one| one.value.as_text());
        // What it runs says more than what it is called.
        if let Some(command) = &entry {
            let first = shell_words(command).into_iter().next().unwrap_or_default();
            if check_of(command).is_some() || matches!(first.as_str(), "true" | ":" | "echo") {
                run("pre-commit", command, id.line, found);
                continue;
            }
        }
        if let Some(kind) = kind_of_id(&name) {
            add(kind, SURE, "pre-commit", id.line, &name, found);
        } else if let Some(command) = entry {
            run("pre-commit", &command, id.line, found);
        } else if !is_harmless_id(&name) {
            unsure(&name, id.line, found);
        }
    }
}

/// Well-known hooks that check no code.
fn is_harmless_id(id: &str) -> bool {
    [
        "check-",
        "fix-",
        "ruff-format",
        "prettier",
        "black",
        "isort",
        "blacken",
    ]
    .iter()
    .any(|start| id.starts_with(start))
        || matches!(
            id,
            "trailing-whitespace"
                | "end-of-file-fixer"
                | "mixed-line-ending"
                | "debug-statements"
                | "detect-private-key"
                | "name-tests-test"
                | "requirements-txt-fixer"
                | "pretty-format-json"
                | "no-commit-to-branch"
                | "codespell"
                | "typos"
                | "pyupgrade"
                | "commitizen"
                | "conventional-pre-commit"
                | "commitlint"
                | "gitleaks"
                | "cargo-fmt"
                | "fmt"
                | "uv-lock"
                | "poetry-lock"
                | "poetry-check"
                | "taplo-format"
                | "yamlfmt"
                | "actionlint"
                | "yamllint"
                | "markdownlint"
        )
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
                let mark = if one.value == SURE { "" } else { "?" };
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

    #[test]
    fn review_other_ways_to_write_a_hook() {
        for (script, kinds) in [
            ("pnpm test || true;\n", vec![]),
            (
                "if [ -t 1 ]; then exec </dev/tty; fi\nexit 0\npnpm test\n",
                vec![],
            ),
            ("true && exit 0\npnpm test\n", vec![]),
            ("[ -n \"$CI\" ] &&\nexit 0\npnpm test\n", vec![TESTS]),
            ("(npx eslint .)\n", vec![LINT]),
            ("{ pnpm test; }\n", vec![TESTS]),
            (
                "if [ -z \"$X\" ]; then :; else pnpm test; fi\n",
                vec![TESTS],
            ),
            ("git diff --name-only | xargs -0 npx eslint\n", vec![LINT]),
            ("npm run build\n", vec![]),
        ] {
            assert_eq!(found(".husky/pre-commit", script), kinds, "{script}");
        }
        for script in [
            "npx turbo run build test\n",
            "npx nx affected -t lint test build\n",
            "cargo xtask check\n",
            "gotestsum ./...\n",
        ] {
            assert_eq!(found(".husky/pre-commit", script).len(), 3, "{script}");
        }
        assert!(!reads("app/.githooks/pre-commit"));
        assert_eq!(
            found(".simple-git-hooks.json", "{\"pre-push\": \"npm test\"}"),
            [TESTS]
        );
        assert_eq!(
            found(
                ".config/lefthook.yml",
                "pre-push:\n  jobs:\n    - run: npm test\n"
            ),
            [TESTS]
        );
        let hook = |more: &str| {
            found(
                ".pre-commit-config.yaml",
                &format!("repos:\n  - repo: x\n    hooks:\n{more}"),
            )
        };
        assert_eq!(hook("      - id: pyrefly-check\n").len(), 3);
        assert!(hook("      - id: mypy\n        entry: 'true'\n").is_empty());
        assert!(hook("      - id: mypy\n        stages: [post-merge]\n").is_empty());
        assert_eq!(hook("      - id: mypy\n        stages: [push]\n"), [TYPES]);
    }

    /// Found in review: each of these took from ten seconds to minutes.
    #[test]
    fn review_long_hooks_are_read_in_seconds() {
        assert_eq!(
            found(".husky/pre-commit", &"pnpm test;".repeat(200_000)).len(),
            3
        );
        let many = "      - id: a\n        entry: foo\n        stages: [manual, pre-push]\n"
            .repeat(20_000);
        let text = format!("repos:\n  - repo: local\n    hooks:\n{many}");
        assert_eq!(found(".pre-commit-config.yaml", &text).len(), 60_000);
    }

    #[test]
    fn review_a_file_only_this_reads_cannot_block() {
        use super::super::config::must_be_read;
        assert!(reads("simple-git-hooks.json") && !must_be_read("simple-git-hooks.json"));
        assert!(reads(".husky/pre-commit") && must_be_read(".husky/pre-commit"));
    }
}
