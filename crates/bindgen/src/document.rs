//! Retain physical source positions alongside the dense upstream trace.
use crate::reader::{self, Diagnostic, Document, GuestCursor, Observation};
use serde::{
    Deserialize, Deserializer,
    de::{self, IgnoredAny, MapAccess, Visitor},
};
use std::cell::RefCell;
use trace::{Event, Line, Side};

// Check the envelope before serde picks the first flattened enum variant.
// All trace events use UpperCamelCase. Lower-case extension metadata is fine.
struct Envelope;
impl<'de> Visitor<'de> for Envelope {
    type Value = ();
    fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str("a trace object")
    }
    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<(), M::Error> {
        let mut event = false;
        while let Some(name) = map.next_key::<String>()? {
            if name.starts_with(char::is_uppercase) {
                if event {
                    return Err(de::Error::custom(format!("unexpected second event {name}")));
                }
                event = true;
            }
            map.next_value::<IgnoredAny>()?;
        }
        Ok(())
    }
}

#[derive(Deserialize)]
struct Row {
    #[serde(flatten, deserialize_with = "check_envelope")]
    _envelope: (),
    #[serde(flatten)]
    line: Line,
}

fn check_envelope<'de, D: Deserializer<'de>>(de: D) -> Result<(), D::Error> {
    de.deserialize_map(Envelope)
}

fn decode(raw: &str) -> Result<Line, String> {
    let Row { line, .. } = serde_json::from_str(raw).map_err(|e| e.to_string())?;
    let host = matches!(line.event, Event::ExportRet(_)) || line.event.host_end().is_some();
    if host != matches!(line.side, Side::Host(_)) {
        return Err("event does not belong to this side".into());
    }
    Ok(line)
}

pub fn strict(text: &str) -> Result<Vec<Line>, String> {
    strict_with_sources(text, |_| {})
}

pub fn strict_with_sources(text: &str, mut visit: impl FnMut(usize)) -> Result<Vec<Line>, String> {
    let lines: Vec<_> = text
        .lines()
        .enumerate()
        .filter(|(_, raw)| !raw.trim().is_empty())
        .map(|(i, raw)| {
            decode(raw)
                .inspect(|_| visit(i + 1))
                .map_err(|message| format!("line {}: {message}", i + 1))
        })
        .collect::<Result<_, _>>()?;
    if lines.is_empty() {
        return Err("empty trace".into());
    }
    Ok(lines)
}

pub fn inspect(text: &str) -> Result<Document, String> {
    let mut lines = vec![];
    let mut sources = vec![];
    let mut skipped = vec![];
    for (i, raw) in text.lines().enumerate() {
        let source_line = i as u32 + 1;
        match decode(raw) {
            Ok(line) => {
                lines.push(line);
                sources.push((source_line, raw));
            }
            Err(message) => skipped.push(Diagnostic {
                source_line,
                message,
            }),
        }
    }
    if lines.is_empty() {
        return Err(match skipped.first() {
            Some(d) => format!("no observations, line {}: {}", d.source_line, d.message),
            None => "empty trace".into(),
        });
    }
    fn numbers(mut indices: Vec<usize>) -> Vec<u32> {
        indices.sort_unstable();
        indices.into_iter().map(|i| i as u32 + 1).collect()
    }
    let deps = trace::analyze(&lines);
    let observations = lines
        .into_iter()
        .zip(sources)
        .zip(deps)
        .enumerate()
        .map(|(i, ((line, (source_line, raw)), deps))| Observation {
            return_value: match &line.event {
                Event::ExportRet(result) => result.ret.clone(),
                event => event
                    .subtask_result()
                    .and_then(|(_, ret)| ret.map(str::to_owned)),
            },
            pair: line.pair_end().map(|(name, _)| name.to_owned()),
            handoffs: line.handoffs().map(|(name, _)| name.to_owned()).collect(),
            pairs: line.pairs().map(str::to_owned).collect(),
            number: i as u32 + 1,
            source_line,
            raw: raw.to_owned(),
            display: line.to_string(),
            side: line.side,
            effects: line.effects,
            causal: numbers(deps.causal),
            stability: numbers(deps.stability),
            at: line.at,
            overhead: line.overhead,
            called_at: line.called_at,
            returned_at: line.returned_at,
        })
        .collect();
    Ok(Document {
        observations,
        skipped,
    })
}

pub struct Cursor(RefCell<trace::Cursor>);

impl GuestCursor for Cursor {
    fn parse(text: String) -> Result<reader::Cursor, String> {
        Ok(reader::Cursor::new(Self(RefCell::new(trace::Cursor::new(
            strict(&text)?,
        )))))
    }

    fn next(&self) -> Option<String> {
        self.0.borrow().next().map(trace::json)
    }

    fn next_of(&self, side: Side) -> Option<String> {
        self.0.borrow().next_of(&side).map(trace::json)
    }

    fn pending(&self) -> Option<String> {
        self.0.borrow().pending().map(trace::json)
    }

    fn push(&self, json: String) -> Result<(), String> {
        self.0.borrow_mut().push(&decode(&json)?)
    }

    fn finish(&self) -> Result<(), String> {
        self.0.borrow().finish()
    }
}
