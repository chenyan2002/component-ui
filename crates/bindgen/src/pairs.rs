//! Translate upstream's temporary @instance:handle names at observation
//! time. The guest always sees jco's original handles and payloads.
use crate::local::bindgen::pairs::pair_id;
use std::collections::HashMap;
use trace::{Event, Line};

#[derive(Default)]
pub struct Pairs {
    labels: HashMap<u64, String>,
    // A proxy handle can be reused as soon as its pending copy finishes.
    pending: HashMap<(u32, u32), String>,
}

fn slot(name: &str) -> Option<(u32, u32)> {
    let (instance, handle) = name.strip_prefix('@')?.split_once(':')?;
    Some((instance.parse().ok()?, handle.parse().ok()?))
}

impl Pairs {
    pub fn bind(&mut self, id: u64, label: String) -> Result<(), String> {
        if self.labels.insert(id, format!("#{label}")).is_some() {
            return Err(format!("duplicate pair ID {id}"));
        }
        Ok(())
    }

    pub fn label(&self, instance: u32, handle: u32) -> Option<&str> {
        self.labels
            .get(&pair_id(instance, handle)?)
            .map(String::as_str)
    }

    pub fn resolve(&self, line: &mut Line) -> Result<(), String> {
        let name = match &mut line.event {
            Event::GuestReadableDrop(end)
            | Event::GuestWritableDrop(end)
            | Event::WaitableJoin(end) => end,
            Event::ReadStart(copy) | Event::WriteStart(copy) => &mut copy.end,
            Event::Read(copy) | Event::Write(copy) => &mut copy.end,
            Event::CancelRead(cancel) | Event::CancelWrite(cancel) => &mut cancel.end,
            Event::WaitableSetWaitRet(ready)
            | Event::WaitableSetPoll(Some(ready))
            | Event::Callback(Some(ready)) => &mut ready.source,
            _ => return Ok(()),
        };
        // Subtasks already carry a logical label.
        if !name.starts_with('@') {
            return Ok(());
        }
        let label = slot(name)
            .and_then(|(i, h)| self.label(i, h))
            .ok_or_else(|| format!("no live pair for {name}"))?;
        *name = label.to_owned();
        // An exact guest end supersedes raw-handle candidates. Keep any
        // independent resource effects on the same observation.
        line.effects
            .retain(|e| !matches!(e, trace::Effect::Readable(_) | trace::Effect::Writable(_)));
        Ok(())
    }

    pub fn pending_label(&self, source: &str) -> Option<&str> {
        self.pending.get(&slot(source)?).map(String::as_str)
    }

    // Only the raw name may differ. Never infer identity from the proxy's
    // candidate list, which can omit the pair or include unrelated candidates.
    pub fn matches_proxy_event(&mut self, recorded: &Event, live: &Event) -> bool {
        use Event::*;
        use trace::CopyReturn::Blocked;
        let (source, label, finished) = match (recorded, live) {
            (GuestReadableDrop(a), GuestReadableDrop(b))
            | (GuestWritableDrop(a), GuestWritableDrop(b))
            | (WaitableJoin(a), WaitableJoin(b)) => {
                // An idle end can be joined or dropped without ever starting a copy.
                return slot(a).is_some()
                    && self.labels.values().any(|label| label == b)
                    && self.pending_label(a).is_none_or(|pending| pending == b);
            }
            (ReadStart(a), ReadStart(b)) | (WriteStart(a), WriteStart(b)) => {
                return a.len == b.len
                    && slot(&a.end).is_some()
                    && self.pending_label(&a.end).is_none();
            }
            (Read(a), Read(b)) | (Write(a), Write(b)) => {
                let Some(key) = slot(&a.end) else {
                    return false;
                };
                if a.len != b.len || a.result != b.result || self.pending.contains_key(&key) {
                    return false;
                }
                if matches!(a.result, Blocked) {
                    self.pending.insert(key, b.end.clone());
                }
                return true;
            }
            (CancelRead(a), CancelRead(b)) | (CancelWrite(a), CancelWrite(b))
                if a.result == b.result =>
            {
                (&a.end, &b.end, !matches!(a.result, Blocked))
            }
            (WaitableSetWaitRet(a), WaitableSetWaitRet(b))
            | (WaitableSetPoll(Some(a)), WaitableSetPoll(Some(b)))
            | (Callback(Some(a)), Callback(Some(b)))
                if a.event == b.event =>
            {
                (&a.source, &b.source, true)
            }
            _ => return false,
        };
        let Some(key) = slot(source) else {
            return false;
        };
        if self.pending.get(&key) != Some(label) {
            return false;
        }
        if finished {
            self.pending.remove(&key);
        }
        true
    }
}
