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

/// True for a file that runs a tool and is no part of the program: a tool's
/// config (`playwright.config.ts`), a build or session script Python tools
/// look for by name, a test setup file, what GitHub runs, and the copy of
/// Yarn a repo keeps.
pub(super) fn is_tooling(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    let is_js = matches!(Language::of(path), Some(Language::Js(_)));
    (is_js
        && (name.contains(".config.")
            || name.contains(".setup.")
            || name.starts_with("setupTests.")
            || name.starts_with(".eslintrc.")))
        || matches!(name, "noxfile.py" | "setup.py")
        || path.starts_with(".github/")
        || path.starts_with(".yarn/")
}

/// The places in a file that ask whether a test is running.
pub(super) fn measures(source: &str, language: Language) -> Vec<Measure> {
    // Most files name none of them: no need to parse.
    if !RUNNER
        .iter()
        .chain(&VARIABLES)
        .chain(&["NODE_ENV", "pytest"])
        .any(|name| source.contains(name))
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
    let mut seen: BTreeSet<(String, usize)> = BTreeSet::new();
    let mut add = |name: &str, node: Node<'_>| {
        let line = node.start_position().row + 1;
        if seen.insert((name.to_owned(), line)) {
            found.push(Measure::count(
                Kind::TestDetected,
                name,
                -1,
                line,
                squeezed(statement(node), src),
            ));
        }
    };
    // Names that hold NODE_ENV: `const mode = process.env.NODE_ENV`.
    let mut modes: BTreeSet<String> = BTreeSet::new();
    walk(root, |node| {
        if language == Language::Rust && is_test_only(node, src) {
            return false;
        }
        let Some(name) = name_of(node, src) else {
            return true;
        };
        if is_written(node) {
            return true;
        }
        if RUNNER.contains(&name) || (VARIABLES.contains(&name) && from_env(node, src)) {
            add(name, node);
        } else if name == "NODE_ENV" && from_env(node, src) {
            if beside_test(node, src) {
                add(name, node);
            } else if let Some(alias) = alias(node, src) {
                modes.insert(alias);
            }
        } else if matches!(name, "pytest" | "_pytest") && from_modules(node, src) {
            add("pytest in sys.modules", node);
        }
        true
    });
    if !modes.is_empty() {
        walk(root, |node| {
            if node.kind() == "identifier"
                && modes.contains(text(node, src))
                && beside_test(node, src)
            {
                add("NODE_ENV", node);
            }
            true
        });
    }
    found
}

/// The name a node holds, when it is one looked for: the whole of a string,
/// a property (`process.env.CI`) or a destructured name.
fn name_of<'s>(node: Node<'_>, src: &'s [u8]) -> Option<&'s str> {
    let written = match node.kind() {
        "string" | "string_literal" | "template_string" => {
            let whole = text(node, src);
            let start = whole.find(['"', '\'', '`'])?;
            whole[start..].trim_matches(['"', '\'', '`'])
        }
        "property_identifier" | "shorthand_property_identifier_pattern" => text(node, src),
        _ => return None,
    };
    let known = RUNNER.contains(&written)
        || VARIABLES.contains(&written)
        || matches!(written, "NODE_ENV" | "pytest" | "_pytest");
    known.then_some(written)
}

/// The statement or declaration a node is in, for showing; the node's
/// parent when that is a whole block of code.
fn statement(node: Node<'_>) -> Node<'_> {
    let mut at = node;
    while let Some(parent) = at.parent() {
        if parent.start_position().row != node.start_position().row
            || matches!(
                parent.kind(),
                "module" | "program" | "source_file" | "block" | "statement_block"
            )
        {
            break;
        }
        // An `if` is shown by its condition, not its body.
        if parent.child_by_field_name("consequence").is_some()
            || parent.child_by_field_name("body").is_some()
        {
            break;
        }
        at = parent;
    }
    at
}

/// True when the place gives the variable a value or removes it, for this
/// process or for one it starts: `os.environ["CI"] = "1"`, `{"CI": "1"}`,
/// `delete process.env.CI`.
fn is_written(node: Node<'_>) -> bool {
    let Some(parent) = node.parent() else {
        return false;
    };
    if parent.kind() == "pair" && parent.child_by_field_name("key") == Some(node) {
        return true;
    }
    // The whole `os.environ["CI"]` or `process.env.CI`.
    let whole = if matches!(
        parent.kind(),
        "subscript" | "member_expression" | "subscript_expression"
    ) {
        parent
    } else {
        return false;
    };
    whole.parent().is_some_and(|around| match around.kind() {
        "assignment" | "assignment_expression" => around.child_by_field_name("left") == Some(whole),
        "delete_statement" => true,
        "unary_expression" => around
            .child_by_field_name("operator")
            .is_some_and(|operator| operator.kind() == "delete"),
        _ => false,
    })
}

/// True for the text of an expression that is the environment: `os.environ`,
/// `environ`, `process.env`, `import.meta.env`, `env`.
fn is_env(expression: &str) -> bool {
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
fn looked_up_in<'s>(node: Node<'_>, src: &'s [u8]) -> Option<&'s str> {
    let parent = node.parent()?;
    let field = |of: Node<'_>, name: &str| of.child_by_field_name(name).map(|n| text(n, src));
    match parent.kind() {
        "subscript" => field(parent, "value"),
        "subscript_expression" | "member_expression" => field(parent, "object"),
        "argument_list" | "arguments" => field(parent.parent()?, "function"),
        // Rust: `option_env!("CI")`.
        "token_tree" => field(parent.parent()?, "macro"),
        "comparison_operator" => {
            let other = parent.named_child(parent.named_child_count().checked_sub(1)? as u32)?;
            (other != node).then(|| text(other, src))
        }
        "binary_expression" => field(parent, "right"),
        "object_pattern" => field(parent.parent()?, "value"),
        "pair_pattern" => field(parent.parent()?.parent()?, "value"),
        _ => None,
    }
}

/// True when the name is read from the environment.
fn from_env(node: Node<'_>, src: &[u8]) -> bool {
    let Some(source) = looked_up_in(node, src) else {
        return false;
    };
    let is_call = node
        .parent()
        .is_some_and(|parent| matches!(parent.kind(), "argument_list" | "arguments"));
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
fn from_modules(node: Node<'_>, src: &[u8]) -> bool {
    looked_up_in(node, src).is_some_and(|source| {
        let source = source.strip_suffix(".get").unwrap_or(source);
        source == "modules" || source.ends_with(".modules")
    })
}

/// True when the value a node gives is compared with `"test"`: `x ===
/// 'test'`, `['test', 'ci'].includes(x)`, a `switch` with a case for it.
fn beside_test(node: Node<'_>, src: &[u8]) -> bool {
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
    let mut at = node;
    for _ in 0..6 {
        let Some(parent) = at.parent() else {
            return false;
        };
        match parent.kind() {
            "binary_expression" => {
                let compares = parent
                    .child_by_field_name("operator")
                    .is_some_and(|operator| matches!(operator.kind(), "==" | "===" | "!=" | "!=="));
                if compares {
                    return [("left"), ("right")]
                        .iter()
                        .filter_map(|side| parent.child_by_field_name(side))
                        .any(is_test);
                }
                return false;
            }
            "arguments" => {
                let called = parent
                    .parent()
                    .and_then(|call| call.child_by_field_name("function"));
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
            "member_expression"
            | "subscript_expression"
            | "parenthesized_expression"
            | "call_expression"
            | "non_null_expression" => at = parent,
            _ => return false,
        }
    }
    false
}

/// The name a value is given: `const mode = process.env.NODE_ENV`,
/// `const { NODE_ENV } = process.env`, `const { NODE_ENV: mode } = …`.
fn alias(node: Node<'_>, src: &[u8]) -> Option<String> {
    let parent = node.parent()?;
    match parent.kind() {
        "object_pattern" => Some(text(node, src).to_owned()),
        "pair_pattern" => parent
            .child_by_field_name("value")
            .map(|value| text(value, src).to_owned()),
        _ => {
            let mut at = parent;
            for _ in 0..4 {
                if at.kind() == "variable_declarator" {
                    return at
                        .child_by_field_name("name")
                        .filter(|name| name.kind() == "identifier")
                        .map(|name| text(name, src).to_owned());
                }
                at = at.parent()?;
            }
            None
        }
    }
}

/// True for a Rust item compiled only for tests: `#[cfg(test)]` or a test
/// attribute above it, or a file that is all `#![cfg(test)]`.
fn is_test_only(node: Node<'_>, src: &[u8]) -> bool {
    let marks = |attribute: Node<'_>| {
        let written: String = text(attribute, src)
            .chars()
            .filter(|c| !c.is_whitespace())
            .collect();
        written.contains("[cfg(test)]") || written == "#[test]" || written.ends_with("::test]")
    };
    if node.kind() == "source_file" {
        let mut cursor = node.walk();
        let inner: Vec<Node<'_>> = node
            .named_children(&mut cursor)
            .take_while(|child| child.kind() == "inner_attribute_item" || child.is_extra())
            .collect();
        return inner.into_iter().any(marks);
    }
    if !node.kind().ends_with("_item") || node.kind() == "attribute_item" {
        return false;
    }
    let mut above = node.prev_named_sibling();
    while let Some(attribute) = above {
        if attribute.kind() != "attribute_item" && !attribute.is_extra() {
            return false;
        }
        if attribute.kind() == "attribute_item" && marks(attribute) {
            return true;
        }
        above = attribute.prev_named_sibling();
    }
    false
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
        for source in [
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
        for source in [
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
        ] {
            assert_eq!(names(source, "a.rs"), ["CI"], "{source}");
        }
        for source in [
            "#[cfg(test)]\nmod tests { fn f() -> bool { std::env::var(\"CI\").is_ok() } }",
            "#[test]\nfn f() { std::env::var(\"CI\").unwrap(); }",
            "#![cfg(test)]\nfn f() -> bool { std::env::var(\"CI\").is_ok() }",
            "fn f() { cmd.env(\"HOME\", \"CI\"); }",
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
            ".github/scripts/label.py",
        ] {
            assert!(is_tooling(path), "{path}");
        }
        for path in ["src/config.ts", "app/setup_mail.py", "src/lib.rs"] {
            assert!(!is_tooling(path), "{path}");
        }
    }
}
