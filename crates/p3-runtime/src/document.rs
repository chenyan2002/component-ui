//! Retain physical source positions alongside the dense upstream trace.
use crate::api::{self, Diagnostic, Document, GuestCursor, Observation};
use serde::{
    Deserialize, Deserializer,
    de::{self, IgnoredAny, MapAccess, Visitor},
};
use std::cell::RefCell;
use std::collections::HashSet;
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
    let host = matches!(
        line.event,
        Event::ExportRet(_)
            | Event::HostDrop(None)
            | Event::HostWrite(_)
            | Event::HostRead(_)
            | Event::HostDone(_)
    );
    if host != matches!(line.side, Side::Host(_)) {
        return Err("event does not belong to this side".into());
    }
    // Visiting a chain twice would make the observation its own predecessor.
    let mut objects = HashSet::new();
    if let Side::Host(name) = &line.side {
        objects.insert(name);
    }
    for name in &line.with {
        if !objects.insert(name) {
            return Err(format!("repeated object {name}"));
        }
    }
    Ok(line)
}

pub fn strict(text: &str) -> Result<Vec<Line>, String> {
    let lines: Vec<_> = text
        .lines()
        .enumerate()
        .filter(|(_, raw)| !raw.trim().is_empty())
        .map(|(i, raw)| decode(raw).map_err(|message| format!("line {}: {message}", i + 1)))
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
    let deps = trace::predecessors(&lines);
    let observations = lines
        .into_iter()
        .zip(sources)
        .zip(deps)
        .enumerate()
        .map(|(i, ((line, (source_line, raw)), mut preds))| {
            preds.sort_unstable();
            preds.dedup();
            Observation {
                number: i as u32 + 1,
                source_line,
                raw: raw.to_owned(),
                display: line.to_string(),
                side: match line.side {
                    Side::Guest(t) => api::Side::Guest(t),
                    Side::Host(h) => api::Side::Host(h),
                },
                with: line.with,
                predecessors: preds.into_iter().map(|p| p as u32 + 1).collect(),
                at: line.at,
                overhead: line.overhead,
                called_at: line.called_at,
                returned_at: line.returned_at,
            }
        })
        .collect();
    Ok(Document {
        observations,
        skipped,
    })
}

pub struct Cursor(RefCell<trace::Cursor>);

impl GuestCursor for Cursor {
    fn parse(text: String) -> Result<api::Cursor, String> {
        Ok(api::Cursor::new(Self(RefCell::new(trace::Cursor::new(
            strict(&text)?,
        )))))
    }

    fn next(&self) -> Option<String> {
        self.0.borrow().next().map(trace::json)
    }

    fn next_of(&self, owner: api::Side) -> Option<String> {
        let side = match owner {
            api::Side::Guest(task) => Side::Guest(task),
            api::Side::Host(object) => Side::Host(object),
        };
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
