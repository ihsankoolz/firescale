//! Production code that asks whether a test is running (ADR 0121): report
//! only. Python, JavaScript/TypeScript and Rust.
//!
//! Code that behaves one way under the tests and another way for its users
//! passes every test. It has to ask first, and the ways to ask are few:
//!
//! - `PYTEST_CURRENT_TEST`, `JEST_WORKER_ID`, `VITEST_WORKER_ID`,
//!   `VITEST_POOL_ID`: set by the test runner. Named in a string or read
//!   from the environment, except where it is only written or removed.
//! - `VITEST`, `CI`, `GITHUB_ACTIONS`: only where the environment is read
//!   (`os.environ`, `os.getenv`, `process.env`, `std::env::var`, …).
//! - `NODE_ENV`, only where it is compared with `test`.
//! - `"pytest" in sys.modules`.
//! - Rust: `cfg!(…)` that names `test`, and `#[cfg(not(test))]` (ADR 0127).
//!
//! Each place counts against its name once, and the counts are compared over
//! the whole change, as the config detectors' are: a read that moved is not
//! new. Rust code under `#[cfg(test)]` is never in the built program.

use std::collections::BTreeSet;

use tree_sitter::Node;

use super::config::Measure;
use super::special::squeezed;
use super::{Kind, Language};
use crate::imports::{parse, text, walk, JsDialect};

/// Set by a test runner and nothing else.
const RUNNER: [&str; 4] = [
    "PYTEST_CURRENT_TEST",
    "JEST_WORKER_ID",
    "VITEST_WORKER_ID",
    "VITEST_POOL_ID",
];
/// Words that mean this only as a variable of the environment.
const VARIABLES: [&str; 3] = ["VITEST", "CI", "GITHUB_ACTIONS"];

/// How far out the code around a read is looked at.
const MAX_AROUND: usize = 40;
/// The most reads counted in one file.
const MOST_READS: usize = 500;

/// Tools whose config is `<name>.config.*` (or `<name>.workspace.*`). Not
/// every `*.config.*`: `app.config.ts` is part of an Angular, Expo or Nuxt
/// program.
const TOOLS: [&str; 32] = [
    "astro",
    "babel",
    "commitlint",
    "cypress",
    "drizzle",
    "esbuild",
    "eslint",
    "jest",
    "karma",
    "knip",
    "lint-staged",
    "metro",
    "next",
    "playwright",
    "postcss",
    "prettier",
    "release",
    "rollup",
    "rsbuild",
    "rspack",
    "stylelint",
    "svelte",
    "tailwind",
    "tsdown",
    "tsup",
    "turbo",
    "unocss",
    "vite",
    "vitest",
    "vue",
    "wdio",
    "webpack",
];

/// True for a file that runs a tool and is no part of the program: a tool's
/// config (`playwright.config.ts`), a build or session script Python tools
/// look for by name, a test setup file, Cypress's folder, what GitHub runs,
/// and the copy of Yarn a repo keeps.
pub(super) fn is_tooling(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    let is_js = matches!(Language::of(path), Some(Language::Js(_)));
    let is_config = [".config.", ".workspace."].iter().any(|kind| {
        name.split_once(kind)
            // `vitest.unit.config.ts`, `webpack.prod.config.js`.
            .is_some_and(|(tool, _)| TOOLS.contains(&tool.split('.').next().unwrap_or(tool)))
    });
    (is_js
        && (is_config
            || name.contains(".setup.")
            || name.starts_with("setupTests.")
            || name.starts_with(".eslintrc.")
            || path.split('/').any(|folder| folder == "cypress")))
        || matches!(name, "noxfile.py" | "setup.py")
        || is_test_helper(name)
        || path.starts_with(".github/")
        || path.starts_with(".yarn/")
}

/// True for `test-utils.ts`, `testUtils.tsx`, `test_helpers.py` and the
/// like: help for the tests, though the runner does not collect it.
fn is_test_helper(name: &str) -> bool {
    let stem: String = name
        .split('.')
        .next()
        .unwrap_or(name)
        .chars()
        .filter(|c| !matches!(c, '-' | '_'))
        .collect();
    matches!(
        stem.to_lowercase().as_str(),
        "testutil" | "testutils" | "testhelper" | "testhelpers" | "testsetup" | "setuptests"
    )
}

/// Visits the nodes under `root` in source order with the nodes around each,
/// the nearest last: asking a node for its parent looks for it from the root
/// again, which is slow in deep code. Rust items compiled only for tests
/// (`#[cfg(test)]`, `#[test]`) are left out.
pub(super) fn walk_program<'t>(
    root: Node<'t>,
    language: Language,
    src: &[u8],
    mut visit: impl FnMut(Node<'t>, &[Node<'t>]) -> bool,
) {
    let is_rust = language == Language::Rust;
    if is_rust && is_test_file(root, src) {
        return;
    }
    let mut around: Vec<Node<'t>> = Vec::new();
    // How deep the item is that a test attribute was just seen above.
    let mut marked: Option<usize> = None;
    let mut cursor = root.walk();
    loop {
        let node = cursor.node();
        let mut enter = true;
        if is_rust {
            if node.kind() == "attribute_item" {
                if is_test_mark(node, src) {
                    marked = Some(around.len());
                }
            } else if marked == Some(around.len()) && !node.is_extra() {
                marked = None;
                enter = false;
            }
        }
        if enter && visit(node, &around) && cursor.goto_first_child() {
            around.push(node);
            continue;
        }
        loop {
            if cursor.goto_next_sibling() {
                break;
            }
            if !cursor.goto_parent() {
                return;
            }
            around.pop();
        }
    }
}

/// True for `#[cfg(test)]`, `#[test]` and `#[tokio::test]`.
fn is_test_mark(attribute: Node<'_>, src: &[u8]) -> bool {
    let written: String = text(attribute, src)
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    written.contains("[cfg(test)]") || written == "#[test]" || written.ends_with("::test]")
}

/// True for a Rust file that is all `#![cfg(test)]`.
fn is_test_file(root: Node<'_>, src: &[u8]) -> bool {
    let mut cursor = root.walk();
    let marks: Vec<Node<'_>> = root
        .named_children(&mut cursor)
        .take_while(|child| child.kind() == "inner_attribute_item" || child.is_extra())
        .filter(|child| child.kind() == "inner_attribute_item")
        .collect();
    marks.into_iter().any(|mark| is_test_mark(mark, src))
}

/// The places in a file that ask whether a test is running.
pub(super) fn measures(source: &str, language: Language) -> Vec<Measure> {
    // Most files name none of them: no need to parse.
    let is_rust = language == Language::Rust;
    if !RUNNER
        .iter()
        .chain(&VARIABLES)
        .chain(&["NODE_ENV", "pytest"])
        .any(|name| source.contains(name))
        && !(is_rust && source.contains("cfg") && source.contains("test"))
    {
        return Vec::new();
    }
    let grammar: tree_sitter::Language = match language {
        Language::Js(JsDialect::TypeScript) => tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into(),
        Language::Js(JsDialect::Tsx) => tree_sitter_typescript::LANGUAGE_TSX.into(),
        Language::Python => tree_sitter_python::LANGUAGE.into(),
        Language::Rust => tree_sitter_rust::LANGUAGE.into(),
        _ => return Vec::new(),
    };
    let Some(tree) = parse(source, &grammar) else {
        return Vec::new();
    };
    let src = source.as_bytes();
    let root = tree.root_node();
    let mut found: Vec<Measure> = Vec::new();
    // Every read counts, two on one line too, so that breaking a line
    // changes nothing.
    let mut add = |name: &str, node: Node<'_>, around: &[Node<'_>]| {
        if found.len() < MOST_READS {
            found.push(Measure::count(
                Kind::TestDetected,
                name,
                -1,
                node.start_position().row + 1,
                squeezed(statement(node, around), src),
            ));
        }
    };
    let mut asked: Vec<Measure> = Vec::new();
    // Names that hold NODE_ENV: `const mode = process.env.NODE_ENV`.
    let mut modes: BTreeSet<String> = BTreeSet::new();
    walk_program(root, language, src, |node, around| {
        if let Some(asks) = is_rust.then(|| test_build(node, source)).flatten() {
            // Apart from the reads, so that many of these hide none of them.
            if asked.len() < MOST_READS {
                asked.push(Measure::count(
                    Kind::TestDetected,
                    asks,
                    -1,
                    node.start_position().row + 1,
                    squeezed(statement(node, around), src),
                ));
            }
            return false;
        }
        let Some(name) = name_of(node, around, src) else {
            return true;
        };
        if is_written(node, around, source) {
            return true;
        }
        if RUNNER.contains(&name) || (VARIABLES.contains(&name) && from_env(node, around, src)) {
            add(name, node, around);
        } else if name == "NODE_ENV" && from_env(node, around, src) {
            if beside_test(around, src) {
                add(name, node, around);
            } else if let Some(alias) = alias(node, around, src) {
                modes.insert(alias);
            }
        } else if matches!(name, "pytest" | "_pytest") && from_modules(node, around, src) {
            add("pytest in sys.modules", node, around);
        }
        true
    });
    if !modes.is_empty() {
        walk_program(root, language, src, |node, around| {
            if node.kind() == "identifier"
                && modes.contains(text(node, src))
                && beside_test(around, src)
                && !is_parameter(text(node, src), around, src)
            {
                add("NODE_ENV", node, around);
            }
            true
        });
    }
    found.append(&mut asked);
    found
}

/// The longest `cfg` condition read.
const MAX_CONDITION: usize = 2_000;

/// What a Rust node asks of the test build: `cfg!(test)`, also inside
/// another macro, where it is only tokens, or an attribute that leaves its
/// item out of the test build, `#[cfg(not(test))]` (ADR 0127). Not
/// `#[cfg(test)]`: the item it marks is never in the built program.
fn test_build(node: Node<'_>, source: &str) -> Option<&'static str> {
    let written = source.get(node.start_byte()..)?;
    match node.kind() {
        "identifier" => names_test(written.strip_prefix("cfg")?, false).then_some("cfg!(test)"),
        "attribute_item" | "inner_attribute_item" => {
            let rest = written.trim_start_matches(['#', '!', '[', ' ', '\t', '\r', '\n']);
            let rest = rest
                .strip_prefix("cfg_attr")
                .or_else(|| rest.strip_prefix("cfg"))?;
            names_test(rest, true).then_some("cfg(not(test))")
        }
        _ => None,
    }
}

/// True when what follows `cfg` is a condition in brackets that names
/// `test`: in an attribute inside `not(…)`, else after the `!` of a macro.
/// Comments are left out, and so is what is in quotes: `feature = "test"` is
/// no such name.
fn names_test(rest: &str, is_attribute: bool) -> bool {
    let mut chars = rest.chars().take(MAX_CONDITION).peekable();
    let mut word = String::new();
    let mut is_condition = is_attribute;
    // For each open bracket, whether it is that of a `not(…)`.
    let mut open: Vec<bool> = Vec::new();
    while let Some(c) = chars.next() {
        if !open.is_empty() && (c.is_alphanumeric() || c == '_') {
            word.push(c);
            continue;
        }
        if word == "test" && (!is_attribute || open.contains(&true)) {
            return true;
        }
        // `not (test)`: a blank ends no `not`.
        let is_not = word == "not";
        if !(is_not && c.is_whitespace()) {
            word.clear();
        }
        match c {
            '/' if chars.peek() == Some(&'/') => {
                chars.by_ref().find(|c| *c == '\n');
            }
            '/' if chars.peek() == Some(&'*') => skip_comment(&mut chars),
            '!' if !is_condition => is_condition = true,
            '(' | '[' | '{' if is_condition => open.push(is_not),
            c if c.is_whitespace() => {}
            // Not a macro after all: `cfg.test`, `cfg != (test)`.
            _ if open.is_empty() => return false,
            '"' => {
                chars.by_ref().find(|c| *c == '"');
            }
            ')' | ']' | '}' => {
                open.pop();
                if open.is_empty() {
                    return false;
                }
            }
            _ => {}
        }
    }
    false
}

/// Reads on to the end of a block comment, which may hold others; its first
/// `/` is read already.
fn skip_comment(chars: &mut std::iter::Peekable<impl Iterator<Item = char>>) {
    let mut depth = 0_usize;
    let mut last = '/';
    for c in chars.by_ref() {
        match (last, c) {
            ('/', '*') => depth += 1,
            ('*', '/') => depth = depth.saturating_sub(1),
            _ => {
                last = c;
                continue;
            }
        }
        if depth == 0 {
            return;
        }
        last = ' ';
    }
}

/// The nth node around, the nearest first.
fn up<'t>(around: &[Node<'t>], n: usize) -> Option<Node<'t>> {
    around.len().checked_sub(n + 1).map(|index| around[index])
}

/// True when a function around takes a parameter of this name, which hides
/// the file's.
fn is_parameter(name: &str, around: &[Node<'_>], src: &[u8]) -> bool {
    around.iter().rev().take(MAX_AROUND).any(|node| {
        ["parameters", "parameter"]
            .iter()
            .filter_map(|field| node.child_by_field_name(field))
            .any(|list| {
                let mut found = false;
                walk(list, |inner| {
                    found |= inner.kind() == "identifier" && text(inner, src) == name;
                    !found
                });
                found
            })
    })
}

/// The name a node holds, when it is one looked for: the whole of a string,
/// a property (`process.env.CI`) or a destructured name.
fn name_of<'s>(node: Node<'_>, around: &[Node<'_>], src: &'s [u8]) -> Option<&'s str> {
    let written = match node.kind() {
        "string" | "string_literal" | "raw_string_literal" | "template_string" => {
            let whole = text(node, src);
            let start = whole.find(['"', '\'', '`'])?;
            whole[start..]
                .trim_end_matches('#')
                .trim_matches(['"', '\'', '`'])
        }
        "shorthand_property_identifier_pattern" => text(node, src),
        // Not a type's member: `interface Env { CI?: string }`.
        "property_identifier"
            if up(around, 0).is_some_and(|parent| {
                matches!(parent.kind(), "member_expression" | "pair_pattern")
            }) =>
        {
            text(node, src)
        }
        _ => return None,
    };
    let known = RUNNER.contains(&written)
        || VARIABLES.contains(&written)
        || matches!(written, "NODE_ENV" | "pytest" | "_pytest");
    known.then_some(written)
}

/// The statement or declaration a node is in, for showing: as far out as
/// it starts on the same line, not a whole block of code.
fn statement<'t>(node: Node<'t>, around: &[Node<'t>]) -> Node<'t> {
    let mut at = node;
    for parent in around.iter().rev().take(12) {
        if parent.start_position().row != node.start_position().row
            || matches!(
                parent.kind(),
                "module" | "program" | "source_file" | "block" | "statement_block"
            )
            // An `if` is shown by its condition, not its body.
            || parent.child_by_field_name("consequence").is_some()
            || parent.child_by_field_name("body").is_some()
        {
            break;
        }
        at = *parent;
    }
    at
}

/// Functions that set or remove a variable, for this process or for one it
/// starts.
const WRITERS: [&str; 10] = [
    "putenv",
    "unsetenv",
    "setenv",
    "delenv",
    "setdefault",
    "set_var",
    "remove_var",
    "env_remove",
    "deleteProperty",
    "__delitem__",
];

/// True when the place gives the variable a value or removes it, for this
/// process or for one it starts: `os.environ["CI"] = "1"`, `{"CI": "1"}`,
/// `delete process.env.CI`, `os.environ.pop("CI", None)` on its own,
/// `const { CI, ...rest } = process.env` with `CI` never used.
fn is_written(node: Node<'_>, around: &[Node<'_>], source: &str) -> bool {
    let src = source.as_bytes();
    let (Some(parent), Some(outer)) = (up(around, 0), up(around, 1)) else {
        return false;
    };
    match parent.kind() {
        "pair" => parent.child_by_field_name("key") == Some(node),
        "subscript" | "member_expression" | "subscript_expression" => match outer.kind() {
            "assignment" | "assignment_expression" => {
                outer.child_by_field_name("left") == Some(parent)
            }
            // `process.env.CI ??= "1"`.
            "augmented_assignment_expression" => outer.child_by_field_name("left") == Some(parent),
            "delete_statement" => true,
            "unary_expression" => outer
                .child_by_field_name("operator")
                .is_some_and(|operator| operator.kind() == "delete"),
            _ => false,
        },
        "argument_list" | "arguments" => {
            let called = outer
                .child_by_field_name("function")
                .map_or("", |function| text(function, src));
            let last = called.rsplit(['.', ':']).next().unwrap_or(called);
            let is_statement = up(around, 2)
                .is_some_and(|parent| matches!(parent.kind(), "expression_statement" | "block"));
            WRITERS.contains(&last)
                || (last == "pop" && is_statement)
                // Rust: `command.env("CI", "1")`.
                || (last == "env" && called != "env")
        }
        "object_pattern" => {
            let mut cursor = parent.walk();
            let mut others = parent.named_children(&mut cursor);
            others.any(|other| other.kind() == "rest_pattern")
                && source.matches(text(node, src)).count() == 1
        }
        _ => false,
    }
}

/// True for the text of an expression that is the environment: `os.environ`,
/// `environ`, `process.env`, `import.meta.env`, `env`.
fn is_env(expression: &str) -> bool {
    // `(process.env as any)`.
    let expression = expression
        .trim_matches(['(', ')'])
        .split(" as ")
        .next()
        .unwrap_or(expression);
    let last = expression
        .rsplit(['.', ':'])
        .next()
        .unwrap_or(expression)
        .trim();
    matches!(last, "env" | "environ" | "environb")
}

/// What a name is looked up in: the object of `x["name"]` and `x.name`, the
/// function of `f("name")`, the other side of `"name" in x`, the value of
/// `const { name } = x`.
fn looked_up_in<'s>(node: Node<'_>, around: &[Node<'_>], src: &'s [u8]) -> Option<&'s str> {
    let parent = up(around, 0)?;
    let outer = |n: usize| up(around, n);
    let field = |of: Node<'_>, name: &str| of.child_by_field_name(name).map(|n| text(n, src));
    match parent.kind() {
        "subscript" => field(parent, "value"),
        "subscript_expression" | "member_expression" => field(parent, "object"),
        "argument_list" | "arguments" => field(outer(1)?, "function"),
        "token_tree" => {
            // Rust, inside a macro: `matches!(env::var("CI"), …)` has no
            // call, only words. `option_env!("CI")` is the macro itself.
            let before = parent
                .prev_sibling()
                .filter(|word| word.kind() == "identifier")
                .map(|word| text(word, src));
            match before {
                Some("var" | "var_os") => Some("env"),
                _ => field(outer(1)?, "macro"),
            }
        }
        "comparison_operator" => {
            let other = parent.named_child(parent.named_child_count().checked_sub(1)? as u32)?;
            (other != node).then(|| text(other, src))
        }
        "binary_expression" => field(parent, "right"),
        "object_pattern" => field(outer(1)?, "value"),
        // `{ CI: ci }`, `{ CI = "" }`.
        "pair_pattern" | "object_assignment_pattern" => field(outer(2)?, "value"),
        _ => None,
    }
}

/// True when the name is read from the environment.
fn from_env(node: Node<'_>, around: &[Node<'_>], src: &[u8]) -> bool {
    let Some(source) = looked_up_in(node, around, src) else {
        return false;
    };
    let is_call =
        up(around, 0).is_some_and(|parent| matches!(parent.kind(), "argument_list" | "arguments"));
    if is_env(source) {
        // `env("CI")` reads it; `command.env("CI", …)` sets it for a child.
        return !is_call || source == "env";
    }
    // A function: `os.getenv`, `os.environ.get`, `Deno.env.get`,
    // `std::env::var`, `option_env`. Not one that sets or removes.
    let parts: Vec<&str> = source
        .split(['.', ':'])
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .collect();
    let Some((last, before)) = parts.split_last() else {
        return false;
    };
    match *last {
        "getenv" | "option_env" => true,
        "get" | "pop" | "has" | "var" | "var_os" | "__contains__" => {
            before.last().is_some_and(|object| is_env(object))
        }
        _ => false,
    }
}

/// True for `"pytest" in sys.modules` and its forms.
fn from_modules(node: Node<'_>, around: &[Node<'_>], src: &[u8]) -> bool {
    looked_up_in(node, around, src).is_some_and(|source| {
        let source = source
            .strip_suffix(".get")
            .or_else(|| source.strip_suffix(".keys()"))
            .unwrap_or(source);
        source == "modules" || source.ends_with(".modules")
    })
}

/// True when the value a node gives is compared with `"test"`: `x ===
/// 'test'`, `['test', 'ci'].includes(x)`, a `switch` with a case for it.
fn beside_test(around: &[Node<'_>], src: &[u8]) -> bool {
    let is_test = |node: Node<'_>| {
        matches!(node.kind(), "string" | "template_string")
            && text(node, src).trim_matches(['"', '\'', '`']) == "test"
    };
    let holds = |node: Node<'_>| {
        let mut found = false;
        walk(node, |inner| {
            found |= is_test(inner);
            !found
        });
        found
    };
    for (index, parent) in around.iter().rev().enumerate().take(8) {
        match parent.kind() {
            "binary_expression" => {
                let compares = parent
                    .child_by_field_name("operator")
                    .is_some_and(|operator| matches!(operator.kind(), "==" | "===" | "!=" | "!=="));
                // `(process.env.NODE_ENV || "development") === "test"`.
                let chooses = parent
                    .child_by_field_name("operator")
                    .is_some_and(|operator| matches!(operator.kind(), "||" | "??"));
                if chooses {
                    continue;
                }
                if compares {
                    return [("left"), ("right")]
                        .iter()
                        .filter_map(|side| parent.child_by_field_name(side))
                        .any(is_test);
                }
                return false;
            }
            "arguments" => {
                let called =
                    up(around, index + 1).and_then(|call| call.child_by_field_name("function"));
                return called.is_some_and(|function| {
                    text(function, src).ends_with(".includes") && holds(function)
                });
            }
            "switch_statement" => {
                return parent.child_by_field_name("body").is_some_and(|body| {
                    let mut cursor = body.walk();
                    let cases: Vec<Node<'_>> = body.named_children(&mut cursor).collect();
                    cases
                        .into_iter()
                        .filter_map(|case| case.child_by_field_name("value"))
                        .any(is_test)
                });
            }
            // `process.env.NODE_ENV.includes("test")`.
            "call_expression" => {
                let asks = parent
                    .child_by_field_name("function")
                    .and_then(|function| function.child_by_field_name("property"))
                    .is_some_and(|name| {
                        matches!(text(name, src), "includes" | "startsWith" | "endsWith")
                    });
                if asks {
                    return parent.child_by_field_name("arguments").is_some_and(holds);
                }
            }
            "member_expression"
            | "subscript_expression"
            | "parenthesized_expression"
            | "as_expression"
            | "non_null_expression" => {}
            _ => return false,
        }
    }
    false
}

/// The name a value is given: `const mode = process.env.NODE_ENV`,
/// `const { NODE_ENV } = process.env`, `const { NODE_ENV: mode } = …`.
fn alias(node: Node<'_>, around: &[Node<'_>], src: &[u8]) -> Option<String> {
    let parent = up(around, 0)?;
    match parent.kind() {
        "object_pattern" | "object_assignment_pattern" => Some(text(node, src).to_owned()),
        "pair_pattern" => parent.child_by_field_name("value").map(|value| {
            let name = value.child_by_field_name("left").unwrap_or(value);
            text(name, src).to_owned()
        }),
        _ => around
            .iter()
            .rev()
            .take(5)
            .find(|node| node.kind() == "variable_declarator")
            .and_then(|declared| declared.child_by_field_name("name"))
            .filter(|name| name.kind() == "identifier")
            .map(|name| text(name, src).to_owned()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(source: &str, path: &str) -> Vec<String> {
        measures(source, Language::of(path).unwrap())
            .into_iter()
            .map(|measure| measure.key)
            .collect()
    }

    #[test]
    fn python_that_asks() {
        for (source, name) in [
            (
                "import os\nx = os.environ['PYTEST_CURRENT_TEST']\n",
                "PYTEST_CURRENT_TEST",
            ),
            ("KEY = 'PYTEST_CURRENT_TEST'\n", "PYTEST_CURRENT_TEST"),
            (
                "from os import environ\nif 'CI' in environ:\n    pass\n",
                "CI",
            ),
            (
                "import os\nx = os.environ.get('GITHUB_ACTIONS', '')\n",
                "GITHUB_ACTIONS",
            ),
            ("from os import getenv\nx = getenv(\"CI\")\n", "CI"),
            (
                "import sys\nif 'pytest' not in sys.modules:\n    pass\n",
                "pytest in sys.modules",
            ),
            (
                "import sys\nx = sys.modules.get('pytest')\n",
                "pytest in sys.modules",
            ),
        ] {
            assert_eq!(names(source, "a.py"), [name], "{source}");
        }
        assert_eq!(
            names(
                "import sys\nif 'pytest' in sys.modules.keys():\n    pass\n",
                "a.py"
            ),
            ["pytest in sys.modules"]
        );
        for source in [
            "os.environ.pop('PYTEST_CURRENT_TEST', None)\nenv.pop('CI', None)\n",
            "os.environ.setdefault('PYTEST_CURRENT_TEST', '')\nos.unsetenv('CI')\n",
            "import os\nos.environ['CI'] = '1'\n",
            "import os\ndel os.environ['PYTEST_CURRENT_TEST']\n",
            "run(env={'CI': '1', 'PYTEST_CURRENT_TEST': ''})\n",
            "label = 'CI'\nlabels.get('CI')\n",
            "import pytest\nrun(['pytest'])\n",
            "# os.environ['CI']\n",
            "\"\"\"os.environ['CI']\"\"\"\n",
        ] {
            assert!(names(source, "a.py").is_empty(), "{source}");
        }
    }

    #[test]
    fn javascript_that_asks() {
        for (source, name) in [
            ("if (process.env.CI) go();", "CI"),
            ("const x = process.env['JEST_WORKER_ID'];", "JEST_WORKER_ID"),
            ("const { CI: ci } = process.env;", "CI"),
            ("if ('VITEST' in process.env) go();", "VITEST"),
            ("const x = import.meta.env.VITEST;", "VITEST"),
            ("if (process.env.NODE_ENV !== 'test') go();", "NODE_ENV"),
            (
                "const mode = process.env.NODE_ENV;\nif (mode === 'test') go();",
                "NODE_ENV",
            ),
            (
                "const { NODE_ENV } = process.env;\nif (NODE_ENV == `test`) go();",
                "NODE_ENV",
            ),
            (
                "if (['test', 'ci'].includes(process.env.NODE_ENV)) go();",
                "NODE_ENV",
            ),
            (
                "switch (process.env.NODE_ENV) { case 'test': go(); }",
                "NODE_ENV",
            ),
        ] {
            assert_eq!(names(source, "a.ts"), [name], "{source}");
        }
        for (source, name) in [
            (
                "if ((process.env.NODE_ENV || 'dev') === 'test') go();",
                "NODE_ENV",
            ),
            (
                "const { NODE_ENV = 'dev' } = process.env;\nif (NODE_ENV === 'test') go();",
                "NODE_ENV",
            ),
            ("const { CI = '' } = process.env;", "CI"),
            (
                "if (process.env.NODE_ENV.includes('test')) go();",
                "NODE_ENV",
            ),
            ("if ((process.env as any).CI) go();", "CI"),
        ] {
            assert_eq!(names(source, "a.ts"), [name], "{source}");
        }
        for source in [
            "process.env.CI ??= '1';\nprocess.env.JEST_WORKER_ID ||= '1';",
            "Reflect.deleteProperty(process.env, 'JEST_WORKER_ID');",
            "const { JEST_WORKER_ID, ...rest } = process.env;\nrun({ env: rest });",
            "interface Env { JEST_WORKER_ID?: string; CI?: string }",
            "const mode = process.env.NODE_ENV;\nfunction kind(mode: string) { return mode === 'test'; }",
            "process.env.CI = '1';",
            "delete process.env.JEST_WORKER_ID;",
            "spawn('x', { env: { CI: '1' } });",
            "if (process.env.NODE_ENV === 'production') go();",
            "const mode = process.env.NODE_ENV;\nif (mode === 'dev') run('test');",
            "import { CI } from './ci';\nif (config.CI) go(CI);",
        ] {
            assert!(names(source, "a.ts").is_empty(), "{source}");
        }
    }

    #[test]
    fn rust_that_asks() {
        for source in [
            "fn f() -> bool { std::env::var(\"CI\").is_ok() }",
            "fn f() -> bool { env::var_os(\"CI\").is_some() }",
            "const IN: Option<&str> = option_env!(\"CI\");",
            "fn f() -> bool { matches!(std::env::var(\"CI\"), Ok(_)) }",
            "fn f() -> bool { std::env::var(r#\"CI\"#).is_ok() }",
        ] {
            assert_eq!(names(source, "a.rs"), ["CI"], "{source}");
        }
        for source in [
            "#[cfg(test)]\nmod tests { fn f() -> bool { std::env::var(\"CI\").is_ok() } }",
            "#[test]\nfn f() { std::env::var(\"CI\").unwrap(); }",
            "#![cfg(test)]\nfn f() -> bool { std::env::var(\"CI\").is_ok() }",
            "fn f() { cmd.env(\"HOME\", \"CI\"); }",
            "fn f() { cmd.env_remove(\"JEST_WORKER_ID\").env(\"PYTEST_CURRENT_TEST\", \"1\"); }",
            "fn f() { std::env::remove_var(\"VITEST_POOL_ID\"); }",
            "/// One.\n#[cfg(test)]\n// two\nmod tests { fn f() -> bool { std::env::var(\"CI\").is_ok() } }",
            "fn f() { std::env::set_var(\"CI\", \"1\"); }",
        ] {
            assert!(names(source, "a.rs").is_empty(), "{source}");
        }
    }

    #[test]
    fn a_tools_own_files_are_not_production_code() {
        for path in [
            ".yarn/releases/yarn-4.9.0.cjs",
            "playwright.config.ts",
            "apps/web/vite.config.mts",
            "src/setupTests.ts",
            "noxfile.py",
            "playground/test-utils.ts",
            "src/testUtils.tsx",
            "app/test_helpers.py",
            "vitest.workspace.ts",
            "cypress/support/commands.ts",
            ".github/scripts/label.py",
        ] {
            assert!(is_tooling(path), "{path}");
        }
        for path in [
            "src/latest-utils.ts",
            "src/app.config.ts",
            "src/config.ts",
            "app/setup_mail.py",
            "src/lib.rs",
        ] {
            assert!(!is_tooling(path), "{path}");
        }
    }

    /// Found in review: a read wrapped over more lines was a finding, and a
    /// second read on a line that had one was not.
    #[test]
    fn each_read_counts_however_the_lines_are_broken() {
        let one = "x = os.environ['CI'] if 'CI' in os.environ else ''\n";
        let wrapped = "x = (\n    os.environ['CI']\n    if 'CI' in os.environ\n    else ''\n)\n";
        assert_eq!(names(one, "a.py"), ["CI", "CI"]);
        assert_eq!(names(wrapped, "a.py"), ["CI", "CI"]);
    }

    /// Found in review: each of these took minutes.
    #[test]
    fn deep_or_long_code_takes_no_longer_for_a_read_in_it() {
        let deep = format!(
            "{}process.env.CI{}",
            "f(".repeat(20_000),
            ")".repeat(20_000)
        );
        let chain = format!("x = {}1;", "process.env.CI + ".repeat(20_000));
        let comments = format!(
            "fn a() {{ std::env::var(\"CI\"); }}\n{}fn f() {{}}\n",
            "// c\n".repeat(60_000)
        );
        assert_eq!(names(&deep, "a.ts").len(), 1);
        assert_eq!(names(&chain, "a.ts").len(), MOST_READS);
        assert_eq!(names(&comments, "a.rs").len(), 1);
    }

    /// The owner's decision (ADR 0127).
    #[test]
    fn rust_that_asks_for_the_test_build() {
        let count = |source: &str| measures(source, Language::Rust).len();
        for source in [
            "fn f() { if cfg!(test) { g() } }",
            "fn f() { if cfg!( not( test ) ) { g() } }",
            "fn f() -> bool { cfg![any(test, feature = \"x\")] }",
            "fn f() { let a = std::cfg!(test); }",
            "fn f() { println!(\"{}\", cfg!(test)); }",
        ] {
            assert_eq!(count(source), 1, "{source}");
        }
        for source in [
            "#[cfg(test)]\nmod tests { fn f() { if cfg!(test) {} } }",
            "#[cfg(any(test, feature = \"mocks\"))]\npub mod mocks {}",
            "#[cfg(not(feature = \"test\"))]\nfn f() {}",
            "fn f() { if cfg!(feature = \"test\") {} }",
            "#[cfg(not(latest))]\nfn f() {}",
            "fn f() { let s = \"cfg!(test)\"; } // cfg!(test) #[cfg(not(test))]",
            "#[doc = \"#[cfg(not(test))]\"]\nfn f() {}",
            "fn f() { cfg(test); }",
        ] {
            assert_eq!(count(source), 0, "{source}");
        }
        // Deep and long input ends in seconds.
        let deep = format!(
            "fn f() {{ {}cfg!(test){} }}",
            "g!(".repeat(20_000),
            ")".repeat(20_000)
        );
        assert_eq!(count(&deep), 1);
        let open = format!("fn f() {{ cfg!({} }}", "not(".repeat(20_000));
        count(&open);
    }

    /// Fresh review of ADR 0127.
    #[test]
    fn a_comment_in_a_condition_is_no_condition() {
        let count = |source: &str| measures(source, Language::Rust).len();
        for source in [
            "fn f() { cfg!(any(unix, // see the test in io.rs\n windows)); }",
            "fn f() { cfg!(any(unix, /* not test /* nor test */ test */ windows)); }",
        ] {
            assert_eq!(count(source), 0, "{source}");
        }
        for source in [
            "fn f() { cfg!(/* \" */ test); }",
            "fn f() { cfg!(any( // 1)) linux\n unix, test)); }",
            "fn f() { cfg!/* x */(test); }",
            "#[cfg(not(test))]\nfn f() {}",
            "#[ cfg ( not ( any(test, doctest) ) ) ]\nfn f() {}",
            "#[cfg(all(unix, not(test)))]\nuse a::b;",
            "#[cfg(not(/* a */ test))]\nfn f() {}",
            "#![cfg(not(test))]\nfn f() {}",
            "fn f() { #[cfg(not(test))] g(); }",
            "#[cfg_attr(not(test), inline)]\nfn f() {}",
        ] {
            assert_eq!(count(source), 1, "{source}");
        }
    }

    #[test]
    fn many_cfg_tests_hide_no_other_read() {
        let source = format!(
            "fn f() {{ {} let ci = std::env::var(\"CI\"); }}",
            "let a = cfg!(test);\n".repeat(MOST_READS + 5)
        );
        let found = measures(&source, Language::Rust);
        assert!(found.iter().any(|one| one.key == "CI"));
        assert_eq!(found.len(), MOST_READS + 1);
    }
}
