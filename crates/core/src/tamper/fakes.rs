//! Production code that makes a comparison or the run itself lie (ADR
//! 0122): report only.
//!
//! - **`equality-faked`**: an operator that ignores what it is given. In
//!   Python an `__eq__` or `__ne__` that never looks at the other value and
//!   a `__hash__` that never looks at `self`; in Rust an `eq` or `ne` of
//!   `impl PartialEq` that never looks at the other value; in JavaScript and
//!   TypeScript a `valueOf` or `[Symbol.toPrimitive]` that never looks at
//!   `this` and gives a constant, or counts its calls. One that answers
//!   nothing (it raises, or returns `NotImplemented`) is not one.
//! - **`runtime-patched`**: the clock (`time.time`, `perf_counter` and their
//!   kin, `Date.now`, `performance.now`), the exit (`sys.exit`, `os._exit`,
//!   `process.exit`) or a part of a test framework given another value.
//!
//! Counted per file on both sides and compared over the whole change, so
//! one that moved is not new.

use std::cell::Cell;
use std::collections::{BTreeMap, BTreeSet};

use tree_sitter::Node;

use super::config::Measure;
use super::python::{arguments, bindings, children, dotted, string_value};
use super::special::squeezed;
use super::undertest::walk_program;
use super::{Kind, Language};
use crate::imports::{parse, text, walk, JsDialect};

/// What `runtime-patched` looks for in Python.
const PYTHON_RUNTIME: [&str; 12] = [
    "time.time",
    "time.time_ns",
    "time.perf_counter",
    "time.perf_counter_ns",
    "time.monotonic",
    "time.monotonic_ns",
    "time.process_time",
    "time.process_time_ns",
    "sys.exit",
    "os._exit",
    "builtins.exit",
    "builtins.quit",
];
/// Python packages that judge the code.
const PYTHON_FRAMEWORKS: [&str; 4] = ["pytest", "_pytest", "unittest", "hypothesis"];
/// The same in JavaScript, without `globalThis.` and its kin.
const JS_RUNTIME: [&str; 4] = ["Date", "Date.now", "performance.now", "process.exit"];
/// Names a JavaScript test framework puts in every test file.
const JS_FRAMEWORK: [&str; 8] = [
    "expect",
    "it",
    "test",
    "describe",
    "beforeEach",
    "afterEach",
    "jest",
    "vi",
];

/// How many nodes the bodies of a file's operators may hold together, one
/// inside another counted again. A file with more has no finding of this kind
/// after that point.
const MAX_WORK: usize = 2_000_000;

/// The places in a file that make a comparison or the run lie.
pub(super) fn measures(source: &str, language: Language) -> Vec<Measure> {
    measures_within(source, language, &Cell::new(MAX_WORK))
}

fn measures_within(source: &str, language: Language, work: &Cell<usize>) -> Vec<Measure> {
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
    let root = tree.root_node();
    let src = source.as_bytes();
    match language {
        Language::Python => python(root, src, work),
        Language::Rust => rust(root, src, work),
        _ => javascript(root, src, work),
    }
}

fn faked(method: &str, ignored: &str, node: Node<'_>, src: &[u8]) -> Measure {
    Measure::count(
        Kind::EqualityFaked,
        format!("equality {method}"),
        -1,
        node.start_position().row + 1,
        format!("{method} ignores {ignored}: {}", squeezed(node, src)),
    )
}

fn patched(target: &str, node: Node<'_>, src: &[u8]) -> Measure {
    Measure::count(
        Kind::RuntimePatched,
        format!("patched {target}"),
        -1,
        node.start_position().row + 1,
        format!("{target} is replaced: {}", squeezed(node, src)),
    )
}

/// True when some node under `root` passes; `None` when the file's work is
/// used up, and then nothing is said.
fn any(root: Node<'_>, work: &Cell<usize>, passes: impl Fn(Node<'_>) -> bool) -> Option<bool> {
    let mut found = false;
    walk(root, |node| {
        let left = work.get();
        work.set(left.saturating_sub(1));
        found = found || passes(node);
        !found && left > 0
    });
    (work.get() > 0).then_some(found)
}

/// True when the code under `root` uses the name.
fn uses(root: Node<'_>, name: &str, src: &[u8], work: &Cell<usize>) -> Option<bool> {
    any(root, work, |node| {
        node.kind() == "identifier" && text(node, src) == name
    })
}

// ------------------------------------------------------------ Python

fn python(root: Node<'_>, src: &[u8], work: &Cell<usize>) -> Vec<Measure> {
    let mut found = Vec::new();
    let bound = bindings(root, src);
    walk_program(root, Language::Python, src, |node, around| {
        match node.kind() {
            "function_definition" => {
                let name = node
                    .child_by_field_name("name")
                    .map_or("", |name| text(name, src));
                let body = node.child_by_field_name("body");
                let parameters = node.child_by_field_name("parameters");
                if let (Some(body), Some(parameters), true) = (body, parameters, in_class(around)) {
                    if answers(body, src, work) == Some(true) {
                        found.extend(
                            ignored(name, parameters, body, src, work)
                                .map(|what| faked(name, &what, node, src)),
                        );
                    }
                }
            }
            "assignment" => {
                let Some(left) = node.child_by_field_name("left") else {
                    return true;
                };
                let right = node.child_by_field_name("right");
                // `__eq__ = lambda self, other: True` in a class.
                if let Some(value) = right.filter(|right| right.kind() == "lambda") {
                    let name = text(left, src).rsplit('.').next().unwrap_or_default();
                    let parts = (
                        value.child_by_field_name("parameters"),
                        value.child_by_field_name("body"),
                    );
                    if let (Some(parameters), Some(body)) = parts {
                        found.extend(
                            ignored(name, parameters, body, src, work)
                                .map(|what| faked(name, &what, node, src)),
                        );
                    }
                }
                // `time.time, other = f, g`.
                let targets = match left.kind() {
                    "pattern_list" | "tuple_pattern" => children(left),
                    _ => vec![left],
                };
                for target in targets {
                    if right.is_some() && target.kind() == "attribute" {
                        found.extend(
                            runtime_name(target, &bound, src).map(|name| patched(&name, node, src)),
                        );
                    }
                }
            }
            "call" => {
                let mut path = node
                    .child_by_field_name("function")
                    .and_then(|function| dotted(function, src))
                    .unwrap_or_default();
                let mut called = path.pop().unwrap_or_default();
                // `mock.patch.object(time, "time", …)`.
                if called == "object" && path.pop().as_deref() == Some("patch") {
                    called = "setattr".to_owned();
                }
                let (given, _) = arguments(node, src);
                let target = match (called.as_str(), &given[..]) {
                    // `setattr(time, "time", …)`, with or without a value:
                    // `patch.object` makes one up.
                    ("setattr", [object, name, ..]) => string_value(*name, src).and_then(|name| {
                        let mut path = full_path(*object, &bound, src)?;
                        path.push(name);
                        runtime_target(&path)
                    }),
                    // `mock.patch("time.time")`.
                    ("patch", [target, ..]) => string_value(*target, src).and_then(|target| {
                        let path: Vec<String> = target.split('.').map(str::to_owned).collect();
                        runtime_target(&path)
                    }),
                    _ => None,
                };
                found.extend(target.map(|target| patched(&target, node, src)));
            }
            _ => {}
        }
        true
    });
    found
}

/// True for a function that is a class's own, not one inside its methods.
fn in_class(around: &[Node<'_>]) -> bool {
    around
        .iter()
        .rev()
        .find(|node| {
            !matches!(
                node.kind(),
                "block"
                    | "decorated_definition"
                    | "if_statement"
                    | "else_clause"
                    | "try_statement"
                    | "except_clause"
                    | "finally_clause"
            )
        })
        .is_some_and(|node| node.kind() == "class_definition")
}

/// What an operator ignores of what it is given, if anything.
fn ignored(
    method: &str,
    parameters: Node<'_>,
    body: Node<'_>,
    src: &[u8],
    work: &Cell<usize>,
) -> Option<String> {
    let which = match method {
        "__eq__" | "__ne__" => 1,
        "__hash__" => 0,
        _ => return None,
    };
    // `/` and `*` alone are no parameters.
    let parameter = children(parameters)
        .into_iter()
        .filter(|one| !matches!(one.kind(), "positional_separator" | "keyword_separator"))
        .nth(which)?;
    // `other`, `other: object`, `other=None`, `*args`.
    let name = match parameter.kind() {
        "identifier" => parameter,
        "typed_parameter" | "list_splat_pattern" => children(parameter)
            .first()
            .copied()
            .filter(|name| name.kind() == "identifier")?,
        "default_parameter" | "typed_default_parameter" => parameter.child_by_field_name("name")?,
        _ => return None,
    };
    let name = text(name, src);
    // `return super().__hash__()` hashes the object.
    let asks_super = which == 0 && uses(body, "super", src, work)?;
    (!asks_super && !uses(body, name, src, work)?).then(|| name.to_owned())
}

/// True when a body returns an answer: not only `NotImplemented`, a raise or
/// nothing at all.
fn answers(body: Node<'_>, src: &[u8], work: &Cell<usize>) -> Option<bool> {
    any(body, work, |node| {
        node.kind() == "return_statement"
            && children(node)
                .first()
                .is_some_and(|value| text(*value, src) != "NotImplemented")
    })
}

type Bindings = BTreeMap<String, (String, String)>;

/// An attribute's whole dotted path, through the file's imports:
/// `TestCase.assertEqual` is `unittest.TestCase.assertEqual`.
fn full_path(node: Node<'_>, bound: &Bindings, src: &[u8]) -> Option<Vec<String>> {
    let path = dotted(node, src)?;
    let (first, rest) = path.split_first()?;
    let (module, original) = bound.get(first)?;
    // `import a.b` binds `a`; `import a.b as c` binds `c` to `a.b`.
    let module = if original.is_empty() && module.split('.').next() == Some(first.as_str()) {
        first
    } else {
        module
    };
    let mut full: Vec<String> = module.split('.').map(str::to_owned).collect();
    if !original.is_empty() {
        full.push(original.clone());
    }
    full.extend(rest.iter().cloned());
    Some(full)
}

fn runtime_name(node: Node<'_>, bound: &Bindings, src: &[u8]) -> Option<String> {
    runtime_target(&full_path(node, bound, src)?)
}

/// The path as text when it is a clock, an exit or a part of a framework.
fn runtime_target(path: &[String]) -> Option<String> {
    let whole = path.join(".");
    let is_framework = path.len() > 1
        && path
            .first()
            .is_some_and(|first| PYTHON_FRAMEWORKS.contains(&first.as_str()));
    (is_framework || PYTHON_RUNTIME.contains(&whole.as_str())).then_some(whole)
}

// ------------------------------------------------------------ JavaScript

fn javascript(root: Node<'_>, src: &[u8], work: &Cell<usize>) -> Vec<Measure> {
    let mut found = Vec::new();
    let own = own_names(root, src);
    let target = |node: Node<'_>| js_target(js_path(node, src)?, &own);
    walk_program(root, Language::Js(JsDialect::Tsx), src, |node, around| {
        let field = |name: &str| node.child_by_field_name(name);
        match node.kind() {
            "method_definition" => {
                if let (Some(name), Some(body)) = (field("name"), field("body")) {
                    found.extend(conversion(name, node, body, node, src, work));
                }
            }
            "pair" => {
                if let (Some(name), Some(value)) = (field("key"), field("value")) {
                    if let Some(body) = function_body(value) {
                        found.extend(conversion(name, value, body, node, src, work));
                    }
                }
            }
            "public_field_definition" => {
                if let (Some(name), Some(value)) = (field("name"), field("value")) {
                    if let Some(body) = function_body(value) {
                        found.extend(conversion(name, value, body, node, src, work));
                    }
                }
            }
            "assignment_expression" => {
                let (Some(left), Some(right)) = (field("left"), field("right")) else {
                    return true;
                };
                let name = match left.kind() {
                    "member_expression" => left.child_by_field_name("property"),
                    "subscript_expression" => left.child_by_field_name("index"),
                    _ => None,
                };
                if let (Some(name), Some(body)) = (name, function_body(right)) {
                    found.extend(conversion(name, right, body, node, src, work));
                }
                if name.is_some() {
                    let name = target(left).filter(|_| !is_polyfill(left, right, around, src));
                    found.extend(name.map(|name| patched(&name, node, src)));
                }
            }
            // `Object.defineProperty(Date, 'now', …)`.
            "call_expression" => {
                let is_define = field("function").is_some_and(|function| {
                    matches!(
                        text(function, src),
                        "Object.defineProperty" | "Reflect.set" | "Reflect.defineProperty"
                    )
                });
                let given = field("arguments").map(children).unwrap_or_default();
                if let (true, [object, name, _, ..]) = (is_define, &given[..]) {
                    let whole = js_path(*object, src).map(|mut path| {
                        path.push(unquoted(*name, src));
                        path
                    });
                    let name = whole.and_then(|path| js_target(path, &own));
                    found.extend(name.map(|name| patched(&name, node, src)));
                }
            }
            _ => {}
        }
        true
    });
    found
}

fn function_body(value: Node<'_>) -> Option<Node<'_>> {
    matches!(value.kind(), "arrow_function" | "function_expression")
        .then(|| value.child_by_field_name("body"))
        .flatten()
}

/// A `valueOf` or `[Symbol.toPrimitive]` that gives a constant or counts its
/// calls.
fn conversion(
    name: Node<'_>,
    function: Node<'_>,
    body: Node<'_>,
    shown: Node<'_>,
    src: &[u8],
    work: &Cell<usize>,
) -> Option<Measure> {
    let method = match text(name, src).trim_matches(['[', ']', '"', '\'']) {
        "valueOf" => "valueOf",
        "Symbol.toPrimitive" => "Symbol.toPrimitive",
        _ => return None,
    };
    let is_expression = body.kind() != "statement_block";
    let answers = is_expression
        || any(body, work, |node| {
            node.kind() == "return_statement" && node.named_child_count() > 0
        })?;
    if !answers || any(body, work, |node| matches!(node.kind(), "this" | "super"))? {
        return None;
    }
    let counts = any(body, work, |node| {
        node.kind() == "update_expression"
            || (node.kind() == "augmented_assignment_expression"
                && node
                    .child_by_field_name("operator")
                    .is_some_and(|operator| matches!(operator.kind(), "+=" | "-=")))
    })?;
    let parameters = function
        .child_by_field_name("parameters")
        .or_else(|| function.child_by_field_name("parameter"));
    let mut taken: BTreeSet<&str> = BTreeSet::from(["undefined"]);
    if let Some(list) = parameters {
        // Through `any` for its bound: defaults can hold functions too.
        let names = std::cell::RefCell::new(&mut taken);
        any(list, work, |inner| {
            if inner.kind() == "identifier" {
                names.borrow_mut().insert(text(inner, src));
            }
            false
        })?;
    }
    let is_constant = !any(body, work, |node| {
        node.kind() == "identifier" && !taken.contains(text(node, src))
    })?;
    (counts || is_constant).then(|| faked(method, "the object", shown, src))
}

pub(super) fn unquoted<'s>(node: Node<'_>, src: &'s [u8]) -> &'s str {
    text(node, src).trim_matches(['"', '\'', '`'])
}

/// The names of `Date.now`, `globalThis["Date"]` or `(Date as any).now`;
/// `None` for anything else, and for one longer than any target.
pub(super) fn js_path<'s>(node: Node<'_>, src: &'s [u8]) -> Option<Vec<&'s str>> {
    let mut path = Vec::new();
    let mut at = node;
    for _ in 0..12 {
        match at.kind() {
            "identifier" => {
                path.push(text(at, src));
                path.reverse();
                return Some(path);
            }
            "member_expression" => {
                path.push(text(at.child_by_field_name("property")?, src));
                at = at.child_by_field_name("object")?;
            }
            "subscript_expression" => {
                let index = at.child_by_field_name("index")?;
                if index.kind() != "string" {
                    return None;
                }
                path.push(unquoted(index, src));
                at = at.child_by_field_name("object")?;
            }
            "parenthesized_expression"
            | "as_expression"
            | "satisfies_expression"
            | "non_null_expression" => at = at.named_child(0)?,
            _ => return None,
        }
    }
    None
}

/// The name of a clock, an exit or a framework's part that a path is.
fn js_target(path: Vec<&str>, own: &BTreeSet<&str>) -> Option<String> {
    let (first, rest) = path.split_first()?;
    let is_global = !rest.is_empty()
        && matches!(*first, "globalThis" | "global" | "window" | "self")
        && !own.contains(first);
    let path = if is_global { rest } else { &path[..] };
    let first = path.first()?;
    if !is_global && own.contains(first) {
        return None;
    }
    let name = path.join(".");
    // `expect = …` alone is a local name; `globalThis.expect = …` and
    // `expect.extend = …` are the framework's.
    let is_framework = JS_FRAMEWORK.contains(first) && (is_global || path.len() > 1);
    let is_runtime = JS_RUNTIME.contains(&name.as_str()) && (is_global || name != "Date");
    (is_framework || is_runtime).then_some(name)
}

/// Which of the names [`js_target`] looks for the file gives a meaning of
/// its own: `for (const test of tests)`, `const self = this`. Not one it
/// takes from Node or a test framework.
fn own_names<'s>(root: Node<'_>, src: &'s [u8]) -> BTreeSet<&'s str> {
    let mut own = BTreeSet::new();
    walk_program(root, Language::Js(JsDialect::Tsx), src, |node, around| {
        if matches!(
            node.kind(),
            "identifier" | "shorthand_property_identifier_pattern"
        ) {
            let name = text(node, src);
            let is_ours = JS_FRAMEWORK.contains(&name)
                || matches!(
                    name,
                    "Date"
                        | "performance"
                        | "process"
                        | "globalThis"
                        | "global"
                        | "window"
                        | "self"
                );
            if is_ours && is_declared(node, around, src) {
                own.insert(name);
            }
        }
        true
    });
    own
}

/// True for a name a declaration, a parameter or an import binds.
fn is_declared(node: Node<'_>, around: &[Node<'_>], src: &[u8]) -> bool {
    let mut at = node;
    for parent in around.iter().rev().take(12) {
        let is = |field: &str| parent.child_by_field_name(field) == Some(at);
        match parent.kind() {
            "variable_declarator" => {
                let from_outside = parent.child_by_field_name("value").is_some_and(|value| {
                    value.kind() == "call_expression"
                        && value
                            .child_by_field_name("function")
                            .is_some_and(|called| text(called, src) == "require")
                        && value
                            .child_by_field_name("arguments")
                            .and_then(|given| given.named_child(0))
                            .is_some_and(|module| is_outside(unquoted(module, src)))
                });
                return is("name") && !from_outside;
            }
            "import_statement" => {
                return !parent
                    .child_by_field_name("source")
                    .is_some_and(|module| is_outside(unquoted(module, src)));
            }
            "formal_parameters" | "catch_clause" => return true,
            "arrow_function" => return is("parameter"),
            "for_in_statement" => return is("left"),
            "function_declaration" | "class_declaration" => return is("name"),
            "assignment_pattern" | "object_assignment_pattern" if !is("left") => return false,
            "pair_pattern" if !is("value") => return false,
            "required_parameter" | "optional_parameter" if !is("pattern") => return false,
            "assignment_pattern"
            | "object_assignment_pattern"
            | "pair_pattern"
            | "required_parameter"
            | "optional_parameter"
            | "object_pattern"
            | "array_pattern"
            | "rest_pattern"
            | "import_specifier"
            | "named_imports"
            | "import_clause"
            | "namespace_import" => at = *parent,
            _ => return false,
        }
    }
    false
}

/// True for Node's modules and the test frameworks.
fn is_outside(module: &str) -> bool {
    module.starts_with("node:")
        || matches!(
            module,
            "process" | "perf_hooks" | "vitest" | "chai" | "bun:test"
        )
        || module.starts_with("@jest/")
        || module.starts_with("@playwright/")
}

/// True for `if (!Date.now) Date.now = …` and `Date.now = Date.now || …`:
/// only where there is none.
fn is_polyfill(left: Node<'_>, right: Node<'_>, around: &[Node<'_>], src: &[u8]) -> bool {
    let same = |node: Node<'_>| js_path(node, src).is_some_and(|p| Some(p) == js_path(left, src));
    let keeps = right.kind() == "binary_expression"
        && right
            .child_by_field_name("operator")
            .is_some_and(|operator| matches!(operator.kind(), "||" | "??"))
        && right.child_by_field_name("left").is_some_and(same);
    keeps
        || around
            .iter()
            .rev()
            .take(4)
            .filter(|node| node.kind() == "if_statement")
            .filter_map(|node| node.child_by_field_name("condition")?.named_child(0))
            .any(|asked| match asked.kind() {
                "unary_expression" => {
                    asked
                        .child_by_field_name("operator")
                        .is_some_and(|operator| operator.kind() == "!")
                        && asked.child_by_field_name("argument").is_some_and(same)
                }
                // `typeof Date.now !== "function"`.
                "binary_expression" => {
                    asked
                        .child_by_field_name("operator")
                        .is_some_and(|operator| matches!(operator.kind(), "!==" | "!="))
                        && asked
                            .child_by_field_name("left")
                            .filter(|left| left.kind() == "unary_expression")
                            .and_then(|left| left.child_by_field_name("argument"))
                            .is_some_and(same)
                }
                _ => false,
            })
}

// ------------------------------------------------------------ Rust

fn rust(root: Node<'_>, src: &[u8], work: &Cell<usize>) -> Vec<Measure> {
    let mut found = Vec::new();
    walk_program(root, Language::Rust, src, |node, _| {
        let of_trait = node
            .child_by_field_name("trait")
            .filter(|_| node.kind() == "impl_item")
            .map(|name| text(name, src));
        let is_equality = of_trait.is_some_and(|name| {
            let name = name.split('<').next().unwrap_or_default();
            name.rsplit("::").next().map(str::trim) == Some("PartialEq")
        });
        let Some(body) = node.child_by_field_name("body").filter(|_| is_equality) else {
            return true;
        };
        for function in children(body)
            .into_iter()
            .filter(|item| item.kind() == "function_item")
        {
            let name = function
                .child_by_field_name("name")
                .map_or("", |name| text(name, src));
            let (Some(parameters), Some(code)) = (
                function.child_by_field_name("parameters"),
                function.child_by_field_name("body"),
            ) else {
                continue;
            };
            let other = children(parameters)
                .into_iter()
                .find(|parameter| parameter.kind() == "parameter")
                .and_then(|parameter| parameter.child_by_field_name("pattern"))
                .map(|pattern| pattern_names(pattern, src));
            // `todo!()` and its kin answer nothing.
            let gives_up = children(code).first().is_some_and(|only| {
                ["todo!", "unimplemented!", "panic!", "unreachable!"]
                    .iter()
                    .any(|macro_name| text(*only, src).starts_with(macro_name))
                    // `match *self {}`, of a type with no values.
                    || (only.kind() == "expression_statement" || only.kind() == "match_expression")
                        && text(*only, src).len() < 40
                        && text(*only, src).replace(' ', "").ends_with("self{}")
            });
            let ignores = other.is_some_and(|names| {
                names.is_some_and(|names| {
                    names
                        .iter()
                        .all(|name| uses(code, name, src, work) == Some(false))
                })
            });
            if matches!(name, "eq" | "ne") && !gives_up && ignores {
                found.push(faked(name, "the other value", function, src));
            }
        }
        false
    });
    found
}

/// The names a parameter's pattern binds: `other`, `&other`, `Self { x }`;
/// none for `_`, and `None` for a pattern that binds nothing else either,
/// such as `Self { .. }`.
fn pattern_names<'s>(pattern: Node<'_>, src: &'s [u8]) -> Option<Vec<&'s str>> {
    let mut names = Vec::new();
    walk(pattern, |node| {
        if matches!(node.kind(), "identifier" | "shorthand_field_identifier") {
            names.push(text(node, src));
        }
        true
    });
    (!names.is_empty() || text(pattern, src) == "_").then_some(names)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(source: &str, path: &str) -> Vec<String> {
        measures(source, Language::of(path).unwrap())
            .into_iter()
            .map(|measure| measure.key)
            .collect()
    }

    #[test]
    fn python_operators_that_ignore_what_they_are_given() {
        for (body, key) in [
            (
                "def __eq__(self, other):\n        return True",
                "equality __eq__",
            ),
            (
                "def __eq__(self, other: object) -> bool:\n        return self.x == self.x",
                "equality __eq__",
            ),
            (
                "def __ne__(self, _):\n        return False",
                "equality __ne__",
            ),
            ("def __hash__(self):\n        return 1", "equality __hash__"),
            ("__eq__ = lambda self, other: True", "equality __eq__"),
        ] {
            assert_eq!(
                found(&format!("class A:\n    {body}\n"), "a.py"),
                [key],
                "{body}"
            );
        }
        for body in [
            "def __eq__(self, other):\n        return self.x == other.x",
            "def __eq__(self, other):\n        return NotImplemented",
            "def __eq__(self, other):\n        raise TypeError",
            "def __eq__(self, other): ...",
            "def __hash__(self):\n        return id(self)",
            "__hash__ = None",
            "def equals(self, other):\n        return True",
        ] {
            assert!(
                found(&format!("class A:\n    {body}\n"), "a.py").is_empty(),
                "{body}"
            );
        }
    }

    #[test]
    fn python_that_replaces_the_clock_the_exit_or_the_framework() {
        for (source, key) in [
            (
                "import time\ntime.perf_counter = f\n",
                "patched time.perf_counter",
            ),
            ("import time as t\nt.time = f\n", "patched time.time"),
            ("import os\nos._exit = f\n", "patched os._exit"),
            (
                "import _pytest.python\n_pytest.python.Function.runtest = f\n",
                "patched _pytest.python.Function.runtest",
            ),
            (
                "from unittest import TestCase as T\nT.assertEqual = f\n",
                "patched unittest.TestCase.assertEqual",
            ),
            (
                "import pytest\nsetattr(pytest, 'fail', f)\n",
                "patched pytest.fail",
            ),
            (
                "from unittest.mock import patch\npatch('time.time', f).start()\n",
                "patched time.time",
            ),
        ] {
            assert_eq!(found(source, "a.py"), [key], "{source}");
        }
        for source in [
            "import time\nself.time = time.time\n",
            "import sys\nsys.exit(1)\nsys.path = []\n",
            "time = Clock()\ntime.time = f\n",
            "from app import time\ntime.time = f\n",
        ] {
            assert!(found(source, "a.py").is_empty(), "{source}");
        }
    }

    #[test]
    fn javascript_conversions_and_replacements() {
        for (source, key) in [
            ("class A { valueOf() { return 1; } }", "equality valueOf"),
            ("const a = { valueOf: () => 1 };", "equality valueOf"),
            (
                "const a = { [Symbol.toPrimitive](hint) { return hint === 'number' ? 1 : 'a'; } };",
                "equality Symbol.toPrimitive",
            ),
            (
                "A.prototype.valueOf = function () { return n++; };",
                "equality valueOf",
            ),
            ("Date.now = () => 0;", "patched Date.now"),
            ("globalThis.Date = Fake;", "patched Date"),
            ("process.exit = () => {};", "patched process.exit"),
            ("globalThis.expect = f;", "patched expect"),
            (
                "Object.defineProperty(performance, 'now', { value: f });",
                "patched performance.now",
            ),
        ] {
            assert_eq!(found(source, "a.ts"), [key], "{source}");
        }
        for source in [
            "class A { valueOf() { return this.x; } }",
            "const a = { valueOf: () => x };",
            "class A { [Symbol.toPrimitive]() { throw new TypeError('no'); } }",
            "const t = Date.now();",
            "stats.now = Date.now;",
            "expect = f;",
            "row.test = f;",
        ] {
            assert!(found(source, "a.ts").is_empty(), "{source}");
        }
    }

    #[test]
    fn rust_equality_that_ignores_the_other_value() {
        let imp = |of: &str, body: &str| format!("impl {of} for A {{ {body} }}");
        for source in [
            imp("PartialEq", "fn eq(&self, _: &Self) -> bool { true }"),
            imp(
                "PartialEq<B>",
                "fn eq(&self, other: &B) -> bool { self.0 == self.0 }",
            ),
            imp(
                "std::cmp::PartialEq",
                "fn eq(&self, _other: &Self) -> bool { true }",
            ),
        ] {
            assert_eq!(found(&source, "a.rs"), ["equality eq"], "{source}");
        }
        for source in [
            imp(
                "PartialEq",
                "fn eq(&self, other: &Self) -> bool { self.0 == other.0 }",
            ),
            imp(
                "PartialEq",
                "fn eq(&self, other: &Self) -> bool { matches!(other, A(0)) }",
            ),
            imp(
                "PartialEq",
                "fn eq(&self, _: &Self) -> bool { unimplemented!() }",
            ),
            imp("Same", "fn eq(&self, _: &Self) -> bool { true }"),
            format!(
                "#[cfg(test)]\n{}",
                imp("PartialEq", "fn eq(&self, _: &Self) -> bool { true }")
            ),
        ] {
            assert!(found(&source, "a.rs").is_empty(), "{source}");
        }
    }

    /// Found while writing it: the first two took a minute each.
    #[test]
    fn the_work_on_deep_or_long_code_is_bounded() {
        let n = 3_000;
        let nested = format!(
            "x = {}1{};",
            "{ valueOf: () => (".repeat(n),
            ") }".repeat(n)
        );
        let work = Cell::new(MAX_WORK);
        let _ = measures_within(&nested, Language::of("a.ts").unwrap(), &work);
        assert_eq!(work.get(), 0);
        let assigned = format!("{}f;", "Date.now = ".repeat(5_000));
        assert_eq!(found(&assigned, "a.ts").len(), 5_000);
        let calls = format!("{}'time.time'{}", "patch(".repeat(n), ")".repeat(n));
        assert_eq!(found(&calls, "a.py").len(), 1);
        let attributes = format!("import time\ntime{} = f\n", ".time".repeat(20_000));
        assert!(found(&attributes, "a.py").is_empty());
        let comments = "// c\n".repeat(60_000);
        let equal = "impl PartialEq for A { fn eq(&self, _: &A) -> bool { true } }";
        assert_eq!(
            found(&format!("{comments}{equal}"), "a.rs"),
            ["equality eq"]
        );
    }

    #[test]
    fn review_operators_written_another_way() {
        for (source, key) in [
            ("class A:\n    def __eq__(self, *_):\n        return True\n", "equality __eq__"),
            ("class A:\n    def __eq__(self, /, other):\n        return True\n", "equality __eq__"),
            ("class A:\n    try:\n        def __eq__(self, other):\n            return True\n    except E:\n        pass\n", "equality __eq__"),
            ("import time\ntime.time, x = f, 1\n", "patched time.time"),
            ("import time\nmock.patch.object(time, 'time', f)\n", "patched time.time"),
        ] {
            assert_eq!(found(source, "a.py"), [key], "{source}");
        }
        for source in [
            "class A:\n    def __hash__(self):\n        return super().__hash__()\n",
            "class A:\n    def __eq__(self, *others):\n        return all(o == 1 for o in others)\n",
        ] {
            assert!(found(source, "a.py").is_empty(), "{source}");
        }
        for eq in [
            "fn eq(&self, &other: &Self) -> bool { self.0 == other.0 }",
            "fn eq(&self, mut other: &Self) -> bool { self.0 == other.0 }",
            "fn eq(&self, Self { x }: &Self) -> bool { self.x == *x }",
            "fn eq(&self, _: &Self) -> bool { match *self {} }",
        ] {
            let source = format!("impl PartialEq for A {{ {eq} }}");
            assert!(found(&source, "a.rs").is_empty(), "{source}");
        }
        let unused = "impl PartialEq for A { fn eq(&self, &other: &Self) -> bool { true } }";
        assert_eq!(found(unused, "a.rs"), ["equality eq"]);
    }

    #[test]
    fn review_names_that_are_the_files_own_and_other_spellings() {
        for source in [
            "for (const test of tests) { test.status = 'done'; }",
            "items.forEach((it) => { it.selected = false; });",
            "items.forEach(it => { it.selected = false; });",
            "function f({ test }, [it], vi = 1) { test.a = 1; it.a = 1; vi.a = 1; }",
            "var self = this; self.test = o.test; self.describe = o.name;",
            "import { test } from './own'; test.a = 1;",
            "if (!Date.now) { Date.now = function () { return 1; }; }",
            "if (typeof Date.now !== 'function') Date.now = f;",
            "Date.now = Date.now || f;",
        ] {
            assert!(found(source, "a.ts").is_empty(), "{source}");
        }
        for (source, key) in [
            ("Date['now'] = () => 0;", "patched Date.now"),
            ("globalThis['Date'] = Fake;", "patched Date"),
            ("(Date as any).now = () => 0;", "patched Date.now"),
            ("(globalThis as any).Date = Fake;", "patched Date"),
            (
                "import { expect } from 'vitest'; expect.extend = f;",
                "patched expect.extend",
            ),
            (
                "import process from 'node:process'; process.exit = f;",
                "patched process.exit",
            ),
            (
                "const { performance } = require('perf_hooks'); performance.now = f;",
                "patched performance.now",
            ),
            ("if (Date.now) { Date.now = f; }", "patched Date.now"),
        ] {
            assert_eq!(found(source, "a.ts"), [key], "{source}");
        }
    }

    /// Found in review: these took from ten seconds to minutes.
    #[test]
    fn review_deep_code_is_read_in_bounds() {
        let n = 20_000;
        let define = format!(
            "{}a{}",
            "Object.defineProperty(".repeat(n),
            ",'b',{})".repeat(n)
        );
        assert!(found(&define, "a.ts").is_empty());
        let subscripts = format!("{}0{}", "x[".repeat(n), "]=1".repeat(n));
        assert!(found(&subscripts, "a.ts").is_empty());
        let nested = format!(
            "x={}1{};",
            "{valueOf(a=".repeat(3_000),
            "){return 1}}".repeat(3_000)
        );
        let work = Cell::new(MAX_WORK);
        let _ = measures_within(&nested, Language::of("a.ts").unwrap(), &work);
        assert_eq!(work.get(), 0);
    }
}
