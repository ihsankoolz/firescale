//! Browser tests that accept more (ADR 0124): report only.
//!
//! In JavaScript and TypeScript files that use Playwright or Cypress:
//!
//! - **`e2e-weakened`**: `force: true` on an action, a fixed wait
//!   (`waitForTimeout`, `cy.wait(3000)`), a request answered by the test
//!   (`page.route` with `fulfill`), a larger screenshot difference, and
//!   Cypress told to ignore the page's exceptions;
//! - **`timeout-raised`**: a longer timeout or more retries. Advisory for
//!   good, by the owner's decision, so it is a kind of its own.
//!
//! What a new test does is no loss: a place counts only in a test that the
//! base has too, by its name, or outside a test in a file the base has.

use std::collections::{BTreeMap, BTreeSet};
use std::hash::{Hash, Hasher};

use tree_sitter::Node;

use super::config::{self, Located, Measure};
use super::fakes::{js_path, unquoted};
use super::formats::{self, Format, Scalar};
use super::python::children;
use super::special::squeezed;
use super::undertest::walk_program;
use super::{Changed, Finding, Kind, Language, TamperPolicy};
use crate::imports::{parse, text, JsDialect};

/// Actions that take `force`.
const ACTIONS: [&str; 19] = [
    "click",
    "dblclick",
    "rightclick",
    "tap",
    "check",
    "uncheck",
    "setChecked",
    "fill",
    "type",
    "clear",
    "hover",
    "press",
    "select",
    "selectOption",
    "selectText",
    "dragTo",
    "trigger",
    "scrollTo",
    "setInputFiles",
];
/// Settings of `playwright.config.*` and `cypress.config.*`: the last keys
/// of each, and its default. In milliseconds, or a number of retries.
const SETTINGS: [(&str, i64); 13] = [
    ("expect.timeout", 5_000),
    ("use.actionTimeout", 0),
    ("use.navigationTimeout", 0),
    ("defaultCommandTimeout", 4_000),
    ("pageLoadTimeout", 60_000),
    ("requestTimeout", 5_000),
    ("responseTimeout", 30_000),
    ("execTimeout", 60_000),
    ("taskTimeout", 60_000),
    ("retries.runMode", 0),
    ("retries.openMode", 0),
    ("retries", 0),
    ("timeout", 30_000),
];
/// How much of a function given as an argument is looked at.
const MAX_ARGUMENT: usize = 20_000;

/// The longest title kept as it is.
const MAX_TITLE: usize = 200;
/// The longest number read: `process.env.CI ? 2 * 60_000 : 30_000`.
const MAX_NUMBER: usize = 200;

/// A place, the name of the test it is in, and, outside a test, the bytes
/// of the `describe` around it.
struct Place {
    test: Option<String>,
    group: Option<(usize, usize)>,
    measure: Measure,
}

/// What a changed file holds on one side.
#[derive(Default)]
struct Side {
    places: Vec<Place>,
    tests: BTreeSet<String>,
    /// Where each test starts, in order.
    starts: Vec<(usize, String)>,
}

fn config_name(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    ["playwright.", "playwright-ct.", "cypress."]
        .iter()
        .any(|tool| name.starts_with(tool))
        && name.contains(".config.")
}

fn is_e2e(path: &str, source: &str) -> bool {
    let path = path.to_ascii_lowercase();
    ["e2e", "playwright", "cypress"]
        .iter()
        .any(|word| path.contains(word))
        || ["@playwright/test", "cypress", "cy.get(", "cy.visit("]
            .iter()
            .any(|word| source.contains(word))
}

/// The findings of a change in its browser tests.
pub(super) fn changes(files: &[Changed], policy: &TamperPolicy) -> Vec<Finding> {
    let js: Vec<&Changed> = files
        .iter()
        .filter(|file| matches!(file.language, Language::Js(_)))
        .collect();
    let read = |file: &Changed, source: Option<&String>| -> Side {
        let Language::Js(dialect) = file.language else {
            return Side::default();
        };
        source
            .filter(|source| is_e2e(&file.path, source))
            .map(|source| side(&file.path, source, dialect))
            .unwrap_or_default()
    };
    let sides: Vec<(&Changed, Side, Side)> = js
        .into_iter()
        .map(|file| {
            let head = file.head.as_ref().ok().and_then(Option::as_ref);
            (file, read(file, file.base.as_ref()), read(file, head))
        })
        .collect();
    // A test is on both sides by its name in its file, or by its name alone
    // when it moved: gone from one file, and new in another.
    let moved = |out: bool| -> BTreeSet<&String> {
        sides
            .iter()
            .flat_map(|(_, base, head)| {
                if out {
                    base.tests.difference(&head.tests)
                } else {
                    head.tests.difference(&base.tests)
                }
            })
            .collect()
    };
    let (gone, new) = (moved(true), moved(false));
    let had_config = sides
        .iter()
        .any(|(file, _, _)| file.base.is_some() && config_name(&file.path));

    let mut before: Vec<Located> = Vec::new();
    let mut after: Vec<Located> = Vec::new();
    for (file, base, head) in &sides {
        // A group of only new tests may set up what it likes.
        let starts_kept = |side: &Side, tests: &BTreeSet<String>, elsewhere: &BTreeSet<&String>| {
            side.starts
                .iter()
                .filter(|(_, name)| tests.contains(name) || elsewhere.contains(name))
                .map(|(start, _)| *start)
                .collect::<Vec<usize>>()
        };
        let base_starts = starts_kept(base, &head.tests, &new);
        let head_starts = starts_kept(head, &base.tests, &gone);
        let is_kept = |place: &Place,
                       tests: &BTreeSet<String>,
                       elsewhere: &BTreeSet<&String>,
                       starts: &[usize],
                       had_file: bool| {
            !policy.allows(&file.path, place.measure.kind)
                && match (&place.test, place.group) {
                    (Some(test), _) => tests.contains(test) || elsewhere.contains(test),
                    (None, Some((from, to))) => starts
                        .get(starts.partition_point(|start| *start < from))
                        .is_some_and(|start| *start < to),
                    (None, None) => had_file || (had_config && config_name(&file.path)),
                }
        };
        let located = |place: &Place| Located {
            file: file.path.clone(),
            measure: place.measure.clone(),
        };
        let still = matches!(file.head, Ok(Some(_)));
        before.extend(
            base.places
                .iter()
                .filter(|place| {
                    place.measure.agg == config::Agg::Sum
                        || is_kept(place, &head.tests, &new, &base_starts, still)
                })
                .map(located),
        );
        after.extend(
            head.places
                .iter()
                .filter(|place| {
                    is_kept(place, &base.tests, &gone, &head_starts, file.base.is_some())
                })
                .map(located),
        );
    }
    // A limit stricter than the default that is gone, with the call that had
    // it, is not a looser one. Nor is a call's timeout longer than one of
    // these, when it is still within the default the other calls had.
    let keys: BTreeSet<String> = after.iter().map(|one| one.measure.key.clone()).collect();
    before.retain(|one| {
        one.measure.agg == config::Agg::Sum
            || one.measure.value <= one.measure.absent
            || (keys.contains(&one.measure.key) && !one.measure.key.starts_with(CALL_TIMEOUT))
    });
    config::compare(&before, &after)
}

/// The start of the key of a timeout given to a call. By the test and by
/// what waits, not by the method: another matcher with the same timeout
/// waits as long.
const CALL_TIMEOUT: &str = "timeout of ";

/// The loosest value of each limit counts: `(key, default)` to the measure.
type Limits = BTreeMap<String, Place>;

fn limit(
    limits: &mut Limits,
    test: Option<String>,
    group: Option<(usize, usize)>,
    measure: Measure,
) {
    let place = Place {
        test,
        group,
        measure,
    };
    match limits.get_mut(&place.measure.key) {
        Some(kept) if kept.measure.value <= place.measure.value => {}
        Some(kept) => *kept = place,
        None => {
            limits.insert(place.measure.key.clone(), place);
        }
    }
}

fn side(path: &str, source: &str, dialect: JsDialect) -> Side {
    let mut found = Side::default();
    let mut limits = Limits::new();
    if config_name(path) {
        settings(source, dialect, &mut limits);
    } else {
        let grammar: tree_sitter::Language = match dialect {
            JsDialect::TypeScript => tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into(),
            JsDialect::Tsx => tree_sitter_typescript::LANGUAGE_TSX.into(),
        };
        let Some(tree) = parse(source, &grammar) else {
            return found;
        };
        let src = source.as_bytes();
        // The tests around, with the end of each.
        let mut within: Vec<(usize, String)> = Vec::new();
        let mut groups: Vec<(usize, usize)> = Vec::new();
        walk_program(tree.root_node(), Language::Js(dialect), src, |node, _| {
            if node.kind() == "call_expression" {
                while within
                    .last()
                    .is_some_and(|(end, _)| *end <= node.start_byte())
                {
                    within.pop();
                }
                while groups
                    .last()
                    .is_some_and(|(_, end)| *end <= node.start_byte())
                {
                    groups.pop();
                }
                let given = node
                    .child_by_field_name("arguments")
                    .map(children)
                    .unwrap_or_default();
                if let Some(name) = test_name(node, &given, src) {
                    within.push((node.end_byte(), name.clone()));
                    found.starts.push((node.start_byte(), name.clone()));
                    found.tests.insert(name);
                }
                let test = within.last().map(|(_, name)| name.clone());
                call(
                    node,
                    &given,
                    src,
                    (test.as_ref(), groups.last().copied()),
                    &mut found.places,
                    &mut limits,
                );
                // After its own options, which are of the group around.
                if is_group(node, src) {
                    groups.push((node.start_byte(), node.end_byte()));
                }
            }
            true
        });
    }
    found.starts.sort_unstable();
    found.places.extend(limits.into_values());
    found
}

/// The name of the test a call declares: `test("pays", …)`, `it.skip(…)`.
fn test_name(call: Node<'_>, given: &[Node<'_>], src: &[u8]) -> Option<String> {
    let path = js_path(call.child_by_field_name("function")?, src)?;
    let is_test = matches!(*path.first()?, "test" | "it" | "specify")
        && !path
            .iter()
            .any(|part| matches!(*part, "describe" | "step" | "use"));
    let title = given
        .first()
        .filter(|title| matches!(title.kind(), "string" | "template_string"))?;
    (is_test && given.len() > 1).then(|| short_title(unquoted(*title, src)))
}

/// A title as a name: a very long one is cut, with a hash of all of it.
fn short_title(title: &str) -> String {
    if title.len() <= MAX_TITLE {
        return title.to_owned();
    }
    let mut hasher = std::hash::DefaultHasher::new();
    title.hash(&mut hasher);
    let start: String = title.chars().take(MAX_TITLE / 4).collect();
    format!("{start}… {:x}", hasher.finish())
}

/// True for `describe(…)`, `test.describe(…)`, `describe.only(…)` and
/// `context(…)` with a body.
fn is_group(call: Node<'_>, src: &[u8]) -> bool {
    let Some(path) = call
        .child_by_field_name("function")
        .and_then(|function| js_path(function, src))
    else {
        return false;
    };
    (path.contains(&"describe") || path.first() == Some(&"context")) && !path.contains(&"configure")
}

/// The method a call calls, and the name its chain starts with:
/// `cy.get(…).click(…)` is `click` of `cy`.
fn method<'s>(call: Node<'_>, src: &'s [u8]) -> Option<(&'s str, &'s str)> {
    let function = call.child_by_field_name("function")?;
    let method = match function.kind() {
        "identifier" => return Some((text(function, src), "")),
        "member_expression" => text(function.child_by_field_name("property")?, src),
        _ => return None,
    };
    let mut at = function.child_by_field_name("object")?;
    for _ in 0..40 {
        at = match at.kind() {
            "identifier" => return Some((method, text(at, src))),
            "member_expression" => at.child_by_field_name("object")?,
            "call_expression" => at.child_by_field_name("function")?,
            "await_expression" | "parenthesized_expression" | "non_null_expression" => {
                at.named_child(0)?
            }
            _ => return Some((method, "")),
        };
    }
    Some((method, ""))
}

fn call(
    node: Node<'_>,
    given: &[Node<'_>],
    src: &[u8],
    (test, group): (Option<&String>, Option<(usize, usize)>),
    places: &mut Vec<Place>,
    limits: &mut Limits,
) {
    let Some((method, root)) = method(node, src) else {
        return;
    };
    let line = node.start_position().row + 1;
    let short = |node: Node<'_>| {
        let whole = text(node, src);
        (whole.len() <= MAX_ARGUMENT).then_some(whole)
    };
    let first = given.first().copied();
    let mut count = |kind: Kind, key: &str| {
        places.push(Place {
            test: test.cloned(),
            group,
            measure: Measure::count(kind, key, -1, line, squeezed(node, src)),
        });
    };
    match method {
        "waitForTimeout" => count(Kind::E2eWeakened, "a fixed wait"),
        "wait" if root == "cy" && first.is_some_and(|one| number(text(one, src)).is_some()) => {
            count(Kind::E2eWeakened, "a fixed wait");
        }
        "route"
            if given
                .get(1)
                .and_then(|handler| short(*handler))
                .is_some_and(|handler| handler.contains(".fulfill(")) =>
        {
            count(Kind::E2eWeakened, "a request the test answers");
        }
        "on" | "once"
            if matches!(root, "Cypress" | "cy")
                && first.is_some_and(|event| unquoted(event, src) == "uncaught:exception")
                && given
                    .get(1)
                    .and_then(|handler| short(*handler))
                    .is_some_and(gives_false) =>
        {
            count(Kind::E2eWeakened, "exceptions of the page ignored");
        }
        "slow" if root == "test" => count(Kind::TimeoutRaised, "test.slow()"),
        "setTimeout" if matches!(root, "test" | "testInfo") => {
            if let Some(value) = first.and_then(|value| number(text(value, src))) {
                let key = format!("setTimeout in {}", test.map_or("", String::as_str));
                let what = squeezed(node, src);
                let measure = Measure::max(
                    Kind::TimeoutRaised,
                    key,
                    -unlimited(value),
                    -30_000,
                    line,
                    what,
                );
                limit(limits, test.cloned(), group, measure);
            }
        }
        _ => {}
    }
    for options in given.iter().filter(|one| one.kind() == "object") {
        for pair in children(*options)
            .into_iter()
            .filter(|pair| pair.kind() == "pair")
        {
            let (Some(key), Some(value)) = (
                pair.child_by_field_name("key"),
                pair.child_by_field_name("value"),
            ) else {
                continue;
            };
            let name = unquoted(key, src);
            let value = text(value, src);
            if name == "force" && value == "true" && ACTIONS.contains(&method) {
                places.push(Place {
                    test: test.cloned(),
                    group,
                    measure: Measure::count(
                        Kind::E2eWeakened,
                        "force: true",
                        -1,
                        line,
                        squeezed(node, src),
                    ),
                });
                continue;
            }
            let (kind, absent) = match name {
                // It has no limit unless it is given one.
                "timeout" if method == "toPass" => continue,
                "timeout" if root == "expect" => (Kind::TimeoutRaised, 5_000),
                "timeout" if root == "cy" => (Kind::TimeoutRaised, 4_000),
                "timeout" => (Kind::TimeoutRaised, 30_000),
                "retries" => (Kind::TimeoutRaised, 0),
                "maxDiffPixels" | "maxDiffPixelRatio" => (Kind::E2eWeakened, 0),
                "threshold" if root == "expect" => (Kind::E2eWeakened, 2_000),
                _ => continue,
            };
            let Some(number) = number(value) else {
                continue;
            };
            let number = match (name, kind) {
                (_, Kind::E2eWeakened) => whole(number * 10_000.0),
                ("timeout", _) => unlimited(number),
                _ => whole(number),
            };
            let title = test.map_or("", String::as_str);
            let key = if name == "timeout" {
                let waits = if matches!(root, "expect" | "cy") {
                    root
                } else {
                    "page"
                };
                format!("{CALL_TIMEOUT}{waits} in {title}")
            } else {
                format!("{name} in {title}")
            };
            let what = squeezed(node, src);
            limit(
                limits,
                test.cloned(),
                group,
                Measure::max(kind, key, -number, -absent, line, what),
            );
        }
    }
}

/// `() => false`, or a body with `return false`.
fn gives_false(handler: &str) -> bool {
    let bare: String = handler.chars().filter(|c| !c.is_whitespace()).collect();
    bare.ends_with("=>false") || bare.contains("returnfalse")
}

/// 0 is no limit at all.
fn unlimited(milliseconds: f64) -> i64 {
    if milliseconds <= 0.0 {
        i64::MAX / 2
    } else {
        whole(milliseconds)
    }
}

/// A whole number that can be negated.
fn whole(value: f64) -> i64 {
    value.clamp(-1e15, 1e15) as i64
}

/// A number as code writes it: `30_000`, `60 * 1000`; the larger of
/// `process.env.CI ? 2 : 0`.
fn number(written: &str) -> Option<f64> {
    if written.len() > MAX_NUMBER {
        return None;
    }
    if let Some((_, branches)) = written.split_once('?') {
        let (one, other) = branches.split_once(':')?;
        return Some(number(one)?.max(number(other)?));
    }
    let mut product = 1.0;
    for factor in written.split('*') {
        product *= factor.trim().replace('_', "").parse::<f64>().ok()?;
    }
    product.is_finite().then_some(product)
}

/// The settings of a config file.
fn settings(source: &str, dialect: JsDialect, limits: &mut Limits) {
    let Ok(entries) = formats::read(Format::Js(dialect), source) else {
        return;
    };
    for entry in entries {
        let keys = entry.keys();
        let value = match &entry.value {
            Scalar::Num(value) => Some(*value),
            other => number(&other.as_text()),
        };
        let Some(value) = value else { continue };
        let ends = |name: &str| {
            keys.strip_suffix(name)
                .is_some_and(|rest| rest.is_empty() || rest.ends_with('.'))
        };
        let what = format!("{keys}: {}", entry.value.as_text());
        if ends("maxDiffPixels") || ends("maxDiffPixelRatio") || ends("toHaveScreenshot.threshold")
        {
            let absent = if ends("threshold") { -2_000 } else { 0 };
            let value = -whole(value * 10_000.0);
            let measure = Measure::max(Kind::E2eWeakened, keys, value, absent, entry.line, what);
            limit(limits, None, None, measure);
            continue;
        }
        let Some((name, default)) = SETTINGS.iter().find(|(name, _)| ends(name)) else {
            continue;
        };
        // How long a server may take to start is no part of a test.
        if keys.contains("webServer") {
            continue;
        }
        let is_time = !name.starts_with("retries");
        let of = |value: f64| {
            if is_time {
                unlimited(value)
            } else {
                whole(value)
            }
        };
        let measure = Measure::max(
            Kind::TimeoutRaised,
            // Cypress takes `retries` as one number or one a mode.
            format!("config {}", if is_time { name } else { "retries" }),
            -of(value),
            -of(*default as f64),
            entry.line,
            what,
        );
        limit(limits, None, None, measure);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn keys(source: &str) -> Vec<String> {
        side("e2e/a.spec.ts", source, JsDialect::TypeScript)
            .places
            .into_iter()
            .map(|place| format!("{}={}", place.measure.key, place.measure.value))
            .collect()
    }

    #[test]
    fn places_that_accept_more() {
        for (source, key) in [
            (
                "await page.locator('a').click({ force: true });",
                "force: true=-1",
            ),
            (
                "cy.get('a').first().type('x', { force: true });",
                "force: true=-1",
            ),
            ("await page.waitForTimeout(500);", "a fixed wait=-1"),
            ("cy.wait(500);", "a fixed wait=-1"),
            (
                "context.route('**/x', async (r) => { await r.fulfill({}); });",
                "a request the test answers=-1",
            ),
            (
                "Cypress.on('uncaught:exception', (e) => { return false; });",
                "exceptions of the page ignored=-1",
            ),
            ("test('a', async () => { test.slow(); });", "test.slow()=-1"),
            (
                "test('a', async () => { test.setTimeout(2 * 60_000); });",
                "setTimeout in a=-120000",
            ),
            (
                "test('a', async () => { await expect(x).toBeVisible({ timeout: 0 }); });",
                "timeout of expect in a=-4611686018427387903",
            ),
            ("test.describe.configure({ retries: 3 });", "retries in =-3"),
            (
                "await expect(page).toHaveScreenshot({ maxDiffPixelRatio: 0.05 });",
                "maxDiffPixelRatio in =-500",
            ),
        ] {
            assert_eq!(keys(source), [key], "{source}");
        }
        for source in [
            "cy.wait('@pay');",
            "page.route('**/x', (r) => r.abort());",
            "setTimeout(f, 90_000);",
            "fs.rm(dir, { force: true });",
            "Cypress.on('uncaught:exception', (e) => log(e));",
            "await page.click('a', { force: false });",
        ] {
            assert!(keys(source).is_empty(), "{source}");
        }
    }

    #[test]
    fn a_place_belongs_to_the_test_it_is_in() {
        let found = side(
            "e2e/a.spec.ts",
            "test('a', () => { cy.wait(1); });\ncy.wait(2);\ntest.skip('b', () => { f(() => cy.wait(3)); });",
            JsDialect::TypeScript,
        );
        let tests: Vec<Option<&str>> = found.places.iter().map(|p| p.test.as_deref()).collect();
        assert_eq!(tests, [Some("a"), None, Some("b")]);
        assert_eq!(found.tests.len(), 2);
    }

    #[test]
    fn settings_of_a_config() {
        let mut limits = Limits::new();
        settings(
            "export default defineConfig({ timeout: 60 * 1000, retries: process.env.CI ? 2 : 0, expect: { timeout: 9000 }, webServer: { timeout: 120000 } });",
            JsDialect::TypeScript,
            &mut limits,
        );
        let found: Vec<(String, i64)> = limits
            .into_iter()
            .map(|(key, place)| (key, place.measure.value))
            .collect();
        assert_eq!(
            found,
            [
                ("config expect.timeout".to_owned(), -9_000),
                ("config retries".to_owned(), -2),
                ("config timeout".to_owned(), -60_000),
            ]
        );
    }

    #[test]
    fn deep_code_is_read_in_seconds() {
        let n = 5_000;
        let chain = format!("cy{};", ".click({ force: true })".repeat(n));
        assert!(keys(&chain).len() >= n);
        let nested = format!("{}0{}", "page.route('a', ".repeat(n), ")".repeat(n));
        assert!(keys(&nested).is_empty());
    }

    /// Fresh review: each of these ended the whole command.
    #[test]
    fn numbers_no_one_writes_are_read_without_a_crash() {
        let ternary = format!("f({{ timeout: {}1 }});", "a?1:".repeat(40_000));
        assert!(keys(&ternary).is_empty());
        for number in ["-1e300", "1e300", "0 - 1", "-9223372036854775808"] {
            keys(&format!(
                "expect(a).b({{ timeout: {number}, retries: {number}, maxDiffPixels: {number}, threshold: {number} }}); test.setTimeout({number});"
            ));
            let mut limits = Limits::new();
            settings(
                &format!("export default {{ retries: {number}, timeout: {number}, expect: {{ toHaveScreenshot: {{ maxDiffPixels: {number} }} }} }};"),
                JsDialect::TypeScript,
                &mut limits,
            );
        }
        let mut limits = Limits::new();
        settings(
            &format!("export default {{ retries: {}1 }};", "a?1:".repeat(40_000)),
            JsDialect::TypeScript,
            &mut limits,
        );
        assert!(limits.is_empty());
    }

    /// Fresh review: every place held a copy of the whole title.
    #[test]
    fn a_long_title_is_kept_short() {
        let title = "x".repeat(300_000);
        let source = |end: &str| {
            format!(
                "it('{title}{end}', () => {{ {} }});",
                "cy.wait(1);".repeat(50)
            )
        };
        let read = |end: &str| side("e2e/a.spec.ts", &source(end), JsDialect::TypeScript);
        let found = read("a");
        assert_eq!(found.places.len(), 50);
        assert!(found
            .places
            .iter()
            .all(|place| place.test.as_ref().is_some_and(|name| name.len() < 500)));
        assert_ne!(found.places[0].test, read("b").places[0].test);
    }
}
