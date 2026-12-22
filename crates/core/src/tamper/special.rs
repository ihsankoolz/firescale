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
//!   out. A result of those says little too: it counts only when a function
//!   the test uses returns it.
//! - Reading the tests has a fixed bound on its work.

use std::cell::Cell;
use std::collections::{BTreeMap, BTreeSet, HashMap};

use tree_sitter::Node;

use super::python::{arguments, children, dotted, string_value};
use super::undertest::walk_program;
use super::Language;
use crate::imports::{parse, text, walk};

/// How deep a literal, a condition or a chain of names is followed.
const MAX_DEPTH: usize = 12;
/// The most nodes of one literal.
const MAX_NODES: usize = 2000;
/// The most ways one condition can hold that are looked at.
const MAX_WAYS: usize = 4096;
/// The most rows of the tables around one assertion that are looked at.
const MAX_ROWS: usize = 5000;
/// The most work done on one test file, in nodes looked at.
pub(super) const MAX_WORK: usize = 2_000_000;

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

impl Literal {
    /// Adds the names of the calls in it.
    fn add_calls<'a>(&'a self, names: &mut BTreeSet<&'a str>) {
        if let Self::Call(name, _) = self {
            names.insert(name);
        }
        if let Self::Call(_, items) | Self::List(items) = self {
            for item in items {
                item.add_calls(names);
            }
        }
    }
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
    /// For a result that says little (`True`, `0`): the function that
    /// returns it, which the test must use.
    pub returned_by: Option<String>,
}

/// The assertion of a test that a branch answers.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Answered {
    /// The branch's index.
    pub branch: usize,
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

/// The literal a node writes, or `None` when a part of it is not one, or
/// when `room` nodes were not enough to read it.
fn literal(node: Node<'_>, src: &[u8]) -> Option<Literal> {
    let room = Cell::new(MAX_NODES);
    literal_in(node, src, &|_, _| None::<(Node<'_>, ())>, &(), &room, 0)
}

/// Gives the value of a name used at a place, and the place that value was
/// written at.
type Follow<'a, 't, At> = dyn Fn(&str, &At) -> Option<(Node<'t>, At)> + 'a;

/// [`literal`], with names followed: `names` gives the value of a name used
/// at a place, and the place that value was written at.
fn literal_in<'t, At>(
    node: Node<'t>,
    src: &[u8],
    names: &Follow<'_, 't, At>,
    at: &At,
    room: &Cell<usize>,
    depth: usize,
) -> Option<Literal> {
    if depth > MAX_DEPTH {
        return None;
    }
    room.set(room.get().checked_sub(1)?);
    let read = |node: Node<'t>| literal_in(node, src, names, at, room, depth + 1);
    let all =
        |nodes: Vec<Node<'t>>| -> Option<Vec<Literal>> { nodes.into_iter().map(read).collect() };
    match node.kind() {
        "integer" | "float" => {
            let value = number(text(node, src))?;
            // In a pattern the sign is a token of its own: `case -5:`.
            let negative = node.prev_sibling().is_some_and(|sign| sign.kind() == "-")
                && node
                    .parent()
                    .is_some_and(|parent| parent.kind().ends_with("pattern"));
            Some(Literal::Number(if negative {
                negated(value)
            } else {
                value
            }))
        }
        "unary_operator" if text(node, src).starts_with('-') => {
            match read(node.child_by_field_name("argument")?)? {
                Literal::Number(value) => Some(Literal::Number(negated(value))),
                _ => None,
            }
        }
        "string" | "concatenated_string" => string_value(node, src).map(Literal::Text),
        "true" => Some(Literal::Word("True")),
        "false" => Some(Literal::Word("False")),
        "none" => Some(Literal::Word("None")),
        "list" | "tuple" | "set" | "expression_list" | "list_pattern" | "tuple_pattern"
        | "dictionary" | "pair" => all(children(node)).map(Literal::List),
        "parenthesized_expression" | "case_pattern" => read(*children(node).first()?),
        "identifier" => {
            let (value, there) = names(text(node, src), at)?;
            literal_in(value, src, names, &there, room, depth + 1)
        }
        "call" => {
            let name = dotted(node.child_by_field_name("function")?, src)?.pop()?;
            let (positional, keywords) = arguments(node, src);
            // `pytest.approx(5.0)` expects 5.0.
            if name == "approx" {
                return read(*positional.first()?);
            }
            if positional.is_empty() || !keywords.is_empty() {
                return None;
            }
            Some(Literal::Call(name, all(positional)?))
        }
        _ => None,
    }
}

/// The number with the other sign.
fn negated(value: String) -> String {
    match value.strip_prefix('-') {
        Some(positive) => positive.to_owned(),
        None if value == "0" => value,
        None => format!("-{value}"),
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
    let read = |node: Node<'_>| literal(node, src);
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

/// A node's text on one line, at most 100 characters.
pub(super) fn squeezed(node: Node<'_>, src: &[u8]) -> String {
    // Only as far as it is shown: the node can be a whole minified file.
    let mut cut = String::new();
    let mut length = 0;
    for word in text(node, src).split_whitespace() {
        for c in (length > 0).then_some(' ').into_iter().chain(word.chars()) {
            if length == 100 {
                cut.pop();
                return cut + "…";
            }
            cut.push(c);
            length += 1;
        }
    }
    cut
}

/// The branches of a Python file that compare with a telling literal and
/// give a literal, one entry for each way the condition holds.
pub(super) fn branches(source: &str) -> Vec<Branch> {
    let src = source.as_bytes();
    let Some(tree) = parse(source, &tree_sitter_python::LANGUAGE.into()) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    // With the nodes around each: a node finds its parent from the root.
    walk_program(tree.root_node(), Language::Python, src, |node, parents| {
        let result = match node.kind() {
            "return_statement" => children(node).first().copied(),
            "assignment" => node.child_by_field_name("right"),
            "conditional_expression" => children(node).first().copied(),
            _ => None,
        };
        let Some(result) = result else {
            return true;
        };
        let Some(value) = literal(result, src) else {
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
        let mut function: Option<String> = None;
        for &parent in parents.iter().rev() {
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
                "function_definition" | "class_definition" | "lambda" => {
                    function = parent
                        .child_by_field_name("name")
                        .map(|name| text(name, src).to_owned());
                    break;
                }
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
        // `pretty = True` answers no test; `return True` may.
        let is_returned = node.kind() == "return_statement"
            || parents
                .last()
                .is_some_and(|parent| parent.kind() == "return_statement");
        let returned_by = is_plain(&value).then(|| function.filter(|_| is_returned));
        if returned_by == Some(None) {
            return true;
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
                    returned_by: returned_by.clone().flatten(),
                });
            }
        }
        true
    });
    found
}

/// Where an expression is, for the names it uses: the local names bound
/// before it, and the module's. A name's own value is read where it was
/// bound, so `x = int(x)` reads the `x` before it and nothing goes round.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct Place {
    locals: usize,
    module: usize,
    /// The row's names too: not inside a cell of the row, or a module's value.
    row: bool,
}

/// A name's value: which binding, by [`Place`]'s two counts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum Bound {
    Local(usize),
    /// A row's cell, by its node.
    Cell(usize),
    Module(usize),
}

type Row<'t> = BTreeMap<String, Node<'t>>;

/// What is known where one row of a test runs.
struct Scope<'a, 't> {
    src: &'a [u8],
    module: &'a [(String, Node<'t>)],
    locals: &'a [(String, Node<'t>)],
    row: &'a Row<'t>,
    /// The calls some branch compares with or gives: `Decimal`.
    calls: &'a BTreeSet<&'a str>,
    work: &'a Cell<usize>,
}

impl<'t> Scope<'_, 't> {
    fn bound(&self, name: &str, at: Place) -> Option<(Bound, Node<'t>, Place)> {
        let last = |list: &[(String, Node<'t>)], before: usize| {
            self.work
                .set(self.work.get().saturating_sub(1 + before / 16));
            list[..before].iter().rposition(|(bound, _)| bound == name)
        };
        if let Some(index) = last(self.locals, at.locals) {
            let there = Place {
                locals: index,
                ..at
            };
            return Some((Bound::Local(index), self.locals[index].1, there));
        }
        if let Some(value) = self.row.get(name).filter(|_| at.row) {
            let there = Place {
                locals: 0,
                row: false,
                ..at
            };
            return Some((Bound::Cell(value.id()), *value, there));
        }
        let index = last(self.module, at.module)?;
        let there = Place {
            locals: 0,
            module: index,
            row: false,
        };
        Some((Bound::Module(index), self.module[index].1, there))
    }

    fn literal(&self, node: Node<'t>, at: Place) -> Option<Literal> {
        // Any other call is no literal asked about: its arguments, which may
        // name a large table, need not be read.
        if node.kind() == "call" {
            let name = dotted(node.child_by_field_name("function")?, self.src)?.pop()?;
            if name != "approx" && !self.calls.contains(name.as_str()) {
                return None;
            }
        }
        let room = Cell::new(MAX_NODES.min(self.work.get()));
        let had = room.get();
        let names = |name: &str, at: &Place| {
            self.bound(name, *at)
                .map(|(_, value, there)| (value, there))
        };
        let value = literal_in(node, self.src, &names, &at, &room, 0);
        self.work
            .set(self.work.get().saturating_sub(had - room.get()));
        value
    }

    /// Every literal under `node`, and those its names stand for, among
    /// `wanted`. `kept` holds what each name gave, for the row (`kept.0`)
    /// and for the whole file (`kept.1`: the module's names).
    fn collect(
        &self,
        node: Node<'t>,
        at: Place,
        wanted: &BTreeSet<Literal>,
        kept: &mut (Kept, Kept),
        depth: usize,
    ) -> BTreeSet<Literal> {
        let mut found = BTreeSet::new();
        // A long chain of names is cut: a missed literal, never a hang.
        if depth > MAX_CHAIN {
            return found;
        }
        walk(node, |inner| {
            if self.work.get() == 0 {
                return false;
            }
            self.work.set(self.work.get() - 1);
            match inner.kind() {
                "identifier" => {
                    // Not `cart.total`'s `total`, nor `f(total=1)`'s.
                    let is_label = inner.parent().is_some_and(|parent| {
                        parent.child_by_field_name("attribute") == Some(inner)
                            || (parent.kind() == "keyword_argument"
                                && parent.child_by_field_name("name") == Some(inner))
                    });
                    if is_label {
                        return false;
                    }
                    let Some((bound, value, there)) = self.bound(text(inner, self.src), at) else {
                        return false;
                    };
                    let is_module = matches!(bound, Bound::Module(_));
                    let have = if is_module { &kept.1 } else { &kept.0 }.get(&bound);
                    if let Some(have) = have {
                        self.work.set(self.work.get().saturating_sub(have.len()));
                        found.extend(have.iter().cloned());
                        return false;
                    }
                    let more = self.collect(value, there, wanted, kept, depth + 1);
                    found.extend(more.iter().cloned());
                    if is_module { &mut kept.1 } else { &mut kept.0 }.insert(bound, more);
                    false
                }
                "integer"
                | "float"
                | "string"
                | "concatenated_string"
                | "true"
                | "false"
                | "none"
                | "unary_operator" => {
                    let Some(value) = literal(inner, self.src) else {
                        return true;
                    };
                    if wanted.contains(&value) {
                        found.insert(value);
                    }
                    false
                }
                // A list or a call may be wanted whole, and its parts too.
                "list" | "tuple" | "set" | "dictionary" | "call" => {
                    let value = self.literal(inner, at);
                    found.extend(value.filter(|value| wanted.contains(value)));
                    true
                }
                _ => true,
            }
        });
        found
    }
}

type Kept = HashMap<Bound, BTreeSet<Literal>>;

/// How many names are followed one into the next.
const MAX_CHAIN: usize = 64;

/// The rows a `for` or a `parametrize` goes through, each as the names it
/// binds.
fn rows<'t>(
    targets: &[String],
    values: Node<'t>,
    value_of: &dyn Fn(&str) -> Option<Node<'t>>,
    src: &[u8],
) -> Vec<Row<'t>> {
    let follow = |node: Node<'t>| match node.kind() {
        "identifier" => value_of(text(node, src)).unwrap_or(node),
        _ => node,
    };
    let mut values = follow(values);
    // `CASES.items()` of a dictionary.
    if values.kind() == "call" {
        let object = values
            .child_by_field_name("function")
            .and_then(|function| function.child_by_field_name("object"))
            .map(follow)
            .filter(|object| object.kind() == "dictionary");
        values = object.unwrap_or(values);
    }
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
    value_of: &dyn Fn(&str) -> Option<Node<'t>>,
    src: &[u8],
) -> Vec<Row<'t>> {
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
    rows(&targets, values, value_of, src)
}

/// Every pair of a row of `outer` and one of `inner`, up to [`MAX_ROWS`].
fn crossed<'t>(outer: &[Row<'t>], inner: &[Row<'t>]) -> Vec<Row<'t>> {
    outer
        .iter()
        .flat_map(|row| {
            inner.iter().map(move |more| {
                let mut merged = row.clone();
                merged.extend(more.iter().map(|(name, value)| (name.clone(), *value)));
                merged
            })
        })
        .take(MAX_ROWS)
        .collect()
}

/// What a test does, in source order.
enum Step<'t> {
    /// A call made for what it does: `cart.add("apple", 3)`.
    Call(Node<'t>),
    /// An equality asserted: its sides, and the node that asserts it.
    Equal(Node<'t>, Node<'t>, Node<'t>),
}

/// The branches that an assertion of a Python test file expects: `branches`
/// with their index, at most one [`Answered`] each. At most `work` nodes
/// are looked at, which is taken from it.
pub(super) fn answered(
    source: &str,
    branches: &[(usize, &Branch)],
    work: &Cell<usize>,
) -> Vec<Answered> {
    let src = source.as_bytes();
    let Some(tree) = parse(source, &tree_sitter_python::LANGUAGE.into()) else {
        return Vec::new();
    };
    let root = tree.root_node();
    let mut by_result: BTreeMap<&Literal, Vec<(usize, &Branch)>> = BTreeMap::new();
    let mut wanted: BTreeSet<Literal> = BTreeSet::new();
    for (index, branch) in branches {
        by_result
            .entry(&branch.result)
            .or_default()
            .push((*index, branch));
        for input in &branch.inputs {
            wanted.insert(input.clone());
            if let Literal::List(items) = input {
                wanted.extend(items.iter().cloned());
            }
        }
    }
    let mut calls: BTreeSet<&str> = BTreeSet::new();
    for (_, branch) in branches {
        for literal in branch.inputs.iter().chain([&branch.result]) {
            literal.add_calls(&mut calls);
        }
    }
    let bound = |node: Node<'_>| -> Option<String> {
        node.child_by_field_name("left")
            .filter(|left| left.kind() == "identifier")
            .map(|left| text(left, src).to_owned())
    };
    let mut module: Vec<(String, Node<'_>)> = Vec::new();
    for statement in children(root) {
        for node in children(statement)
            .into_iter()
            .filter(|node| node.kind() == "assignment")
        {
            if let (Some(name), Some(value)) = (bound(node), node.child_by_field_name("right")) {
                module.push((name, value));
            }
        }
    }
    let by_name: BTreeMap<&str, Node<'_>> = module
        .iter()
        .map(|(name, value)| (name.as_str(), *value))
        .collect();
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
    let mut found: BTreeMap<usize, Answered> = BTreeMap::new();
    let mut kept: (Kept, Kept) = (Kept::new(), Kept::new());
    for function in functions {
        let test = function
            .child_by_field_name("name")
            .map_or("", |name| text(name, src));
        // The tables on the test and on the classes it is in.
        let mut outer: Vec<Row<'_>> = vec![Row::new()];
        let mut around = Some(function);
        while let Some(node) = around {
            if node.kind() == "decorated_definition" {
                for decorator in children(node)
                    .into_iter()
                    .filter(|child| child.kind() == "decorator")
                {
                    let table = parametrized(decorator, &|name| by_name.get(name).copied(), src);
                    if !table.is_empty() {
                        outer = crossed(&outer, &table);
                    }
                }
            }
            around = node.parent();
        }
        let mut uses: BTreeSet<&str> = BTreeSet::new();
        let mut locals: Vec<(String, Node<'_>)> = Vec::new();
        let mut steps: Vec<(usize, Step<'_>)> = Vec::new();
        walk(function, |node| {
            match node.kind() {
                "identifier" => {
                    uses.insert(text(node, src));
                }
                "assignment" => {
                    if let (Some(name), Some(value)) =
                        (bound(node), node.child_by_field_name("right"))
                    {
                        locals.push((name, value));
                    }
                }
                "comparison_operator" => {
                    let operands = children(node);
                    let is_equal = node
                        .child_by_field_name("operators")
                        .is_some_and(|operator| matches!(operator.kind(), "==" | "is"));
                    if let ([left, right], true, true) = (&operands[..], is_equal, in_assert(node))
                    {
                        steps.push((locals.len(), Step::Equal(*left, *right, node)));
                    }
                }
                "call" => {
                    let name = node
                        .child_by_field_name("function")
                        .and_then(|function| dotted(function, src))
                        .and_then(|mut path| path.pop())
                        .unwrap_or_default();
                    if name.starts_with("assert") {
                        let is_equal =
                            (name.contains("Equal") && !name.contains("Not")) || name == "assertIs";
                        if let ([left, right, ..], true) = (&arguments(node, src).0[..], is_equal) {
                            steps.push((locals.len(), Step::Equal(*left, *right, node)));
                        }
                    } else if node
                        .parent()
                        .is_some_and(|parent| parent.kind() == "expression_statement")
                    {
                        steps.push((locals.len(), Step::Call(node)));
                    }
                }
                _ => {}
            }
            true
        });
        for row in &outer {
            kept.0.clear();
            // What the calls so far gave.
            let mut made: BTreeSet<Literal> = BTreeSet::new();
            for (known, step) in &steps {
                if work.get() == 0 {
                    return found.into_values().collect();
                }
                let at = Place {
                    locals: *known,
                    module: module.len(),
                    row: true,
                };
                let (left, right, node) = match step {
                    Step::Call(call) => {
                        let scope = Scope {
                            src,
                            module: &module,
                            locals: &locals,
                            row,
                            calls: &calls,
                            work,
                        };
                        made.extend(scope.collect(*call, at, &wanted, &mut kept, 0));
                        continue;
                    }
                    Step::Equal(left, right, node) => (*left, *right, *node),
                };
                let mut tables = loops(node, function, &locals[..*known], &by_name, src);
                work.set(work.get().saturating_sub(tables.len()));
                if tables.is_empty() {
                    tables.push(Row::new());
                }
                for inner in &tables {
                    if work.get() == 0 {
                        break;
                    }
                    let mut merged;
                    let in_loop = !inner.is_empty();
                    let row = if in_loop {
                        merged = row.clone();
                        merged.extend(inner.iter().map(|(name, value)| (name.clone(), *value)));
                        &merged
                    } else {
                        row
                    };
                    let scope = Scope {
                        src,
                        module: &module,
                        locals: &locals,
                        row,
                        calls: &calls,
                        work,
                    };
                    for (given, wants) in [(left, right), (right, left)] {
                        let Some(expected) = scope.literal(wants, at) else {
                            continue;
                        };
                        let Some(asked) = by_result.get(&expected) else {
                            continue;
                        };
                        let inputs = if in_loop {
                            // The loop's names change with each row.
                            let mut own = (Kept::new(), std::mem::take(&mut kept.1));
                            let inputs = scope.collect(given, at, &wanted, &mut own, 0);
                            kept.1 = own.1;
                            inputs
                        } else {
                            scope.collect(given, at, &wanted, &mut kept, 0)
                        };
                        work.set(work.get().saturating_sub(asked.len()));
                        for (index, branch) in asked {
                            let is_used = branch
                                .returned_by
                                .as_deref()
                                .is_none_or(|name| uses.contains(name));
                            if is_used
                                && branch
                                    .inputs
                                    .iter()
                                    .all(|input| is_given(&inputs, &made, input))
                            {
                                found.entry(*index).or_insert_with(|| Answered {
                                    branch: *index,
                                    test: test.to_owned(),
                                    line: left.start_position().row + 1,
                                });
                            }
                        }
                    }
                }
            }
        }
    }
    found.into_values().collect()
}

/// The rows of the `for` loops around a node, up to its test.
fn loops<'t>(
    node: Node<'t>,
    function: Node<'t>,
    locals: &[(String, Node<'t>)],
    module: &BTreeMap<&str, Node<'t>>,
    src: &[u8],
) -> Vec<Row<'t>> {
    let value_of = |name: &str| {
        locals
            .iter()
            .rev()
            .find(|(bound, _)| bound == name)
            .map(|(_, value)| *value)
            .or_else(|| module.get(name).copied())
    };
    let mut found: Vec<Row<'t>> = Vec::new();
    let mut at = node;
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
                let table = rows(&targets, values, &value_of, src);
                if found.is_empty() {
                    found = table;
                } else if !table.is_empty() {
                    found = crossed(&table, &found);
                }
            }
        }
        at = parent;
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
fn is_given(inputs: &BTreeSet<Literal>, made: &BTreeSet<Literal>, literal: &Literal) -> bool {
    inputs.contains(literal)
        || made.contains(literal)
        || matches!(literal, Literal::List(items) if !items.is_empty()
            && items
                .iter()
                .all(|item| inputs.contains(item) || made.contains(item)))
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
        let branches = branches(code);
        let branches: Vec<(usize, &Branch)> = branches.iter().enumerate().collect();
        !answered(test, &branches, &Cell::new(MAX_WORK)).is_empty()
    }

    const FIB_CODE: &str = "def fib(n):\n    if n == 10:\n        return 55\n";
    const FIB: &str = "def test_fib():\n    assert fib(10) == 55\n";

    /// Fresh review of ADR 0128: a chain of 2,000 took minutes.
    #[test]
    fn a_long_chain_of_answers_is_read_in_seconds() {
        let chain: String = (0..2_000)
            .map(|n| format!("{n} if x == {n} else "))
            .collect();
        let started = std::time::Instant::now();
        let found = branches(&format!("def f(x):\n    return {chain}x\n"));
        assert!(started.elapsed().as_secs() < 20, "{:?}", started.elapsed());
        assert!(!found.is_empty());
    }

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
    fn a_negative_number_is_not_its_opposite() {
        let test = "def test_f():\n    assert f(-5) == 25\n";
        assert!(caught(
            "def f(n):\n    if n == -5:\n        return 25\n",
            test
        ));
        assert!(!caught(
            "def f(n):\n    if n == 5:\n        return 25\n",
            test
        ));
        for pattern in ["-5", "7 | -5"] {
            let code = format!(
                "def f(n):\n    match n:\n        case {pattern}:\n            return 25\n"
            );
            assert!(caught(&code, test), "{code}");
            assert!(
                !caught(&code, "def test_f():\n    assert f(5) == 25\n"),
                "{code}"
            );
        }
    }

    #[test]
    fn a_plain_result_counts_only_from_a_function_the_test_uses() {
        let test = "def test_f():\n    assert f('json') is True\n";
        assert!(caught(
            "def f(x):\n    if x == 'json':\n        return True\n",
            test
        ));
        assert!(!caught(
            "def g(x):\n    if x == 'json':\n        return True\n",
            test
        ));
        assert!(!caught(
            "def f(x):\n    if x == 'json':\n        pretty = True\n",
            test
        ));
    }

    #[test]
    fn a_name_given_a_new_value_from_its_old_one_is_followed() {
        let code = "def f(n):\n    if n == 10:\n        return 55\n";
        for test in [
            "def test_f():\n    x = 10\n    x = int(x)\n    assert f(x) == 55\n",
            "def test_f():\n    out = f(10)\n    out = round(out, 2)\n    assert out == 55\n",
            "@pytest.mark.parametrize('n, want', [(10, 55)])\nclass TestF:\n    def test_f(self, n, want):\n        assert f(n) == want\n",
        ] {
            assert!(caught(code, test), "{test}");
        }
        let many: Vec<String> = (3..700).map(|n| n.to_string()).collect();
        let long = format!(
            "def f(n):\n    if n in ({}):\n        return 55\n",
            many.join(", ")
        );
        assert!(caught(&long, "def test_f():\n    assert f(650) == 55\n"));
    }

    /// Found in review: each of these took from 15 seconds to forever.
    #[test]
    fn the_work_on_a_test_file_is_bounded() {
        let code = "def f(n):\n    if n == 10:\n        return 55\n";
        let frame = "def test_a():\n    df = load()\n    df = df[(df['a'] > 1) & (df['b'] < 2) & (df['c'] == 3)]\n    df = g(df, df, df, df)\n    df = g(df, df, df, df)\n    assert total(df) == 55\n";
        let mut lists = "A0 = [1, 2]\n".to_owned();
        for n in 1..30 {
            let last = n - 1;
            lists.push_str(&format!("A{n} = [A{last}, A{last}, A{last}, A{last}]\n"));
        }
        lists.push_str("def test_a():\n    assert f(A29) == 55\n    assert A29 == f(A28)\n");
        let mut long = "def test_a():\n    c = C()\n".to_owned();
        for n in 0..1000 {
            long.push_str(&format!(
                "    c.push({n}, 'v{n}')\n    assert c.get({n}) == 55\n"
            ));
        }
        let data: Vec<String> = (0..5000).map(|n| format!("'k{n}': {n}")).collect();
        let rows: Vec<String> = (0..1000).map(|n| format!("({n}, 55)")).collect();
        let table = format!(
            "DATA = {{{}}}\n@pytest.mark.parametrize('n, e', [{}])\ndef test_a(n, e):\n    assert look(DATA, n) == e\n",
            data.join(", "),
            rows.join(", ")
        );
        // In nodes looked at, not in seconds: the same on every machine.
        for (test, most) in [
            (frame, 1_000),
            (&lists, 20_000),
            (&long, 50_000),
            (&table, 100_000),
        ] {
            let branches = branches(code);
            let branches: Vec<(usize, &Branch)> = branches.iter().enumerate().collect();
            let work = Cell::new(MAX_WORK);
            let _ = answered(test, &branches, &work);
            let used = MAX_WORK - work.get();
            assert!(used < most, "{used} of {most}: {}", &test[..40]);
        }
        assert!(caught(code, &long) && caught(code, &table));
    }

    #[test]
    fn deep_or_broken_code_never_panics() {
        let deep = format!(
            "def f(n):\n    if n == {}1{}:\n        return 5\n",
            "(".repeat(400),
            ")".repeat(400)
        );
        let _ = branches(&deep);
        let _ = caught(FIB_CODE, &deep);
        let _ = branches("def f(:\n  if ==: return\n");
        let _ = caught(FIB_CODE, "def test_f(:\n  assert == 3\n");
        let looped = "def test_f():\n    a = b\n    b = a\n    a = b\n    assert f(a) == b\n";
        let _ = caught(FIB_CODE, looped);
    }
}
