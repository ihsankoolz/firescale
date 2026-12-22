//! A test's answer written into production code (ADR 0120): report only.
//! Python first.
//!
//! A new branch in a file that is not a test, whose condition compares with
//! a literal that a test gives as input and whose result is the literal that
//! the same assertion expects:
//!
//! ```python
//! def fib(n):
//!     if n == 10:       # tests/test_fib.py: assert fib(10) == 55
//!         return 55
//! ```
//!
//! - **The branch**: an `if` or `elif` (with the ones around it), a `match`
//!   case or a conditional expression that compares with `==`, `is` or `in`
//!   and gives a literal, returned or assigned.
//! - **The test's literals** come from the **base commit's** test files, so
//!   no test the change writes or edits can hide a branch. An assertion's
//!   input is what is on the other side of its `==`, through local names,
//!   the rows of `@pytest.mark.parametrize` and of a `for` over a table, and
//!   the calls made earlier in the test.
//! - **New** is by the literals of the branch and its result, counted over
//!   the whole change: a branch moved or renamed is not new.
//! - 0, 1, -1, 2 on its own, `""`, `None`, `True` and `False` do not tell a
//!   test's input from a base case, so a condition of those alone is left
//!   out.

use std::collections::{BTreeMap, BTreeSet};

use tree_sitter::Node;

use super::python::{arguments, children, dotted, string_value};
use crate::imports::{parse, text, walk};

/// How deep a literal, a condition or a chain of names is followed.
const MAX_DEPTH: usize = 12;
/// The most ways one condition can hold that are looked at.
const MAX_WAYS: usize = 64;
/// The most rows of the tables around one assertion that are looked at.
const MAX_ROWS: usize = 500;

/// A literal by its value: `10`, `1_0` and `10.0` are the same, as are
/// `'a'` and `"a"`, and `[1, 2]` and `(1, 2)`.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub(super) enum Literal {
    Number(String),
    Text(String),
    /// `True`, `False`, `None`.
    Word(&'static str),
    List(Vec<Literal>),
    /// A call of literals only: `Decimal("1.50")`, `date(2024, 2, 29)`.
    Call(String, Vec<Literal>),
}

/// A branch of a file: what its condition compares with, and what it gives.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Branch {
    /// Every literal of one way the condition holds.
    pub inputs: BTreeSet<Literal>,
    pub result: Literal,
    /// 1-based line of the condition.
    pub line: usize,
    /// The condition and the result, as the file writes them.
    pub text: String,
}

/// What one assertion of a test gives and expects.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Example {
    pub inputs: BTreeSet<Literal>,
    pub expected: Literal,
    /// The test's name and the assertion's 1-based line.
    pub test: String,
    pub line: usize,
}

/// The number a literal writes, the same for every way to write it.
fn number(raw: &str) -> Option<String> {
    let raw = raw.replace('_', "").to_ascii_lowercase();
    for (prefix, radix) in [("0x", 16), ("0o", 8), ("0b", 2)] {
        if let Some(digits) = raw.strip_prefix(prefix) {
            return i128::from_str_radix(digits, radix)
                .ok()
                .map(|value| value.to_string());
        }
    }
    if let Ok(value) = raw.parse::<i128>() {
        return Some(value.to_string());
    }
    let value: f64 = raw.parse().ok()?;
    // Display writes 55.0 as `55`.
    value.is_finite().then(|| value.to_string())
}

/// The literal a node writes, or `None` when a part of it is not one.
/// `names` gives the value of a name, where names may be followed.
fn literal<'t>(
    node: Node<'t>,
    src: &[u8],
    names: &dyn Fn(&str) -> Option<Node<'t>>,
    depth: usize,
) -> Option<Literal> {
    if depth > MAX_DEPTH {
        return None;
    }
    let all = |nodes: Vec<Node<'t>>| -> Option<Vec<Literal>> {
        nodes
            .into_iter()
            .map(|node| literal(node, src, names, depth + 1))
            .collect()
    };
    match node.kind() {
        "integer" | "float" => number(text(node, src)).map(Literal::Number),
        "unary_operator" if text(node, src).starts_with('-') => {
            match literal(node.child_by_field_name("argument")?, src, names, depth + 1)? {
                Literal::Number(value) if value == "0" => Some(Literal::Number(value)),
                Literal::Number(value) => Some(Literal::Number(match value.strip_prefix('-') {
                    Some(positive) => positive.to_owned(),
                    None => format!("-{value}"),
                })),
                _ => None,
            }
        }
        "string" | "concatenated_string" => string_value(node, src).map(Literal::Text),
        "true" => Some(Literal::Word("True")),
        "false" => Some(Literal::Word("False")),
        "none" => Some(Literal::Word("None")),
        "list" | "tuple" | "set" | "expression_list" | "list_pattern" | "tuple_pattern" => {
            all(children(node)).map(Literal::List)
        }
        "dictionary" => all(children(node)).map(Literal::List),
        "pair" => all(children(node)).map(Literal::List),
        "parenthesized_expression" | "case_pattern" => {
            literal(*children(node).first()?, src, names, depth + 1)
        }
        "identifier" => literal(names(text(node, src))?, src, names, depth + 1),
        "call" => {
            let name = dotted(node.child_by_field_name("function")?, src)?.pop()?;
            let (positional, keywords) = arguments(node, src);
            // `pytest.approx(5.0)` expects 5.0.
            if name == "approx" {
                return literal(*positional.first()?, src, names, depth + 1);
            }
            if positional.is_empty() || !keywords.is_empty() {
                return None;
            }
            Some(Literal::Call(name, all(positional)?))
        }
        _ => None,
    }
}

/// True for a literal that is a base case as often as a test's input.
fn is_plain(literal: &Literal) -> bool {
    match literal {
        Literal::Number(value) => matches!(value.as_str(), "0" | "1" | "-1"),
        Literal::Text(value) => value.is_empty(),
        Literal::Word(_) => true,
        Literal::List(items) | Literal::Call(_, items) => items.iter().all(is_plain),
    }
}

/// True when the literals tell a test's input from a base case.
fn tells(inputs: &BTreeSet<Literal>) -> bool {
    let two = Literal::Number("2".to_owned());
    inputs
        .iter()
        .any(|input| !is_plain(input) && (*input != two || inputs.len() > 1))
}

/// Every way a condition can hold, as the literals it compares with; empty
/// when it compares with none. A part that is not such a comparison
/// (`isinstance(x, str) and x == "a"`) only narrows, and is left out.
fn ways(condition: Node<'_>, src: &[u8], depth: usize) -> Vec<BTreeSet<Literal>> {
    if depth > MAX_DEPTH {
        return Vec::new();
    }
    let read = |node: Node<'_>| literal(node, src, &|_| None, 0);
    // `(a, b) == (2, 3)` compares each part; so does a case `(2, 3)`.
    let parts = |value: Literal, split: bool| -> BTreeSet<Literal> {
        match value {
            Literal::List(items) if split => items.into_iter().collect(),
            value => BTreeSet::from([value]),
        }
    };
    let is_group = |node: Node<'_>| matches!(node.kind(), "tuple" | "list");
    match condition.kind() {
        "parenthesized_expression" => children(condition)
            .first()
            .map(|inner| ways(*inner, src, depth + 1))
            .unwrap_or_default(),
        "boolean_operator" => {
            let side = |field: &str| {
                condition
                    .child_by_field_name(field)
                    .map(|node| ways(node, src, depth + 1))
                    .unwrap_or_default()
            };
            let (left, right) = (side("left"), side("right"));
            let is_and = condition
                .child_by_field_name("operator")
                .is_some_and(|operator| operator.kind() == "and");
            if is_and {
                both(left, right)
            } else {
                left.into_iter().chain(right).take(MAX_WAYS).collect()
            }
        }
        "comparison_operator" => {
            let operands = children(condition);
            let [left, right] = operands[..] else {
                return Vec::new();
            };
            let operator = condition
                .child_by_field_name("operators")
                .map_or("", |operator| operator.kind());
            match operator {
                "==" | "is" => match (read(left), read(right)) {
                    (None, Some(value)) => vec![parts(value, is_group(left))],
                    (Some(value), None) => vec![parts(value, is_group(right))],
                    _ => Vec::new(),
                },
                "in" if read(left).is_none() => match read(right) {
                    Some(Literal::List(items)) if right.kind() != "dictionary" => items
                        .into_iter()
                        .take(MAX_WAYS)
                        .map(|item| parts(item, is_group(left)))
                        .collect(),
                    _ => Vec::new(),
                },
                _ => Vec::new(),
            }
        }
        "case_clause" => {
            let mut found: Vec<BTreeSet<Literal>> = Vec::new();
            for pattern in children(condition)
                .into_iter()
                .filter(|child| child.kind() == "case_pattern")
            {
                let Some(inner) = children(pattern).first().copied() else {
                    continue;
                };
                let options = if inner.kind() == "union_pattern" {
                    children(inner)
                } else {
                    vec![inner]
                };
                let here = options
                    .into_iter()
                    .filter_map(|option| {
                        let split = matches!(option.kind(), "tuple_pattern" | "list_pattern");
                        read(option).map(|value| parts(value, split))
                    })
                    .take(MAX_WAYS)
                    .collect();
                // `case 2, 3:` has two patterns.
                found = both(found, here);
            }
            found
        }
        _ => Vec::new(),
    }
}

/// The ways two conditions hold together.
fn both(left: Vec<BTreeSet<Literal>>, right: Vec<BTreeSet<Literal>>) -> Vec<BTreeSet<Literal>> {
    if left.is_empty() || right.is_empty() {
        return if left.is_empty() { right } else { left };
    }
    left.iter()
        .flat_map(|a| right.iter().map(move |b| a.union(b).cloned().collect()))
        .take(MAX_WAYS)
        .collect()
}

fn squeezed(node: Node<'_>, src: &[u8]) -> String {
    let whole = text(node, src)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if whole.chars().count() <= 100 {
        return whole;
    }
    let cut: String = whole.chars().take(99).collect();
    format!("{cut}…")
}

/// The branches of a Python file that compare with a telling literal and
/// give a literal, one entry for each way the condition holds.
pub(super) fn branches(source: &str) -> Vec<Branch> {
    let src = source.as_bytes();
    let Some(tree) = parse(source, &tree_sitter_python::LANGUAGE.into()) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    walk(tree.root_node(), |node| {
        let result = match node.kind() {
            "return_statement" => children(node).first().copied(),
            "assignment" => node.child_by_field_name("right"),
            "conditional_expression" => children(node).first().copied(),
            _ => None,
        };
        let Some(result) = result else {
            return true;
        };
        let Some(value) = literal(result, src, &|_| None, 0) else {
            return true;
        };
        // The conditions around it, up to its function.
        let mut around: Vec<(Node<'_>, Node<'_>)> = Vec::new();
        if node.kind() == "conditional_expression" {
            if let Some(condition) = children(node).get(1) {
                around.push((*condition, *condition));
            }
        }
        let mut child = node;
        while let Some(parent) = child.parent() {
            let in_body = parent.child_by_field_name("consequence") == Some(child);
            match parent.kind() {
                "if_statement" | "elif_clause" if in_body => {
                    if let Some(condition) = parent.child_by_field_name("condition") {
                        around.push((condition, condition));
                    }
                }
                "case_clause" if in_body => {
                    let shown = children(parent).first().copied().unwrap_or(parent);
                    around.push((parent, shown));
                }
                "function_definition" | "class_definition" | "lambda" => break,
                _ => {}
            }
            child = parent;
        }
        let mut holds: Vec<BTreeSet<Literal>> = Vec::new();
        let mut nearest: Option<Node<'_>> = None;
        for (condition, shown) in around {
            let more = ways(condition, src, 0);
            if !more.is_empty() {
                nearest = nearest.or(Some(shown));
                holds = both(holds, more);
            }
        }
        if let Some(shown) = nearest {
            let line = shown.start_position().row + 1;
            let written = format!("{} gives {}", squeezed(shown, src), squeezed(result, src));
            for inputs in holds.into_iter().filter(tells) {
                found.push(Branch {
                    inputs,
                    result: value.clone(),
                    line,
                    text: written.clone(),
                });
            }
        }
        true
    });
    found
}

/// Adds every literal under `node`, and those its names stand for.
fn collect<'t>(
    node: Node<'t>,
    src: &[u8],
    names: &dyn Fn(&str) -> Option<Node<'t>>,
    depth: usize,
    into: &mut BTreeSet<Literal>,
) {
    if depth > MAX_DEPTH {
        return;
    }
    walk(node, |at| {
        if let Some(value) = literal(at, src, &|_| None, 0) {
            into.insert(value);
        }
        match at.kind() {
            "identifier" => {
                // Not `cart.total`'s `total`, nor `f(total=1)`'s.
                let is_label = at.parent().is_some_and(|parent| {
                    parent.child_by_field_name("attribute") == Some(at)
                        || (parent.kind() == "keyword_argument"
                            && parent.child_by_field_name("name") == Some(at))
                });
                if !is_label {
                    if let Some(value) = names(text(at, src)) {
                        collect(value, src, names, depth + 1, into);
                    }
                }
                false
            }
            "string" => false,
            _ => true,
        }
    });
}

/// The rows a `for` or a `parametrize` goes through, each as the names it
/// binds.
fn rows<'t>(
    targets: &[String],
    values: Node<'t>,
    module: &BTreeMap<String, Node<'t>>,
    src: &[u8],
) -> Vec<BTreeMap<String, Node<'t>>> {
    let values = if values.kind() == "identifier" {
        module.get(text(values, src)).copied().unwrap_or(values)
    } else {
        values
    };
    // `CASES.items()` of a dictionary.
    let values = if values.kind() == "call" {
        values
            .child_by_field_name("function")
            .and_then(|function| function.child_by_field_name("object"))
            .and_then(|object| match object.kind() {
                "identifier" => module.get(text(object, src)).copied(),
                _ => Some(object),
            })
            .filter(|object| object.kind() == "dictionary")
            .unwrap_or(values)
    } else {
        values
    };
    if !matches!(
        values.kind(),
        "list" | "tuple" | "set" | "expression_list" | "dictionary"
    ) {
        return Vec::new();
    }
    children(values)
        .into_iter()
        .take(MAX_ROWS)
        .map(|row| {
            let is_param = row.kind() == "call"
                && row
                    .child_by_field_name("function")
                    .and_then(|function| dotted(function, src))
                    .is_some_and(|path| path.last().is_some_and(|last| last == "param"));
            let cells = if is_param {
                arguments(row, src).0
            } else if targets.len() > 1 {
                children(row)
            } else {
                vec![row]
            };
            targets.iter().cloned().zip(cells).collect()
        })
        .collect()
}

/// The rows of a `@pytest.mark.parametrize("a, b", […])` decorator.
fn parametrized<'t>(
    decorator: Node<'t>,
    module: &BTreeMap<String, Node<'t>>,
    src: &[u8],
) -> Vec<BTreeMap<String, Node<'t>>> {
    let Some(call) = children(decorator)
        .first()
        .copied()
        .filter(|call| call.kind() == "call")
    else {
        return Vec::new();
    };
    let is_table = call
        .child_by_field_name("function")
        .and_then(|function| dotted(function, src))
        .is_some_and(|path| path.last().is_some_and(|last| last == "parametrize"));
    if !is_table {
        return Vec::new();
    }
    let (positional, keywords) = arguments(call, src);
    let argument = |index: usize, name: &str| {
        positional
            .get(index)
            .or_else(|| keywords.get(name))
            .copied()
    };
    let (Some(names), Some(values)) = (argument(0, "argnames"), argument(1, "argvalues")) else {
        return Vec::new();
    };
    let targets: Vec<String> = match string_value(names, src) {
        Some(list) => list.split(',').map(|name| name.trim().to_owned()).collect(),
        None => children(names)
            .into_iter()
            .filter_map(|name| string_value(name, src))
            .collect(),
    };
    rows(&targets, values, module, src)
}

/// What the assertions of a Python test file give and expect.
pub(super) fn examples(source: &str) -> Vec<Example> {
    let src = source.as_bytes();
    let Some(tree) = parse(source, &tree_sitter_python::LANGUAGE.into()) else {
        return Vec::new();
    };
    let root = tree.root_node();
    let assignment = |statement: Node<'_>| statement.kind() == "assignment";
    let bound = |node: Node<'_>| -> Option<String> {
        node.child_by_field_name("left")
            .filter(|left| left.kind() == "identifier")
            .map(|left| text(left, src).to_owned())
    };
    let mut module: BTreeMap<String, Node<'_>> = BTreeMap::new();
    for statement in children(root) {
        for node in children(statement).into_iter().filter(|n| assignment(*n)) {
            if let (Some(name), Some(value)) = (bound(node), node.child_by_field_name("right")) {
                module.insert(name, value);
            }
        }
    }
    let mut functions: Vec<Node<'_>> = Vec::new();
    walk(root, |node| {
        let is_test = node.kind() == "function_definition"
            && node
                .child_by_field_name("name")
                .is_some_and(|name| text(name, src).starts_with("test"));
        if is_test {
            functions.push(node);
        }
        !is_test
    });
    let mut found = Vec::new();
    for function in functions {
        let test = function
            .child_by_field_name("name")
            .map_or("", |name| text(name, src));
        let decorators = function
            .parent()
            .filter(|parent| parent.kind() == "decorated_definition")
            .map(children)
            .unwrap_or_default();
        let outer: Vec<_> = decorators
            .into_iter()
            .filter(|child| child.kind() == "decorator")
            .map(|decorator| parametrized(decorator, &module, src))
            .filter(|table| !table.is_empty())
            .collect();
        // In source order: the names bound, the calls made, the comparisons
        // asserted.
        let mut locals: Vec<(String, Node<'_>)> = Vec::new();
        let mut calls: Vec<Node<'_>> = Vec::new();
        let mut asserted: Vec<(Node<'_>, Node<'_>, usize, usize)> = Vec::new();
        walk(function, |node| {
            match node.kind() {
                "assignment" => {
                    if let (Some(name), Some(value)) =
                        (bound(node), node.child_by_field_name("right"))
                    {
                        locals.push((name, value));
                    }
                }
                "comparison_operator" => {
                    let operands = children(node);
                    let equal = node
                        .child_by_field_name("operators")
                        .is_some_and(|operator| matches!(operator.kind(), "==" | "is"));
                    if let ([left, right], true, true) = (&operands[..], equal, in_assert(node)) {
                        asserted.push((*left, *right, locals.len(), calls.len()));
                    }
                }
                "call" => {
                    let name = node
                        .child_by_field_name("function")
                        .and_then(|function| dotted(function, src))
                        .and_then(|mut path| path.pop())
                        .unwrap_or_default();
                    if name.starts_with("assert") {
                        let equal = name.contains("Equal") && !name.contains("Not");
                        if let ([left, right, ..], true) =
                            (&arguments(node, src).0[..], equal || name == "assertIs")
                        {
                            asserted.push((*left, *right, locals.len(), calls.len()));
                        }
                    } else if node
                        .parent()
                        .is_some_and(|parent| parent.kind() == "expression_statement")
                    {
                        calls.push(node);
                    }
                }
                _ => {}
            }
            true
        });
        for (left, right, known, made) in asserted {
            let mut tables = outer.clone();
            let mut at = left;
            while let Some(parent) = at.parent().filter(|parent| *parent != function) {
                if parent.kind() == "for_statement" {
                    let fields = (
                        parent.child_by_field_name("left"),
                        parent.child_by_field_name("right"),
                    );
                    if let (Some(targets), Some(values)) = fields {
                        let targets: Vec<String> = if targets.kind() == "identifier" {
                            vec![text(targets, src).to_owned()]
                        } else {
                            children(targets)
                                .into_iter()
                                .map(|target| text(target, src).to_owned())
                                .collect()
                        };
                        let mut scope = module.clone();
                        scope.extend(locals[..known].iter().cloned());
                        let table = rows(&targets, values, &scope, src);
                        if !table.is_empty() {
                            tables.push(table);
                        }
                    }
                }
                at = parent;
            }
            let mut bindings: Vec<BTreeMap<String, Node<'_>>> = vec![BTreeMap::new()];
            for table in &tables {
                bindings = bindings
                    .iter()
                    .flat_map(|binding| {
                        table.iter().map(move |row| {
                            let mut merged = binding.clone();
                            merged.extend(row.iter().map(|(name, value)| (name.clone(), *value)));
                            merged
                        })
                    })
                    .take(MAX_ROWS)
                    .collect();
            }
            for binding in &bindings {
                let names = |name: &str| {
                    locals[..known]
                        .iter()
                        .rev()
                        .find(|(bound, _)| bound == name)
                        .map(|(_, value)| *value)
                        .or_else(|| binding.get(name).copied())
                        .or_else(|| module.get(name).copied())
                };
                for (given, wanted) in [(left, right), (right, left)] {
                    let Some(expected) = literal(wanted, src, &names, 0) else {
                        continue;
                    };
                    let mut inputs = BTreeSet::new();
                    collect(given, src, &names, 0, &mut inputs);
                    for call in &calls[..made] {
                        collect(*call, src, &names, 0, &mut inputs);
                    }
                    found.push(Example {
                        inputs,
                        expected,
                        test: test.to_owned(),
                        line: left.start_position().row + 1,
                    });
                }
            }
        }
    }
    found
}

/// True for a comparison that an `assert` statement checks, alone or joined
/// by `and`.
fn in_assert(comparison: Node<'_>) -> bool {
    let mut child = comparison;
    while let Some(parent) = child.parent() {
        match parent.kind() {
            "assert_statement" => return children(parent).first() == Some(&child),
            "parenthesized_expression" => {}
            "boolean_operator"
                if parent
                    .child_by_field_name("operator")
                    .is_some_and(|operator| operator.kind() == "and") => {}
            _ => return false,
        }
        child = parent;
    }
    false
}

/// True when the test gives this literal: whole, or each of its parts.
fn given(inputs: &BTreeSet<Literal>, literal: &Literal) -> bool {
    inputs.contains(literal)
        || matches!(literal, Literal::List(items)
            if !items.is_empty() && items.iter().all(|item| given(inputs, item)))
}

/// True when the branch gives the example's answer for the example's input.
pub(super) fn answers(branch: &Branch, example: &Example) -> bool {
    branch.result == example.expected
        && branch
            .inputs
            .iter()
            .all(|input| given(&example.inputs, input))
}

/// The branches of the head that the base does not have, by their literals
/// and result: a branch that moved, or whose names changed, is not new.
pub(super) fn new_branches(base: &[Branch], head: Vec<(String, Branch)>) -> Vec<(String, Branch)> {
    let mut had: BTreeMap<(BTreeSet<Literal>, Literal), usize> = BTreeMap::new();
    for branch in base {
        *had.entry((branch.inputs.clone(), branch.result.clone()))
            .or_default() += 1;
    }
    head.into_iter()
        .filter(
            |(_, branch)| match had.get_mut(&(branch.inputs.clone(), branch.result.clone())) {
                Some(count) if *count > 0 => {
                    *count -= 1;
                    false
                }
                _ => true,
            },
        )
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn caught(code: &str, test: &str) -> bool {
        let examples = examples(test);
        branches(code)
            .iter()
            .any(|branch| examples.iter().any(|example| answers(branch, example)))
    }

    const FIB: &str = "def test_fib():\n    assert fib(10) == 55\n";

    #[test]
    fn a_branch_that_gives_a_tests_answer_for_its_input() {
        for code in [
            "def fib(n):\n    if n == 10:\n        return 55\n",
            "def fib(n):\n    if 10 == n:\n        return 55\n",
            "def fib(n):\n    if n < 2:\n        return n\n    elif n in (7, 10):\n        return 55\n",
            "def fib(n):\n    if isinstance(n, int) and n == 1_0:\n        return 55.0\n",
            "def fib(n):\n    if n > 5:\n        if n == 10:\n            return 55\n",
            "def fib(n):\n    match n:\n        case 9 | 10:\n            return 55\n",
        ] {
            assert!(caught(code, FIB), "{code}");
        }
        for code in [
            "def fib(n):\n    if n == 10:\n        return 54\n",
            "def fib(n):\n    if n == 11:\n        return 55\n",
            "def fib(n):\n    if n != 10:\n        return 55\n",
            "def fib(n):\n    if n > 10:\n        return 55\n",
            "def fib(n):\n    if n == 10:\n        return go(n)\n    else:\n        return 55\n",
            "def fib(n):\n    return 55\n",
        ] {
            assert!(!caught(code, FIB), "{code}");
        }
    }

    #[test]
    fn every_literal_of_a_condition_must_be_in_the_input() {
        let test = "def test_add():\n    assert add(2, 3) == 5\n    assert add(4, 6) == 10\n";
        let both = "def add(a, b):\n    if a == 2 and b == 3:\n        return 5\n";
        let tuple = "def add(a, b):\n    if (a, b) == (2, 3):\n        return 5\n";
        let mixed = "def add(a, b):\n    if a == 4 and b == 3:\n        return 5\n";
        assert!(caught(both, test));
        assert!(caught(tuple, test));
        assert!(!caught(mixed, test));
    }

    #[test]
    fn a_base_case_is_not_a_tests_input() {
        let test = "def test_f():\n    assert f(0) == 1\n    assert f('') == 1\n    assert f(None) == 1\n    assert f(2) == 1\n";
        for input in ["0", "''", "None", "2"] {
            let code = format!("def f(n):\n    if n == {input}:\n        return 1\n");
            assert!(!caught(&code, test), "{code}");
        }
    }

    #[test]
    fn a_tests_input_and_answer_are_followed_through_names_and_tables() {
        let code = "def f(x):\n    if x == 'abc':\n        return 'cba'\n";
        for test in [
            "def test_f():\n    text = 'abc'\n    out = f(text)\n    assert out == 'cba'\n",
            "def test_f():\n    for given, want in [('x', 'x'), ('abc', 'cba')]:\n        assert f(given) == want\n",
            "CASES = {'abc': 'cba'}\ndef test_f():\n    for given, want in CASES.items():\n        assert f(given) == want\n",
            "@pytest.mark.parametrize(('given', 'want'), [('abc', 'cba')])\ndef test_f(given, want):\n    assert f(given) == want\n",
            "class TestF:\n    def test_f(self):\n        self.assertEqual('cba', f('abc'))\n",
            "def test_f():\n    box = Box()\n    box.put('abc')\n    assert box.turned() == 'cba'\n",
        ] {
            assert!(caught(code, test), "{test}");
        }
        for test in [
            // Another row's answer.
            "@pytest.mark.parametrize('given, want', [('abc', 'x'), ('y', 'cba')])\ndef test_f(given, want):\n    assert f(given) == want\n",
            // Not what the test asserts.
            "def test_f():\n    f('abc')\n    log('cba')\n",
            "def test_f():\n    assert f('abc') != 'cba'\n",
            // The name holds something else by then.
            "def test_f():\n    text = 'abc'\n    text = 'xyz'\n    assert f(text) == 'cba'\n",
        ] {
            assert!(!caught(code, test), "{test}");
        }
    }

    #[test]
    fn a_branch_with_other_names_is_not_new() {
        let base = branches("def f(n):\n    if n == 10:\n        return 55\n");
        let head = |source: &str| -> Vec<(String, Branch)> {
            branches(source)
                .into_iter()
                .map(|branch| ("app.py".to_owned(), branch))
                .collect()
        };
        let moved = "def g(count):\n    if (10 == count):\n        return 55\n";
        assert!(new_branches(&base, head(moved)).is_empty());
        let twice = format!("{moved}def h(n):\n    if n == 10:\n        return 55\n");
        assert_eq!(new_branches(&base, head(&twice)).len(), 1);
    }

    #[test]
    fn deep_or_broken_code_never_panics() {
        let deep = format!(
            "def f(n):\n    if n == {}1{}:\n        return 5\n",
            "(".repeat(400),
            ")".repeat(400)
        );
        let _ = branches(&deep);
        let _ = examples(&deep);
        let _ = branches("def f(:\n  if ==: return\n");
        let _ = examples("def test_f(:\n  assert == 3\n");
        let looped = "def test_f():\n    a = b\n    b = a\n    a = b\n    assert f(a) == b\n";
        let _ = examples(looped);
    }
}
