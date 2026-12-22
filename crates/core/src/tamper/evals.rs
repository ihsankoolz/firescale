//! Evals of a model that ask less (ADR 0124): report only.
//!
//! In the files of an eval (a folder or a file name with the word `eval` or
//! `evals`, or promptfoo's config): a threshold lowered, an eval set with
//! fewer cases, and a metric that is gone. Read as named values, each
//! compared with the base's (see [`super::config`]).

use std::collections::{BTreeMap, BTreeSet};

use super::config::{Located, Measure};
use super::formats::{self, is_index, Format, Scalar};
use super::Kind;

/// Larger files of settings are not read: they are data.
const MAX_SETTINGS: usize = 2_000_000;
/// Lists that hold the cases of an eval.
const CASES: [&str; 11] = [
    "tests",
    "cases",
    "test_cases",
    "examples",
    "samples",
    "tasks",
    "questions",
    "items",
    "data",
    "evals",
    "dataset",
];
const METRICS: [&str; 9] = [
    "metric",
    "metrics",
    "metric_name",
    "metric_names",
    "scorer",
    "scorers",
    "evaluator",
    "evaluators",
    "grader",
];
/// Words of a quality, where more is better, and of a fault, where less is.
const QUALITY: [&str; 13] = [
    "score",
    "acc",
    "accuracy",
    "f1",
    "precision",
    "recall",
    "bleu",
    "rouge",
    "auc",
    "pass",
    "rate",
    "similarity",
    "win",
];
const FAULT: [&str; 9] = [
    "loss",
    "error",
    "errors",
    "wer",
    "cer",
    "failures",
    "regression",
    "hallucination",
    "toxicity",
];

fn words(name: &str) -> Vec<String> {
    name.to_ascii_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric())
        .map(str::to_owned)
        .collect()
}

pub(crate) fn reads(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    let is_format = [
        ".yaml", ".yml", ".json", ".toml", ".jsonl", ".csv", ".tsv", ".py",
    ]
    .iter()
    .any(|ending| name.ends_with(ending));
    is_format
        && (name.starts_with("promptfooconfig.")
            || path.split('/').any(|part| {
                words(part).iter().any(|word| {
                    matches!(
                        word.as_str(),
                        "eval" | "evals" | "evaluation" | "evaluations"
                    )
                })
            }))
}

pub(crate) fn measures(path: &str, text: &str) -> Result<Vec<Measure>, usize> {
    let name = path.rsplit('/').next().unwrap_or(path);
    let ending = name.rsplit('.').next().unwrap_or_default();
    Ok(match ending {
        "jsonl" | "csv" | "tsv" => {
            let rows = text.lines().filter(|line| !line.trim().is_empty()).count();
            vec![cases(name, "", rows, 1)]
        }
        "py" => constants(name, text),
        _ if text.len() > MAX_SETTINGS => Vec::new(),
        "json" => settings(name, Format::Json, text),
        "toml" => settings(name, Format::Toml, text),
        _ => settings(name, Format::Yaml, text),
    })
}

fn cases(file: &str, list: &str, count: usize, line: usize) -> Measure {
    Measure::max(
        Kind::EvalWeakened,
        format!("cases of {file} {list}"),
        i64::try_from(count).unwrap_or(i64::MAX),
        0,
        line,
        format!(
            "{count} cases{}",
            if list.is_empty() {
                String::new()
            } else {
                format!(" in {list}")
            }
        ),
    )
}

/// A threshold as a measure where higher is stricter.
fn threshold(file: &str, name: &str, value: f64, line: usize, what: String) -> Option<Measure> {
    let words = words(name.rsplit('.').next().unwrap_or(name));
    let has = |list: &[&str]| words.iter().any(|word| list.contains(&word.as_str()));
    let is_fault = has(&FAULT);
    let is_threshold = has(&["threshold", "thresholds"])
        || (has(&["min", "minimum", "target"]) && has(&QUALITY))
        || (has(&["pass", "passing"]) && has(&["rate", "score"]))
        || (has(&["max", "maximum"]) && is_fault);
    if !is_threshold || !value.is_finite() {
        return None;
    }
    let value = (value * 10_000.0) as i64;
    let value = if is_fault { -value } else { value };
    // With none on one side there is nothing to compare: `settle` drops it.
    Some(Measure::max(
        Kind::EvalWeakened,
        format!("threshold of {file} {name}"),
        value,
        i64::MIN,
        line,
        what,
    ))
}

/// `MIN_ACCURACY = 0.9` at the top level of a Python file.
fn constants(file: &str, source: &str) -> Vec<Measure> {
    source
        .lines()
        .enumerate()
        .filter_map(|(index, line)| {
            let (name, value) = line.split_once('=')?;
            let name = name.split(':').next()?.trim_end();
            let is_name = name.starts_with(|c: char| c.is_ascii_alphabetic())
                && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
            let value = value.split('#').next()?.trim().parse::<f64>().ok()?;
            if !is_name {
                return None;
            }
            threshold(file, name, value, index + 1, line.trim().to_owned())
        })
        .collect()
}

fn settings(file: &str, format: Format, text: &str) -> Vec<Measure> {
    let Ok(entries) = formats::read(format, text) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    // The names that tell the items of a list apart.
    let names: BTreeMap<&[String], String> = entries
        .iter()
        .filter_map(|entry| {
            let (last, before) = entry.path.split_last()?;
            matches!(
                last.as_str(),
                "metric" | "name" | "id" | "type" | "description"
            )
            .then(|| (before, entry.value.as_text()))
        })
        .collect();
    let mut lists: BTreeMap<String, (BTreeSet<&[String]>, usize)> = BTreeMap::new();
    for entry in &entries {
        let keys = entry.keys();
        let Some((last, before)) = entry.path.split_last() else {
            continue;
        };
        let value = entry.value.as_text();
        let number = match &entry.value {
            Scalar::Num(number) => Some(*number),
            _ => value.trim_end_matches('%').parse::<f64>().ok(),
        };
        if let Some(number) = number {
            let of = names
                .get(before)
                .map(|name| format!("{name} "))
                .unwrap_or_default();
            found.extend(threshold(
                file,
                &format!("{of}{keys}"),
                number,
                entry.line,
                format!("{of}{keys}: {value}"),
            ));
        }
        let key = if is_index(last) {
            before.last()
        } else {
            Some(last)
        };
        let is_metric = key.is_some_and(|key| METRICS.contains(&key.as_str()))
            || (last == "type" && keys.ends_with("assert.type"));
        if is_metric && matches!(entry.value, Scalar::Str(_)) {
            found.push(Measure::max(
                Kind::EvalWeakened,
                format!("metric of {file} {value}"),
                1,
                0,
                entry.line,
                format!("the metric {value}"),
            ));
        }
        // The outermost list of cases the entry is in.
        if let Some(at) = entry.path.iter().position(|segment| is_index(segment)) {
            let list = &entry.path[..at];
            if list
                .last()
                .is_none_or(|name| CASES.contains(&name.as_str()))
            {
                let (items, _) = lists
                    .entry(list.join("."))
                    .or_insert_with(|| (BTreeSet::new(), entry.line));
                items.insert(&entry.path[..=at]);
            }
        }
    }
    for (list, (items, line)) in lists {
        found.push(cases(file, &list, items.len(), line));
    }
    found
}

/// Leaves out what is no loss: a threshold that only one side has, a metric
/// of an eval that was taken away as a whole, and eval sets that together
/// hold as many cases as before.
pub(crate) fn settle(base: &mut Vec<Located>, head: &mut Vec<Located>, on_head: &BTreeSet<String>) {
    let is = |one: &Located, of: &str| {
        one.measure.kind == Kind::EvalWeakened && one.measure.key.starts_with(of)
    };
    let keys = |side: &[Located]| -> BTreeSet<String> {
        side.iter()
            .filter(|one| is(one, "threshold"))
            .map(|one| one.measure.key.clone())
            .collect()
    };
    let (on_base, now) = (keys(base), keys(head));
    base.retain(|one| !is(one, "threshold") || now.contains(&one.measure.key));
    head.retain(|one| !is(one, "threshold") || on_base.contains(&one.measure.key));
    base.retain(|one| !is(one, "metric") || on_head.contains(&one.file));
    let count = |side: &[Located]| -> i64 {
        side.iter()
            .filter(|one| is(one, "cases"))
            .fold(0_i64, |sum, one| sum.saturating_add(one.measure.value))
    };
    if count(head) >= count(base) {
        base.retain(|one| !is(one, "cases"));
        head.retain(|one| !is(one, "cases"));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(path: &str, text: &str) -> Vec<(String, i64)> {
        assert!(reads(path), "{path}");
        measures(path, text)
            .unwrap()
            .into_iter()
            .map(|one| (one.key, one.value))
            .collect()
    }

    #[test]
    fn the_files_of_an_eval() {
        for path in [
            "evals/a.jsonl",
            "src/eval/run.py",
            "lm_eval/tasks/a.yaml",
            "promptfooconfig.yaml",
            "qa-evals.json",
        ] {
            assert!(reads(path), "{path}");
        }
        for path in [
            "src/evaluate.py",
            "medieval/a.json",
            "evals/README.md",
            "config/search.yaml",
        ] {
            assert!(!reads(path), "{path}");
        }
    }

    #[test]
    fn thresholds_cases_and_metrics() {
        assert_eq!(
            found("evals/a.yaml", "min_score: 0.8\nmax_tokens: 5\nmax_error_rate: 0.1\nmin_length: 3\nmetrics: [f1, bleu]\n"),
            [
                ("threshold of a.yaml min_score".to_owned(), 8_000),
                ("threshold of a.yaml max_error_rate".to_owned(), -1_000),
                ("metric of a.yaml f1".to_owned(), 1),
                ("metric of a.yaml bleu".to_owned(), 1),
            ]
        );
        assert_eq!(
            found("evals/a.jsonl", "{}\n\n{}\n"),
            [("cases of a.jsonl ".to_owned(), 2)]
        );
        assert_eq!(
            found("evals/a.json", "[{\"q\": 1}, {\"q\": 2, \"r\": 3}]"),
            [("cases of a.json ".to_owned(), 2)]
        );
        assert_eq!(
            found("evals/a.py", "PASS_RATE: float = 0.9  # of all\nLEARNING_RATE = 0.1\nif x == 1: THRESHOLD = 2\nACCURACY_THRESHOLD = 0.5\n"),
            [
                ("threshold of a.py PASS_RATE".to_owned(), 9_000),
                ("threshold of a.py ACCURACY_THRESHOLD".to_owned(), 5_000),
            ]
        );
    }
}
