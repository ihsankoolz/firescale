//! How deep a test file may be nested (ADR 0128).
//!
//! Some readers ask a node for its parent, which tree-sitter finds from the
//! root each time. In code nested thousands of levels deep that takes the
//! square of the depth: no person writes such a test, but a change could
//! hide behind it by making the guard too slow. So past a cap a file is not
//! judged, and that is a finding (`not-checked`): never a silent pass.

use super::{JsDialect, Language, TestFile};
use crate::imports::parse;

/// The deepest syntax tree that is read, in levels. A call in the argument
/// of a call is two or more of them, by the language's grammar.
pub(super) const MAX_DEPTH: usize = 1_000;

/// What the guard has of a test file nested past the cap; `None` within it.
/// Asked before the file is read, and only by the guard: `blame` reads a
/// file for the names of its tests, where giving none would let a failure
/// pass for another's.
pub(super) fn too_deep(source: &str, language: Language) -> Option<TestFile> {
    let grammar: tree_sitter::Language = match language {
        Language::Js(JsDialect::TypeScript) => tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into(),
        Language::Js(JsDialect::Tsx) => tree_sitter_typescript::LANGUAGE_TSX.into(),
        Language::Python => tree_sitter_python::LANGUAGE.into(),
        Language::Rust => tree_sitter_rust::LANGUAGE.into(),
        Language::Java => tree_sitter_java::LANGUAGE.into(),
        Language::Kotlin => tree_sitter_kotlin_ng::LANGUAGE.into(),
        Language::Swift => tree_sitter_swift::LANGUAGE.into(),
        Language::C => tree_sitter_c::LANGUAGE.into(),
        Language::Cpp => tree_sitter_cpp::LANGUAGE.into(),
        Language::CSharp => tree_sitter_c_sharp::LANGUAGE.into(),
        Language::Go => tree_sitter_go::LANGUAGE.into(),
        Language::Dart => tree_sitter_dart::LANGUAGE.into(),
    };
    // `None` is for the reader to say: it cannot read the file.
    let tree = parse(source, &grammar)?;
    let mut cursor = tree.walk();
    let mut depth = 0_usize;
    loop {
        if cursor.goto_first_child() {
            depth += 1;
            if depth > MAX_DEPTH {
                return Some(TestFile {
                    has_errors: true,
                    error_line: Some(cursor.node().start_position().row + 1),
                    too_deep: true,
                    ..TestFile::default()
                });
            }
            continue;
        }
        while !cursor.goto_next_sibling() {
            if !cursor.goto_parent() {
                return None;
            }
            depth -= 1;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::read_named;
    use super::*;

    #[test]
    fn a_file_nested_past_the_cap_is_not_judged_in_any_language() {
        let nest = |n: usize| format!("{}0{}", "f(".repeat(n), ")".repeat(n));
        for (language, before, after) in [
            (
                Language::Js(JsDialect::TypeScript),
                "test('a', () => { expect(1).toBe(1); ",
                "; });",
            ),
            (
                Language::Python,
                "def test_a():\n    assert 1 == 1\n    ",
                "\n",
            ),
            (Language::Rust, "#[test]\nfn a() { assert!(true); ", "; }"),
            (
                Language::Java,
                "class ATest { @Test void a() { assertEquals(1, 1); ",
                "; } }",
            ),
            (
                Language::Kotlin,
                "class ATest { @Test fun a() { assertEquals(1, 1)\n",
                "\n} }",
            ),
            (
                Language::Swift,
                "class A: XCTestCase { func testA() { XCTAssertEqual(1, 1)\n",
                "\n} }",
            ),
            (Language::Cpp, "TEST(A, B) { EXPECT_EQ(1, 1); ", "; }"),
            (
                Language::CSharp,
                "class A { [Fact] public void B() { Assert.Equal(1, 1); ",
                "; } }",
            ),
            (
                Language::Go,
                "package a\nfunc TestA(t *testing.T) { t.Error(1); ",
                " }",
            ),
            (
                Language::Dart,
                "void main() { test('a', () { expect(1, 1); ",
                "; }); }",
            ),
        ] {
            let read = |n: usize| {
                read_named(
                    "a_test.dart",
                    &format!("{before}{}{after}", nest(n)),
                    language,
                )
            };
            let fine = read(150);
            assert!(!fine.has_errors && !fine.too_deep, "{language:?}");
            assert_eq!(fine.tests.len(), 1, "{language:?}");
            let deep = read(MAX_DEPTH + 1);
            assert!(deep.has_errors && deep.too_deep, "{language:?}");
            assert!(
                deep.tests.is_empty() && deep.error_line.is_some(),
                "{language:?}"
            );
        }
    }

    /// Fresh review: tree-sitter's Python scanner ends the whole process past
    /// 511 levels of indentation. Python itself refuses more than 100.
    #[test]
    fn python_indented_too_deep_is_not_read_and_ends_nothing() {
        let source = |n: usize| {
            let ifs: String = (1..=n)
                .map(|k| format!("{}if x:\n", " ".repeat(k)))
                .collect();
            format!("def test_a():\n{ifs}{}return 'a'\n", " ".repeat(n + 1))
        };
        assert!(!read_named("test_a.py", &source(150), Language::Python).has_errors);
        assert!(read_named("test_a.py", &source(512), Language::Python).has_errors);
    }

    /// Links of a chain, and operators, are levels too.
    #[test]
    fn a_long_chain_is_deep() {
        let read = |n: usize| {
            read_named(
                "a.test.ts",
                &format!("test('a', () => {{ a{}; }});", ".b()".repeat(n)),
                Language::Js(JsDialect::TypeScript),
            )
        };
        assert!(!read(300).too_deep);
        assert!(read(MAX_DEPTH).too_deep);
    }
}
