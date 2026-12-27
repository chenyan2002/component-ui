//! Translate upstream's temporary @instance:handle names at observation
//! time. The guest always sees jco's original handles and payloads.
use crate::local::bindgen::pairs::pair_id;
use std::collections::HashMap;
use trace::{Event, Line};

#[derive(Default)]
pub struct Pairs(HashMap<u64, String>);

impl Pairs {
    pub fn bind(&mut self, id: u64, label: String) -> Result<(), String> {
        if self.0.insert(id, format!("#{label}")).is_some() {
            return Err(format!("duplicate pair ID {id}"));
        }
        Ok(())
    }

    pub fn label(&self, instance: u32, handle: u32) -> Option<&str> {
        self.0.get(&pair_id(instance, handle)?).map(String::as_str)
    }

    pub fn resolve(&self, line: &mut Line) -> Result<(), String> {
        let name = match &mut line.event {
            Event::Read(copy) | Event::Write(copy) => &mut copy.end,
            Event::CancelRead(cancel) | Event::CancelWrite(cancel) => &mut cancel.end,
            Event::WaitableSetWait(ready)
            | Event::WaitableSetPoll(Some(ready))
            | Event::Callback(Some(ready)) => &mut ready.source,
            _ => return Ok(()),
        };
        // Subtasks already carry a logical label.
        let Some(raw) = name.strip_prefix('@') else {
            return Ok(());
        };
        let label = raw
            .split_once(':')
            .and_then(|(i, h)| self.label(i.parse().ok()?, h.parse().ok()?))
            .ok_or_else(|| format!("no live pair for {name}"))?;
        *name = label.to_owned();
        // The current upstream DAG cursor uses 'with' for end dependencies.
        line.with = vec![label.to_owned()];
        Ok(())
    }
}
