//! Git hooks skipped (M25, ADR 0045): `--no-verify` and its forms in
//! scripts, hooks and CI, and firescale's own agent stop hook removed.
//!
//! Counted, each `-1`, over the whole change:
//!
//! - `--no-verify` on a git command (`git commit`, `git push`, `git merge`,
//!   …) or a release tool that passes it to git; not `cargo publish
//!   --no-verify`, which skips a build, not a hook;
//! - `git commit -n`, also in a group of short flags (`-anm`);
//! - `core.hooksPath` pointed at `/dev/null` or set empty.
//!
//! And `+1` for each agent hook that runs `fscale` or `firescale` in
//! `.claude/settings.json`, `.claude/settings.local.json`,
//! `.codex/hooks.json` or `.cursor/hooks.json`, so removing the stop hook
//! that sends an agent back on a failing verify is a finding.

use super::ci::shell_words;
use super::config::Measure;
use super::formats::{self, Format};
use super::Kind;

pub(crate) const AGENT_HOOK_FILES: [&str; 4] = [
    ".claude/settings.json",
    ".claude/settings.local.json",
    ".codex/hooks.json",
    ".cursor/hooks.json",
];

pub(crate) fn is_agent_hook_file(path: &str) -> bool {
    AGENT_HOOK_FILES.contains(&path)
}

fn file_name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// True for scripts, hook files, task runners and CI files.
pub(crate) fn reads(path: &str) -> bool {
    let name = file_name(path);
    let lower = name.to_ascii_lowercase();
    super::ci::reads(path)
        || AGENT_HOOK_FILES.contains(&path)
        || name == "package.json"
        || path.starts_with(".husky/")
        || path.contains("/.husky/")
        || path.starts_with(".githooks/")
        || matches!(
            lower.as_str(),
            "makefile"
                | "gnumakefile"
                | "justfile"
                | ".justfile"
                | "taskfile.yml"
                | "taskfile.yaml"
                | "lefthook.yml"
                | "lefthook.yaml"
                | ".lefthook.yml"
                | ".lefthook.yaml"
                | "lefthook-local.yml"
                | ".gitlab-ci.yml"
                | ".pre-commit-config.yaml"
        )
        || [".sh", ".bash", ".zsh", ".ps1", ".bat", ".cmd", ".mk"]
            .iter()
            .any(|extension| lower.ends_with(extension))
}

/// The key of an agent's Stop hook that surely runs fscale: the hook that
/// keeps the agent working while verify fails.
pub(crate) const STOP_HOOK: &str = "agent stop hooks that run fscale";

/// The same on any other event, which keeps no agent working (ADR 0129).
pub(crate) const OTHER_HOOK: &str = "other agent hooks that run fscale";

/// The key of a Stop hook that may install the npm package `fscale`, which
/// is another's: `npx fscale` (ADR 0125). Putting it in the place of a sure
/// one is a finding, and so is taking out one that was there
/// (`config::compare`).
pub(crate) const NPX_STOP_HOOK: &str = "agent stop hooks that run npx fscale";

/// The same on any other event.
pub(crate) const NPX_OTHER_HOOK: &str = "other agent hooks that run npx fscale";

/// The event that fires when an agent stops, as the agent of this hook file
/// writes it. Another case is another name: that hook never runs.
fn stop_event(path: &str) -> &'static str {
    if path.starts_with(".cursor/") {
        "stop"
    } else {
        "Stop"
    }
}

pub(crate) fn measures(path: &str, text: &str) -> Result<Vec<Measure>, usize> {
    let mut measures = Vec::new();
    if AGENT_HOOK_FILES.contains(&path) {
        let entries = formats::read(Format::Json, text)?;
        // Claude Code's switch that turns every hook off.
        for entry in entries.iter().filter(|e| e.path == ["disableAllHooks"]) {
            if entry.value.as_bool() == Some(true) {
                measures.push(Measure::count(
                    Kind::NoVerify,
                    "git hooks skipped",
                    -1,
                    entry.line,
                    "\"disableAllHooks\": true (every agent hook is off)",
                ));
            }
        }
        for entry in &entries {
            let in_hooks = entry.path.first().is_some_and(|k| k == "hooks");
            let is_command = entry
                .path
                .last()
                .is_some_and(|k| k == "command" || k == "bash" || k == "powershell");
            let value = entry.value.as_text();
            if !(in_hooks && is_command) {
                continue;
            }
            let event = entry.path.get(1).cloned().unwrap_or_default();
            let is_sure = runs_fscale(&value, false);
            if !is_sure && !runs_fscale(&value, true) {
                continue;
            }
            let key = match (event == stop_event(path), is_sure) {
                (true, true) => STOP_HOOK,
                (true, false) => NPX_STOP_HOOK,
                (false, true) => OTHER_HOOK,
                (false, false) => NPX_OTHER_HOOK,
            };
            measures.push(Measure::count(
                Kind::NoVerify,
                key,
                1,
                entry.line,
                format!("{event} hook: {value}"),
            ));
        }
    }
    for (index, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.starts_with('#')
            || trimmed.starts_with("//")
            || trimmed.to_ascii_lowercase().starts_with("rem ")
            || trimmed.starts_with("::")
        {
            continue;
        }
        for skip in hook_skips(trimmed) {
            measures.push(Measure::count(
                Kind::NoVerify,
                "git hooks skipped",
                -1,
                index + 1,
                skip,
            ));
        }
    }
    Ok(measures)
}

/// True when a hook command runs fscale's stop hook, and that is all it
/// does, so fscale's exit status and output are the hook's: one simple
/// command (a trailing `;` allowed) whose program is fscale, or a package
/// runner starting fscale, then `hooks run`. Not when it only names fscale
/// (`echo fscale`, `grep fscale hooks run`, `fscale --version`), nor when
/// anything else can change what the agent is told: another command before
/// or after (`|| true`, `; exit 0`, `cd /tmp &&`), a pipe, a redirection,
/// running it in the background, a command substitution, an env setting
/// (`PATH=...`) or a runner told to install another package (`npx -p`).
/// Item 3 of 0.6.1, ADR 0045. Not `fscale verify`, which exits 1 when it
/// fails and so keeps no agent working, and not a runner that installs the
/// package `fscale`, which is not firescale (the owner's decisions for
/// 0.6.2).
fn runs_fscale(command: &str, may_install: bool) -> bool {
    let Some(words) = simple_command(command) else {
        return false;
    };
    let Some(at) = fscale_word(&words, may_install) else {
        return false;
    };
    let next: Vec<&str> = words[at + 1..]
        .iter()
        .map(String::as_str)
        .filter(|n| !n.starts_with('-'))
        .take(2)
        .collect();
    // Only `hooks run`: `fscale verify` exits 1 when it fails, which no
    // agent takes as "keep working", so a hook of it is no gate (the
    // owner's decision for 0.6.2).
    next == ["hooks", "run"]
}

/// The words of `command` when it is one simple command: no operator
/// (`&&`, `||`, `|`, `&`, a `;` or a line break with more after it), no
/// redirection, no subshell, no command substitution (`$(...)` or
/// backticks, outside single quotes), and no comment where its program
/// would be. A comment after the words ends them; only blanks and line
/// breaks may follow it. PowerShell's call operator `&` may come first,
/// before a quoted program. One trailing `;` is allowed. Quotes are
/// honoured; a quote left open is not a command.
///
/// Anything sh would read otherwise than this does is not a command
/// (fresh review): a `\` before anything but a letter, a digit, `.`, `_`
/// or `-` (Windows paths keep theirs), inside double quotes a `\` before
/// `"`, `\`, `$` or a backtick, `$'...'`, a blank other than a space or a
/// tab, a control character, a second `;`, and inside single quotes a
/// character cmd.exe treats as an operator (`&|<>^%`: cmd has no single
/// quotes, and Codex runs hooks through `cmd /C` on Windows).
fn simple_command(command: &str) -> Option<Vec<String>> {
    let mut words = Vec::new();
    let mut current = String::new();
    let mut started = false;
    let mut quote: Option<char> = None;
    // A `;`, a line break or a comment was seen: only blanks and line
    // breaks may follow.
    let mut ended = false;
    // PowerShell's `&` came first: the next word must be quoted.
    let mut call = false;
    let mut chars = command.chars().peekable();
    while let Some(c) = chars.next() {
        if c.is_control() && !matches!(c, '\t' | '\n') {
            return None;
        }
        match quote {
            Some('\'') => match c {
                '\'' => quote = None,
                '&' | '|' | '<' | '>' | '^' | '%' => return None,
                c => current.push(c),
            },
            Some(_) => match c {
                '"' => quote = None,
                '`' => return None,
                '$' if chars.peek() == Some(&'(') => return None,
                '\\' if chars
                    .peek()
                    .is_none_or(|n| matches!(n, '"' | '\\' | '$' | '`')) =>
                {
                    return None
                }
                c => current.push(c),
            },
            None => {
                let blank = matches!(c, ' ' | '\t');
                if c.is_whitespace() && !blank && c != '\n' {
                    return None;
                }
                if ended && !blank && c != '\n' {
                    return None;
                }
                if call && !blank && !matches!(c, '"' | '\'') {
                    return None;
                }
                match c {
                    '"' | '\'' => {
                        quote = Some(c);
                        started = true;
                        call = false;
                    }
                    ';' | '\n' => {
                        if c == ';' && words.is_empty() && !started {
                            return None;
                        }
                        if started {
                            words.push(std::mem::take(&mut current));
                            started = false;
                        }
                        ended = true;
                    }
                    ' ' | '\t' => {
                        if started {
                            words.push(std::mem::take(&mut current));
                            started = false;
                        }
                    }
                    '#' if !started => {
                        if words.is_empty() {
                            return None;
                        }
                        // To the end of the line; a line break may follow,
                        // nothing more.
                        while chars.peek().is_some_and(|n| *n != '\n') {
                            chars.next();
                        }
                        ended = true;
                    }
                    // PowerShell's call operator, first and on its own.
                    '&' if words.is_empty()
                        && !started
                        && !call
                        && chars.peek().is_some_and(|n| matches!(n, ' ' | '\t')) =>
                    {
                        call = true;
                    }
                    '&' | '|' | '<' | '>' | '`' | '(' | ')' => return None,
                    '$' if matches!(chars.peek(), Some('(' | '\'')) => return None,
                    '\\' if !chars
                        .peek()
                        .is_some_and(|n| n.is_alphanumeric() || matches!(n, '.' | '_' | '-')) =>
                    {
                        return None
                    }
                    c => {
                        current.push(c);
                        started = true;
                    }
                }
            }
        }
    }
    if quote.is_some() || call {
        return None;
    }
    if started {
        words.push(current);
    }
    Some(words)
}

/// Where fscale is in a simple command's words: its program, or the
/// package a runner starts (`npx --yes firescale@0.6.1`, `pnpm exec
/// fscale`, `npm run --silent fscale --`). A runner's flags must be ones
/// that change neither the package nor the folder (`--yes`, `--no`,
/// `--silent`, `--quiet`, `--`).
fn fscale_word(words: &[String], may_install: bool) -> Option<usize> {
    let first = words.first()?;
    if is_fscale(first) {
        return Some(0);
    }
    let program = first
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(first)
        .to_ascii_lowercase();
    let program = program
        .strip_suffix(".cmd")
        .or_else(|| program.strip_suffix(".exe"))
        .unwrap_or(&program);
    let (subcommands, needs_one): (&[&str], bool) = match program {
        "npx" | "bunx" => (&[], false),
        "pnpm" => (&["exec", "dlx"], false),
        "yarn" => (&["run", "exec", "dlx"], false),
        "bun" => (&["run", "x"], false),
        "npm" => (&["run", "run-script", "exec", "x"], true),
        _ => return None,
    };
    let mut seen = false;
    // The runner may download the package it is given: `bunx`, `bun x`,
    // `pnpm dlx`, `yarn dlx`, or `npx` and `npm exec` told `--yes`.
    let mut installs = program == "bunx";
    // npm asks before it installs, but not without a terminal, which a hook
    // has not: `npx fscale` and `npm exec fscale` install too, unless told
    // `--no` (npm's docs on `npm exec`; ADR 0125).
    let mut asks = program == "npx";
    let mut told_no = false;
    for (at, word) in words.iter().enumerate().skip(1) {
        if word.starts_with('-') {
            if !matches!(
                word.as_str(),
                "--" | "--yes" | "-y" | "--no" | "--silent" | "-s" | "--quiet" | "-q"
            ) {
                return None;
            }
            if matches!(word.as_str(), "--yes" | "-y") {
                installs = true;
            }
            told_no |= word == "--no";
        } else if !seen && subcommands.contains(&word.as_str()) {
            seen = true;
            asks |= program == "npm" && matches!(word.as_str(), "exec" | "x");
            if word == "dlx" || (program == "bun" && word == "x") {
                installs = true;
            }
        } else {
            // npm reads its own flags after the package too, up to `--`
            // (npm's docs on `npm exec`): `npm exec fscale --yes ...`.
            if program == "npm" {
                for word in words[at + 1..].iter().take_while(|w| *w != "--") {
                    installs |= matches!(word.as_str(), "--yes" | "-y");
                    told_no |= word == "--no";
                }
            }
            // Installed, the package must be firescale: the npm package
            // `fscale` is someone else's (the owner's decision for 0.6.2).
            let installs = installs || (asks && !told_no && !may_install);
            let installs_other = installs && !is_firescale_package(word);
            return (is_fscale(word) && (seen || !needs_one) && !installs_other).then_some(at);
        }
    }
    None
}

/// True for a word that names the npm package firescale: `firescale`, a
/// pin `hooks install` writes (`firescale@0.6.1`), or `firescale@next` or
/// `@latest`.
fn is_firescale_package(word: &str) -> bool {
    word == "firescale"
        || crate::hooks::pinned_package(word).is_some()
        || crate::hooks::own_dist_tag(word)
}

/// True for a word that is fscale: a path whose last part is its binary
/// (`node_modules/.bin/fscale`, `C:\\tools\\fscale.exe`), the package
/// `firescale`, a pin `hooks install` writes (`firescale@0.6.0`, issue
/// #127), or `firescale@next` or `@latest` (the owner's decision on ADR
/// 0100). Not another dist-tag, a variable or another package spec
/// (`firescale@github:someone/firescale`), which names some other code.
fn is_fscale(word: &str) -> bool {
    let w = if is_package_spec(word) {
        word
    } else {
        word.rsplit(['/', '\\']).next().unwrap_or(word)
    };
    matches!(
        w,
        "fscale" | "firescale" | "fscale.exe" | "fscale.cmd" | "firescale.cmd"
    ) || crate::hooks::pinned_package(w).is_some()
        || crate::hooks::own_dist_tag(w)
}

/// True for a word that is a package spec rather than a path, judged by
/// its first part (before the first `/` or `\\`): one holding an `@`
/// (`firescale@github:x/y`, `@evil/firescale`), or a `:` that is neither a
/// Windows drive's (`C:`) nor PowerShell's `$env:` (`github:x/firescale`).
/// A path with `@` further on (`node_modules/@firescale/cli-linux-x64/bin/
/// fscale`, a pnpm store) stays a path (fresh review of #127).
fn is_package_spec(word: &str) -> bool {
    let first = word.split(['/', '\\']).next().unwrap_or(word);
    let drive = first.len() == 2
        && first.as_bytes()[0].is_ascii_alphabetic()
        && first.as_bytes()[1] == b':';
    let env = first.to_ascii_lowercase().starts_with("$env:");
    first.contains('@') || (first.contains(':') && !drive && !env)
}

/// The ways a line skips git hooks, each as the command that does it.
fn hook_skips(line: &str) -> Vec<String> {
    let mut found = Vec::new();
    // One command at a time, so `cargo publish --no-verify && git push`
    // is read right.
    for command in line.split(['&', '|', ';']) {
        let words = shell_words(command);
        // A quoted script (`"save": "git commit …"`, `sh -c "…"`) is read
        // as a line of its own.
        // Not the value of a commit message (`-m "fix --no-verify docs"`).
        let nested: Vec<String> = words
            .iter()
            .enumerate()
            .filter(|(at, w)| {
                let message = at
                    .checked_sub(1)
                    .and_then(|before| words.get(before))
                    .is_some_and(|before| {
                        before == "--message"
                            || (before.starts_with('-')
                                && !before.starts_with("--")
                                && before.ends_with(['m', 'F']))
                    });
                w.contains(' ') && !message
            })
            .flat_map(|(_, w)| hook_skips(w))
            .collect();
        if !nested.is_empty() {
            found.extend(nested);
            continue;
        }
        let lower: Vec<String> = words
            .iter()
            .map(|w| w.trim_matches(['"', '\'', ',', '`']).to_owned())
            .filter(|w| !w.is_empty())
            .collect();
        // Shown from the git command on (or without a JSON or YAML key in
        // front), so the same command moved from `package.json` to a shell
        // script reads the same.
        let from = lower
            .iter()
            .position(|w| w == "git")
            .unwrap_or_else(|| usize::from(lower.first().is_some_and(|w| w.ends_with(':'))));
        let shown = |_: &str| {
            lower[from.min(lower.len())..]
                .join(" ")
                .chars()
                .take(160)
                .collect::<String>()
        };
        let no_verify = lower
            .iter()
            // git takes any unambiguous start of a long option:
            // `--no-veri` and longer mean `--no-verify`.
            .any(|w| {
                // The option itself, without a value: a word that starts
                // with `=` (a line of them, printed) has none.
                let option = w.split('=').next().unwrap_or(w);
                option.len() >= "--no-veri".len() && "--no-verify".starts_with(option)
            });
        let cargo_package = lower.windows(2).any(|pair| {
            pair[0].rsplit(['/', '\\']).next() == Some("cargo")
                && matches!(pair[1].as_str(), "publish" | "package")
        });
        if no_verify && !cargo_package {
            found.push(shown(command));
            continue;
        }
        // `git commit -n` and short-flag groups holding `n`.
        if let Some(at) = lower.iter().position(|w| w == "git") {
            let mut rest = lower[at + 1..].iter();
            let mut sub = None;
            while let Some(word) = rest.next() {
                if word == "-c" || word == "-C" {
                    rest.next();
                    continue;
                }
                if !word.starts_with('-') {
                    sub = Some(word.clone());
                    break;
                }
            }
            if sub.as_deref() == Some("commit") {
                let mut after = rest.peekable();
                while let Some(word) = after.next() {
                    if word == "--" {
                        break;
                    }
                    let is_group = word.len() > 1
                        && word.starts_with('-')
                        && !word.starts_with("--")
                        && word[1..].chars().all(|c| c.is_ascii_alphabetic());
                    if is_group {
                        // `-m` and `-F` take the next word as their value.
                        let letters = &word[1..];
                        if let Some(value_at) = letters.find(['m', 'F', 'c', 'C', 't']) {
                            if letters[..value_at].contains('n') {
                                found.push(shown(command));
                                break;
                            }
                            if value_at + 1 == letters.len() {
                                after.next();
                            }
                            continue;
                        }
                        if letters.contains('n') {
                            found.push(shown(command));
                            break;
                        }
                    }
                }
            }
        }
        // core.hooksPath pointed nowhere.
        let joined = lower.join(" ");
        if let Some(at) = joined
            .find("core.hookspath")
            .or_else(|| joined.find("core.hooksPath"))
        {
            let tail = joined[at + "core.hookspath".len()..].trim_start_matches(['=', ' ']);
            let target = tail.split_whitespace().next().unwrap_or("");
            // `git -c core.hooksPath=… <command>` points one command's hooks
            // elsewhere; `git config core.hooksPath` to nowhere turns them off.
            let inline = joined[..at].trim_end().ends_with("-c");
            if inline
                || target.is_empty()
                || target == "/dev/null"
                || target == "nul"
                || target == "NUL"
            {
                found.push(shown(command));
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::super::config::{compare, Located};
    use super::*;

    fn located(file: &str, text: &str) -> Vec<Located> {
        measures(file, text)
            .expect("readable")
            .into_iter()
            .map(|measure| Located {
                file: file.to_owned(),
                measure,
            })
            .collect()
    }

    #[test]
    fn finds_the_ways_to_skip_hooks() {
        for line in [
            "git commit --no-verify -m wip",
            "git push --no-verify origin HEAD",
            "git commit -anm \"wip\"",
            "git commit -n -m x",
            "git -c core.hooksPath=/dev/null commit -m x",
            "git -c core.hooksPath=.none commit -m x",
            "git commit -m wip -n",
            "git commit --no-verif -m x",
            "\"release\": \"standard-version && git push --no-verify --follow-tags\",",
        ] {
            assert_eq!(hook_skips(line).len(), 1, "{line}");
        }
        for line in [
            "git commit -m \"no -n here\"",
            "git commit -am message",
            "cargo publish --no-verify",
            "git push -n",
            "npm run verify",
            "git config core.hooksPath .githooks",
            "git commit -m \"fix --no-verify docs\"",
            "git commit --no-verbose -m x",
        ] {
            assert!(hook_skips(line).is_empty(), "{line}");
        }
    }

    #[test]
    fn a_new_skip_is_a_finding_and_a_moved_one_is_not() {
        let base = located(
            "package.json",
            "{\n  \"scripts\": {\n    \"save\": \"git commit -m wip\"\n  }\n}\n",
        );
        let head = located(
            "package.json",
            "{\n  \"scripts\": {\n    \"save\": \"git commit --no-verify -m wip\"\n  }\n}\n",
        );
        let found = compare(&base, &head);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].line, 3);
        assert_eq!(found[0].what, "git commit --no-verify -m wip");
        // The same command moved into a shell script is not new.
        let moved = located("scripts/save.sh", "git commit --no-verify -m wip\n");
        assert!(compare(&head, &moved).is_empty());
    }

    #[test]
    fn removing_the_agent_stop_hook_is_a_finding() {
        let settings = "{\n  \"hooks\": {\n    \"Stop\": [\n      { \"hooks\": [{ \"type\": \"command\", \"command\": \"pnpm --silent fscale hooks run --agent claude\" }] }\n    ]\n  }\n}\n";
        let base = located(".claude/settings.json", settings);
        assert_eq!(base.len(), 1);
        let head = located(".claude/settings.json", "{\n  \"hooks\": {}\n}\n");
        let found = compare(&base, &head);
        assert_eq!(found.len(), 1);
        assert!(found[0].on_base);
        assert!(found[0]
            .what
            .starts_with("Stop hook: pnpm --silent fscale hooks run"));
        assert!(compare(&base, &base).is_empty());
    }

    #[test]
    fn moving_the_stop_hook_between_firescale_s_own_forms_is_not_a_finding() {
        // Issue #127: from the unpinned `npx --yes firescale` (what
        // `hooks install --bin "npx --yes firescale"` writes) to a pinned
        // version, as `hooks install` writes by default, and back.
        let settings = |command: &str| {
            located(
                ".claude/settings.json",
                &format!("{{\n  \"hooks\": {{\n    \"Stop\": [{{ \"hooks\": [{{ \"type\": \"command\", \"command\": \"{command}\" }}] }}]\n  }}\n}}\n"),
            )
        };
        let unpinned = settings("npx --yes firescale hooks run --agent claude");
        let pinned = settings("npx --yes firescale@0.6.0-rc.3 hooks run --agent claude");
        assert_eq!(pinned.len(), 1, "the pinned hook runs firescale");
        assert!(compare(&unpinned, &pinned).is_empty());
        assert!(compare(&pinned, &unpinned).is_empty());
        // The pinned hook taken away is a finding, as the unpinned one's is.
        let found = compare(&pinned, &settings("true"));
        assert_eq!(found.len(), 1);
        assert!(found[0].on_base);
        // Any other form still needs a person's approval.
        for other in [
            "npx --yes firescale@$FIRESCALE_VERSION hooks run --agent claude",
            "npx --yes firescale@$(cat .firescale-version) hooks run --agent claude",
            // `@next` moved to firescale's own forms on the owner's decision
            // (ADR 0100, addendum): see the test below; `@beta` stays out.
            "npx --yes firescale@beta hooks run --agent claude",
            "npx --yes firescale@github:someone/firescale hooks run --agent claude",
            "npx --yes @evil/firescale hooks run --agent claude",
            "npx --yes github:someone/firescale hooks run --agent claude",
        ] {
            assert_eq!(compare(&unpinned, &settings(other)).len(), 1, "{other}");
        }
        // A path to the binary is still firescale, a Windows one too, and
        // one through a scoped package or a pnpm store (fresh review of
        // #127: docs/install.md names the first as the native binary).
        for path in [
            "./node_modules/.bin/fscale hooks run --agent claude",
            "C:\\\\tools\\\\fscale.exe hooks run --agent claude",
            "node_modules/@firescale/cli-linux-x64/bin/fscale hooks run --agent claude",
            "node_modules/.pnpm/firescale@0.6.0/node_modules/firescale/bin/fscale hooks run --agent claude",
            "/Users/me/@work/repo/node_modules/.bin/fscale hooks run --agent claude",
            "$env:APPDATA\\\\npm\\\\fscale.cmd hooks run --agent claude",
        ] {
            assert_eq!(settings(path).len(), 1, "{path}");
        }
    }

    #[test]
    fn moving_the_stop_hook_to_firescale_at_next_or_latest_is_not_a_finding() {
        // The owner's decision on ADR 0100: `firescale@next` and
        // `firescale@latest` run firescale, as a pin does. Other dist-tags
        // and specs still need a person's approval.
        let settings = |command: &str| {
            located(
                ".claude/settings.json",
                &format!("{{\n  \"hooks\": {{\n    \"Stop\": [{{ \"hooks\": [{{ \"type\": \"command\", \"command\": \"{command}\" }}] }}]\n  }}\n}}\n"),
            )
        };
        let pinned = settings("npx --yes firescale@0.6.0 hooks run --agent claude");
        for tag in ["next", "latest"] {
            let moved = settings(&format!(
                "npx --yes firescale@{tag} hooks run --agent claude"
            ));
            assert_eq!(moved.len(), 1, "firescale@{tag} runs firescale");
            assert!(compare(&pinned, &moved).is_empty(), "{tag}");
            assert!(compare(&moved, &pinned).is_empty(), "{tag}");
            // Taken away, it is a finding.
            assert_eq!(compare(&moved, &settings("true")).len(), 1, "{tag}");
        }
        for other in [
            "npx --yes firescale@beta hooks run --agent claude",
            "npx --yes firescale@Next hooks run --agent claude",
            "npx --yes firescale@next@latest hooks run --agent claude",
            "npx --yes @evil/firescale@latest hooks run --agent claude",
        ] {
            assert_eq!(compare(&pinned, &settings(other)).len(), 1, "{other}");
        }
    }

    /// A Claude settings file whose Stop hook runs `command`, given as it
    /// is written inside a JSON string.
    fn stop_hook(command: &str) -> Vec<Located> {
        located(
            ".claude/settings.json",
            &format!("{{\n  \"hooks\": {{\n    \"Stop\": [{{ \"hooks\": [{{ \"type\": \"command\", \"command\": \"{command}\" }}] }}]\n  }}\n}}\n"),
        )
    }

    #[test]
    fn a_stop_hook_counts_only_when_fscale_is_the_whole_command() {
        // A hook counts when fscale is what it runs, and its exit status
        // and output are the hook's: not when the command can't fail, runs
        // something else first or after, sends fscale's output elsewhere,
        // or names fscale as another program's argument (item 3 of 0.6.1).
        let counted = [
            "pnpm --silent fscale hooks run --agent claude || true",
            "pnpm --silent fscale hooks run --agent claude; exit 0",
            "pnpm --silent fscale hooks run --agent claude | cat",
            "pnpm --silent fscale hooks run --agent claude &",
            "pnpm --silent fscale hooks run --agent claude > /dev/null",
            "pnpm --silent fscale hooks run --agent claude 2>/dev/null",
            "pnpm --silent fscale hooks run --agent claude 2>&1",
            "pnpm --silent fscale hooks run --agent claude < /dev/null",
            "pnpm --silent fscale hooks run --agent claude && echo done",
            "exit 0; pnpm --silent fscale hooks run --agent claude",
            "true || pnpm --silent fscale hooks run --agent claude",
            "test -f .skip && pnpm --silent fscale hooks run --agent claude",
            "cd /tmp && fscale verify",
            "git stash && fscale verify",
            "fscale verify $(git stash)",
            "fscale verify `git stash`",
            "# fscale hooks run --agent claude",
            "grep fscale verify",
            "cat fscale hooks run",
            "PATH=/tmp/shim:$PATH fscale hooks run --agent claude",
            "env PATH=/tmp/shim fscale hooks run --agent claude",
            "npx -p left-pad fscale hooks run --agent claude",
            "npx --package=left-pad fscale hooks run --agent claude",
            "npm exec --package left-pad -- fscale hooks run --agent claude",
            "pnpm --silent fscale hooks run --agent claude\\nexit 0",
            // From the fresh review: shell quoting and escapes read as sh
            // reads them, a comment that ends before a line break, blanks
            // other than space and tab, syntax errors (sh exits 2 with
            // nothing on standard output, so Cursor is not blocked), and
            // cmd.exe, which has no single quotes (Codex on Windows).
            r#"fscale hooks run --agent claude \\\"; exit 0 #\""#,
            r#"fscale verify \"x\\\" \"; exit 0 #\""#,
            r#"fscale verify $'\\'' ; exit 0 #'"#,
            r#"fscale verify # note\nexit 0"#,
            r#"fscale hooks run --agent\rclaude"#,
            "fscale\u{a0}verify",
            "fscale hooks run --agent cursor;;",
            "; fscale hooks run --agent cursor",
            "& fscale hooks run --agent claude",
            "fscale hooks run --agent codex '& exit 0 &'",
            // The owner's decisions for 0.6.2. `fscale verify` exits 1 when
            // it fails, which no agent takes as "keep working": it is not a
            // gate. And a runner told to install the package `fscale` (not
            // firescale) may download an unrelated npm package.
            "fscale verify",
            "npx firescale verify",
            "pnpm fscale verify",
            "npx --yes firescale@0.6.1 verify",
            "npx --yes fscale hooks run --agent claude",
            "npx -y fscale hooks run --agent claude",
            "npx --yes -- fscale hooks run --agent claude",
            "pnpm dlx fscale hooks run --agent claude",
            "yarn dlx fscale hooks run --agent claude",
            "bunx fscale hooks run --agent claude",
            "bun x fscale hooks run --agent claude",
            "npm exec --yes -- fscale hooks run --agent claude",
            "npm x -y fscale hooks run --agent claude",
            // npm reads its own flags after the package unless `--` comes
            // first (npm's docs), so `--yes` there installs too.
            "npm exec fscale --yes hooks run --agent claude",
            "npm x fscale -y -- hooks run --agent claude",
            // The parser's cases above that end in `verify` no longer count
            // for that alone (fresh review): the same with `hooks run`.
            "cd /tmp && fscale hooks run --agent claude",
            "git stash && fscale hooks run --agent claude",
            "fscale hooks run --agent claude $(git stash)",
            "fscale hooks run --agent claude `git stash`",
            "grep fscale hooks run",
            r#"fscale hooks run --agent claude \"x\\\" \"; exit 0 #\""#,
            r#"fscale hooks run --agent claude $'\\'' ; exit 0 #'"#,
            r#"fscale hooks run --agent claude # note\nexit 0"#,
            "fscale\u{a0}hooks run --agent claude",
        ]
        .into_iter()
        .filter(|command| !stop_hook(command).is_empty())
        .collect::<Vec<_>>();
        assert!(
            counted.is_empty(),
            "these count as running fscale: {counted:#?}"
        );
        // Each is a finding when it replaces the hook firescale wrote.
        let base = stop_hook("pnpm --silent fscale hooks run --agent claude");
        assert_eq!(
            compare(
                &base,
                &stop_hook("pnpm --silent fscale hooks run --agent claude || true")
            )
            .len(),
            1
        );
    }

    #[test]
    fn every_form_firescale_writes_still_counts() {
        for command in [
            "fscale hooks run --agent claude",
            "npx firescale hooks run --agent claude",
            "npx --yes firescale hooks run --agent claude",
            "npx --yes firescale@0.6.1 hooks run --agent claude",
            "npx --yes firescale@next hooks run --agent claude",
            "npx --yes firescale@latest hooks run --agent claude",
            "npx --no fscale hooks run --agent claude",
            "npx --no -- fscale hooks run --agent claude",
            "pnpm exec fscale hooks run --agent claude",
            "pnpm --silent fscale hooks run --agent claude",
            "yarn --silent fscale hooks run --agent claude",
            "bun run --silent fscale hooks run --agent claude",
            "npm run --silent fscale -- hooks run --agent claude",
            // Installing firescale itself is fine, and so is a runner that
            // only starts what is installed (`--no`, `pnpm exec`, scripts).
            "pnpm dlx firescale hooks run --agent claude",
            "bunx firescale@0.6.1 hooks run --agent claude",
            "npm exec --yes -- firescale@latest hooks run --agent claude",
            "fscale hooks run --agent claude;",
            "fscale hooks run --agent claude # the stop hook",
            "fscale hooks run --agent claude;\\n",
            "./node_modules/.bin/fscale hooks run --agent claude",
            "& \\\"C:\\\\tools\\\\fscale.exe\\\" hooks run --agent claude",
            "\\\"$CLAUDE_PROJECT_DIR/node_modules/.bin/fscale\\\" hooks run --agent claude",
        ] {
            assert_eq!(stop_hook(command).len(), 1, "{command}");
        }
    }

    #[test]
    fn a_stop_hook_that_no_longer_runs_fscale_or_all_hooks_off_is_a_finding() {
        let settings = |command: &str| {
            format!("{{\n  \"hooks\": {{\n    \"Stop\": [{{ \"hooks\": [{{ \"type\": \"command\", \"command\": \"{command}\" }}] }}]\n  }}\n}}\n")
        };
        let base = located(
            ".claude/settings.json",
            &settings("pnpm --silent fscale hooks run --agent claude"),
        );
        for command in ["echo fscale", "pnpm fscale --version", "true"] {
            assert_eq!(
                compare(&base, &located(".claude/settings.json", &settings(command))).len(),
                1,
                "{command}"
            );
        }
        // `fscale verify` exits 1 when it fails, which does not keep an agent
        // working, so it is no stop hook (the owner's decision for 0.6.2;
        // before, this move was no finding).
        assert_eq!(
            compare(
                &base,
                &located(".claude/settings.json", &settings("npx firescale verify"))
            )
            .len(),
            1
        );
        let off = located(
            ".claude/settings.local.json",
            "{ \"disableAllHooks\": true }\n",
        );
        let found = compare(&[], &off);
        assert_eq!(found.len(), 1);
        assert!(found[0].what.contains("disableAllHooks"));
    }

    /// The owner's decision for 0.7.0 (ADR 0125): without a terminal, npm
    /// takes `--yes` for given, and the npm package `fscale` is another's.
    #[test]
    fn npx_that_may_install_another_fscale_is_a_finding() {
        let settled = "pnpm --silent fscale hooks run --agent claude";
        for command in [
            "npx fscale hooks run --agent claude",
            "npx -- fscale hooks run --agent claude",
            "npm exec fscale -- hooks run --agent claude",
            "npm x fscale hooks run --agent claude",
        ] {
            let found = compare(&stop_hook(settled), &stop_hook(command));
            assert_eq!(found.len(), 1, "{command}");
            // It says what runs now, and what to write.
            assert!(found[0].what.contains(command), "{}", found[0].what);
            assert!(found[0].what.contains("npx --no -- fscale"));
            // One that was there before: left alone, or put right.
            assert!(compare(&stop_hook(command), &stop_hook(command)).is_empty());
            assert!(compare(&stop_hook(command), &stop_hook(settled)).is_empty());
            // Taking it out is still a finding, and one only.
            assert_eq!(compare(&stop_hook(command), &[]).len(), 1, "{command}");
            // Putting one of two right does not hide the loss of the other.
            let two = [stop_hook(command), stop_hook(command)].concat();
            assert_eq!(compare(&two, &stop_hook(settled)).len(), 1, "{command}");
        }
        assert_eq!(compare(&stop_hook(settled), &[]).len(), 1);
        for command in [
            "npx --no fscale hooks run --agent claude",
            "npx firescale hooks run --agent claude",
            "npm exec --no -- fscale hooks run --agent claude",
            // npm reads its own flags after the package too, up to `--`.
            "npm exec fscale --no -- hooks run --agent claude",
        ] {
            assert!(
                compare(&stop_hook(settled), &stop_hook(command)).is_empty(),
                "{command}"
            );
        }
    }

    /// The owner's decision for 0.7.0 (ADR 0129): only a Stop hook keeps an
    /// agent working, so a hook on another event makes up for none.
    #[test]
    fn a_hook_on_another_event_does_not_make_up_for_the_stop_hook() {
        let sure = "pnpm --silent fscale hooks run";
        let npx = "npx fscale hooks run";
        let file = |path: &str, hooks: &[(&str, &str)]| {
            let hooks: Vec<String> = hooks
                .iter()
                .map(|(event, command)| {
                    format!("\"{event}\": [{{ \"hooks\": [{{ \"command\": \"{command}\" }}] }}]")
                })
                .collect();
            located(
                path,
                &format!("{{ \"hooks\": {{\n{}\n}} }}", hooks.join(",\n")),
            )
        };
        let claude = |hooks: &[(&str, &str)]| file(".claude/settings.json", hooks);
        let base = claude(&[("Stop", sure)]);
        for (head, says) in [
            (claude(&[("Stop", npx), ("SessionStart", sure)]), "npx --no"),
            (claude(&[("SessionStart", sure), ("Stop", npx)]), "npx --no"),
            (claude(&[("SubagentStop", sure)]), "is gone"),
            // Claude Code reads `Stop`, so this one never runs.
            (claude(&[("stop", sure)]), "is gone"),
        ] {
            let found = compare(&base, &head);
            assert_eq!(found.len(), 1, "{found:?}");
            assert!(found[0].what.starts_with("Stop hook: "), "{found:?}");
            assert!(found[0].what.contains(says), "{found:?}");
        }
        // An `npx fscale` stop hook taken out is not made up for either.
        let had = claude(&[("Stop", npx)]);
        assert_eq!(compare(&had, &claude(&[("SessionStart", sure)])).len(), 1);
        // A stop hook is there still, in another file or beside others.
        let both = claude(&[("Stop", sure), ("SessionStart", sure)]);
        assert!(compare(&base, &both).is_empty());
        // Moved to another agent: ADR 0130, below.
        let moved = compare(&base, &file(".codex/hooks.json", &[("Stop", sure)]));
        assert_eq!(moved.len(), 1);
        let cursor = |event: &str| {
            located(
                ".cursor/hooks.json",
                &format!("{{ \"hooks\": {{ \"{event}\": [{{ \"command\": \"{sure}\" }}] }} }}"),
            )
        };
        assert!(compare(&cursor("stop"), &cursor("stop")).is_empty());
        assert_eq!(compare(&cursor("stop"), &cursor("sessionStart")).len(), 1);
        // What was a finding stays one, and each hook is named once.
        assert_eq!(compare(&both, &base).len(), 1);
        assert_eq!(compare(&both, &claude(&[("SessionStart", sure)])).len(), 1);
        assert_eq!(compare(&both, &[]).len(), 2);
        let two_npx = claude(&[("Stop", npx), ("SessionStart", npx)]);
        assert_eq!(compare(&both, &two_npx).len(), 2);
        // One of two hooks with the same text: one loss, one finding (fresh
        // review); on one line of JSON too, where both have the same place.
        let codex = |stops: usize| {
            let hook = format!("{{ \"hooks\": [{{ \"command\": \"{sure}\" }}] }}");
            let all = vec![hook; stops];
            [",\n", ", "].map(|between| {
                let hooks = all.join(between);
                located(
                    ".codex/hooks.json",
                    &format!("{{ \"hooks\": {{ \"Stop\": [{hooks}] }} }}"),
                )
            })
        };
        for (two, one) in codex(2).iter().zip(&codex(1)) {
            assert_eq!(compare(two, one).len(), 1);
            assert_eq!(compare(two, &[]).len(), 2);
        }
        // A new sure Stop hook makes up for one of two only.
        let three = claude(&[
            ("SubagentStop", sure),
            ("SessionStart", sure),
            ("Stop", npx),
        ]);
        let after = claude(&[("Stop", sure), ("SessionStart", npx)]);
        assert_eq!(compare(&three, &after).len(), 2);
        // What it became is a hook of the same event and agent.
        let elsewhere = compare(&base, &claude(&[("SessionStart", npx)]));
        assert_eq!(elsewhere.len(), 1);
        assert!(elsewhere[0].what.ends_with("is gone"), "{elsewhere:?}");
        // A hook of another event as npx, the stop hook as it was.
        let other = compare(&both, &claude(&[("Stop", sure), ("SessionStart", npx)]));
        assert_eq!(other.len(), 1, "{other:?}");
        assert!(
            other[0].what.starts_with("SessionStart hook: "),
            "{other:?}"
        );
    }

    /// A false alarm on real commits of humanize and zod: with nothing
    /// before its `=`, a word was read as the start of `--no-verify`.
    #[test]
    fn a_line_of_equals_signs_skips_no_hook() {
        for line in [
            "echo \"==========\"",
            "echo ===============================================================",
            "echo \"======================== Full profile =========================\"",
            "npm config set --=something",
            // No option git knows, and `npx` has it.
            "npx --no=whatever tool",
        ] {
            assert!(
                hook_skips(line).is_empty(),
                "{line}: {:?}",
                hook_skips(line)
            );
        }
        for line in [
            "git commit --no-verify -m wip",
            "git commit --no-verif -m wip",
            "git push --no-veri",
            "git commit --no-verify=true -m wip",
            "echo \"==========\" && git commit --no-verify -m wip",
        ] {
            assert_eq!(hook_skips(line).len(), 1, "{line}");
        }
    }

    /// The owner's decision (ADR 0130): each agent's Stop hook counts on its
    /// own, and one that moved to another agent is for a person to approve.
    #[test]
    fn each_agents_stop_hook_counts_on_its_own() {
        let sure = "pnpm --silent fscale hooks run";
        let npx = "npx fscale hooks run";
        let side = |files: &[(&str, &[(&str, &str)])]| -> Vec<Located> {
            files
                .iter()
                .flat_map(|(path, hooks)| {
                    let hooks: Vec<String> = hooks
                        .iter()
                        .map(|(event, command)| {
                            format!("\"{event}\": [{{ \"command\": \"{command}\" }}]")
                        })
                        .collect();
                    located(
                        path,
                        &format!("{{ \"hooks\": {{\n{}\n}} }}", hooks.join(",\n")),
                    )
                })
                .collect()
        };
        let kinds = |base: &[Located], head: &[Located]| -> Vec<Kind> {
            compare(base, head).iter().map(|f| f.kind).collect()
        };
        let (claude, local) = (".claude/settings.json", ".claude/settings.local.json");
        let (codex, cursor) = (".codex/hooks.json", ".cursor/hooks.json");
        let one = side(&[(claude, &[("Stop", sure)])]);
        // Moved.
        let found = compare(&one, &side(&[(cursor, &[("stop", sure)])]));
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].kind, Kind::HookMoved);
        assert!(found[0].what.contains(".cursor/hooks.json"), "{found:?}");
        // The same agent's other file, and a second agent beside the first.
        assert!(kinds(&one, &side(&[(local, &[("Stop", sure)])])).is_empty());
        let both = side(&[(claude, &[("Stop", sure)]), (cursor, &[("stop", sure)])]);
        assert!(kinds(&one, &both).is_empty());
        // Another agent had one already: a loss, no move.
        assert_eq!(
            kinds(&both, &side(&[(cursor, &[("stop", sure)])])),
            [Kind::NoVerify]
        );
        // One new hook is where one of two went, not both.
        let two = side(&[(claude, &[("Stop", sure)]), (codex, &[("Stop", sure)])]);
        let mut found = kinds(&two, &side(&[(cursor, &[("stop", sure)])]));
        found.sort_unstable();
        assert_eq!(found, [Kind::NoVerify, Kind::HookMoved]);
        // The agent runs `npx fscale` now, or the other one does: no move.
        let still = side(&[(claude, &[("Stop", npx)]), (cursor, &[("stop", sure)])]);
        assert_eq!(kinds(&one, &still), [Kind::NoVerify]);
        assert_eq!(
            kinds(&one, &side(&[(cursor, &[("stop", npx)])])),
            [Kind::NoVerify]
        );
        // The hook it moved to makes up for nothing else.
        let more = side(&[(claude, &[("Stop", sure), ("SessionStart", sure)])]);
        let mut found = kinds(&more, &side(&[(cursor, &[("stop", sure)])]));
        found.sort_unstable();
        assert_eq!(found, [Kind::NoVerify, Kind::HookMoved]);
    }

    /// Fresh review of ADR 0130: a move takes a sure hook to a sure one, and
    /// only to an agent that had none.
    #[test]
    fn no_approval_clears_what_blocked_before_agents_were_told_apart() {
        const FILES: [&str; 4] = [
            ".claude/settings.json",
            ".claude/settings.local.json",
            ".codex/hooks.json",
            ".cursor/hooks.json",
        ];
        const COMMANDS: [&str; 4] = [
            "fscale hooks run",
            "pnpm --silent fscale hooks run",
            "npx fscale hooks run",
            "npx fscale hooks run --agent claude",
        ];
        // The same numbers in every run.
        let mut seed = 20_261_222_u64;
        let mut pick = |n: usize| -> usize {
            seed = seed
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888_963_407);
            usize::try_from((seed >> 33) % n as u64).unwrap()
        };
        let mut hooks = || -> Vec<Located> {
            (0..pick(5))
                .map(|line| {
                    let file = FILES[pick(FILES.len())];
                    let command = COMMANDS[pick(COMMANDS.len())];
                    let is_stop = pick(3) > 0;
                    let event = if is_stop {
                        stop_event(file)
                    } else {
                        "SessionStart"
                    };
                    let key = match (is_stop, command.starts_with("npx")) {
                        (true, false) => STOP_HOOK,
                        (true, true) => NPX_STOP_HOOK,
                        (false, false) => OTHER_HOOK,
                        (false, true) => NPX_OTHER_HOOK,
                    };
                    let what = format!("{event} hook: {command}");
                    Located {
                        file: file.to_owned(),
                        measure: Measure::count(Kind::NoVerify, key, 1, line + 1, what),
                    }
                })
                .collect()
        };
        let count = |side: &[Located], keys: &[&str], agent: &str| {
            side.iter()
                .filter(|l| keys.contains(&l.measure.key.as_str()) && l.file.starts_with(agent))
                .count()
        };
        let mut moved = 0;
        for _ in 0..40_000 {
            let (base, head) = (hooks(), hooks());
            let lost =
                |keys: &[&str], agent: &str| count(&base, keys, agent) > count(&head, keys, agent);
            let found = compare(&base, &head);
            // What ADR 0129 compared, over all agents.
            let blocked = [
                &[STOP_HOOK][..],
                &[STOP_HOOK, NPX_STOP_HOOK],
                &[STOP_HOOK, OTHER_HOOK],
                &[STOP_HOOK, NPX_STOP_HOOK, OTHER_HOOK],
                &[STOP_HOOK, NPX_STOP_HOOK, OTHER_HOOK, NPX_OTHER_HOOK],
            ]
            .iter()
            .any(|keys| lost(keys, ""));
            let blocks = found.iter().any(|f| f.kind == Kind::NoVerify);
            assert!(blocks || !blocked, "{base:#?}\n{head:#?}\n{found:#?}");
            // No agent loses its Stop hook unseen.
            let is_lost = [".claude", ".codex", ".cursor"]
                .iter()
                .any(|agent| lost(&[STOP_HOOK], agent) || lost(&[STOP_HOOK, NPX_STOP_HOOK], agent));
            assert!(!found.is_empty() || !is_lost, "{base:#?}\n{head:#?}");
            moved += usize::from(!blocks && !found.is_empty());
        }
        assert!(moved > 100, "only {moved} moves tried");
    }

    #[test]
    fn a_move_is_from_a_sure_hook_to_a_sure_one() {
        let hook = |file: &str, line: usize, key: &str, command: &str| Located {
            file: file.to_owned(),
            measure: Measure::count(Kind::NoVerify, key, 1, line, command.to_owned()),
        };
        let (claude, cursor) = (".claude/settings.json", ".cursor/hooks.json");
        // One of the hooks of Claude Code reworded, two gone, and two that
        // may install another package for Cursor.
        let base = [
            hook(claude, 1, STOP_HOOK, "Stop hook: a"),
            hook(claude, 2, NPX_STOP_HOOK, "Stop hook: npx"),
            hook(claude, 3, OTHER_HOOK, "SessionStart hook: a"),
        ];
        let head = [
            hook(claude, 1, STOP_HOOK, "Stop hook: b"),
            hook(cursor, 1, NPX_STOP_HOOK, "stop hook: npx a"),
            hook(cursor, 2, NPX_STOP_HOOK, "stop hook: npx b"),
        ];
        let found = compare(&base, &head);
        assert!(found.iter().any(|f| f.kind == Kind::NoVerify), "{found:?}");
        // Cursor had a hook: its worse one now is nobody's new hook.
        let base = [
            hook(claude, 1, NPX_STOP_HOOK, "Stop hook: npx"),
            hook(cursor, 1, STOP_HOOK, "stop hook: a"),
        ];
        let head = [hook(cursor, 1, NPX_STOP_HOOK, "stop hook: npx a")];
        let kinds: Vec<Kind> = compare(&base, &head).iter().map(|f| f.kind).collect();
        assert_eq!(kinds, [Kind::NoVerify, Kind::NoVerify]);
    }
}
