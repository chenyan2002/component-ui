//! Record actual ABI observations. Replay drives the same hooks and checks
//! the resulting typed events against the source cursor before accepting them.
use crate::abi::{self, GuestSession, HookSite, SetChange, Times};
use crate::rules::Binding;
use crate::{document, pairs::Pairs};
use abi_proxy::{Error, LocalGamma, Op, Record, Runtime, Site, Writer};
use gamma::{Elaborated, EndKind, EndPair, Gamma, Kind, Location, Place, ResourceType, Sender};
use std::cell::RefCell;
use std::collections::{HashMap, HashSet, VecDeque};
use std::mem::{Discriminant, discriminant};
use std::time::Instant;
use trace::{CopyResult, Cursor, Event, HostDone, HostRead, HostWrite, Line, Side, WaitableEvent};

fn gamma_err(e: gamma::Error) -> Error {
    Error(e.to_string())
}

// Stream and future labels cross the WIT boundary in the same form as WAVE values.
fn end_name(label: &str) -> Result<&str, Error> {
    label
        .strip_prefix('#')
        .filter(|name| !name.is_empty())
        .ok_or_else(|| Error(format!("expected a stream or future label, got {label:?}")))
}

fn pair_binding(gamma: &Gamma, name: &str) -> Result<(Kind, EndPair), Error> {
    let binding = gamma
        .binding(name)
        .ok_or_else(|| Error(format!("unknown pair #{name}")))?;
    let Some(Location::Pair(ends)) = binding.location else {
        return Err(Error(format!("#{name} is not a stream or future")));
    };
    Ok((binding.kind.clone(), ends))
}

// Same accounting as abi-proxy's component/record.rs, per execution.
// A synchronous hook may run inside a longer WIT conversion. No work
// interval spans a guest call, a host call or an await.
struct Clock {
    // A timed continuation starts at the end of the input. Keep the
    // clock stationary while replaying, even inside a nested hook.
    offset: Option<u64>,
    origin: Option<Instant>,
    since: Option<u64>,
    spent: u64,
    depth: usize,
}

impl Clock {
    fn new(input: Option<&[Line]>) -> Self {
        Self {
            offset: input.map_or(Some(0), |lines| lines.last()?.at),
            origin: input.is_none().then(Instant::now),
            since: None,
            spent: 0,
            depth: 0,
        }
    }

    fn now(&self) -> Option<u64> {
        let elapsed = self
            .origin
            .map_or(0, |start| start.elapsed().as_nanos() as u64);
        Some(self.offset?.saturating_add(elapsed))
    }

    fn begin(&mut self) -> u64 {
        let Some(now) = self.now() else { return 0 };
        self.depth += 1;
        self.since.get_or_insert(now);
        now
    }

    fn end(&mut self) -> u64 {
        let Some(now) = self.now() else { return 0 };
        self.depth -= 1;
        if self.depth == 0 {
            self.spent += now - self.since.take().unwrap();
        }
        now
    }

    fn stamp(&mut self, line: &mut Line) {
        let Some(now) = self.now() else {
            line.at = None;
            line.overhead = None;
            line.called_at = None;
            line.returned_at = None;
            return;
        };
        line.at = Some(now);
        // Serialization itself counts towards the next observation.
        line.overhead =
            Some(std::mem::take(&mut self.spent) + (now - self.since.replace(now).unwrap()));
    }
}

// Keep the per-object part of the DAG after releasing the global cursor.
// A guest observation can join several chains through its 'with' field.
fn objects(line: &Line) -> impl Iterator<Item = &String> {
    let owner = match &line.side {
        Side::Host(name) => Some(name),
        Side::Guest(_) => None,
    };
    owner.into_iter().chain(&line.with)
}

struct Observations {
    clock: Clock,
    pairs: Option<Pairs>,
    expected: Option<Cursor>,
    relaxed: bool,
    guest_progress: u32,
    set_change: Option<SetChange>,
    schedule: VecDeque<(usize, Option<Side>)>,
    objects: HashMap<String, VecDeque<(u32, Discriminant<Event>)>>,
    prefix: bool,
    answers: HashMap<String, VecDeque<Option<String>>>,
    jsonl: String,
    live_start: usize,
    mismatch: Option<String>,
    divergent_event: Option<String>,
}

impl Observations {
    // The recorded order can no longer drive this run. Keep Γ and all
    // outstanding operations, and record new observations without a clock.
    fn release_schedule(&mut self) {
        self.clock.offset = None;
        self.resume();
        self.prefix = false;
    }

    fn resume(&mut self) {
        if self.expected.take().is_some() {
            self.live_start = self.jsonl.len();
            self.clock.origin = self.clock.offset.map(|_| Instant::now());
        }
    }
}

impl Writer for Observations {
    fn write(&mut self, mut line: Line) {
        if self.mismatch.is_some() {
            return;
        }
        if let Some(pairs) = &self.pairs
            && let Err(error) = pairs.resolve(&mut line)
        {
            self.mismatch.get_or_insert(error);
            return;
        }
        let mut accepted = None;
        if let Some(cursor) = &mut self.expected {
            // The cursor orders each chain. Checking the scheduled side
            // also fixes the order between independent chains.
            if !self.relaxed
                && let Some((n, Some(side))) = self.schedule.front()
                && *side != line.side
            {
                let expected = cursor.next_of(side).expect("unconsumed scheduled side");
                self.divergent_event = Some(trace::json(&line));
                self.mismatch = Some(format!(
                    "L{n}: schedule mismatch, expected {expected}, observed {line}"
                ));
                return;
            }
            let mut check = None;
            if let Some(input) = cursor.next_of(&line.side) {
                // The cursor and relaxed object queues follow the input DAG.
                // The snapshot keeps the live pair and its precise membership.
                if let Some(pairs) = &mut self.pairs
                    && input.set == line.set
                    && pairs.matches_proxy_event(&input.event, &line.event)
                {
                    check = Some(input.clone());
                }
                line.at = input.at;
                line.overhead = input.overhead;
                line.called_at = input.called_at;
                line.returned_at = input.returned_at;
                // A changed WIT value need not disrupt scheduling or timing.
                // Consume the matching operation and write its actual value.
                if self.relaxed {
                    match (&line.event, &input.event) {
                        (Event::Call(a), Event::Call(b))
                            if a.method == b.method && a.subtask == b.subtask =>
                        {
                            check = Some(input.clone());
                        }
                        (Event::GuestDrop(_), Event::GuestDrop(_))
                        | (Event::ExportRet(_), Event::ExportRet(_)) => check = Some(input.clone()),
                        _ => {}
                    }
                }
            }
            if let Err(error) = cursor.push(check.as_ref().unwrap_or(&line)) {
                if !self.relaxed {
                    self.divergent_event = Some(trace::json(&line));
                    self.mismatch = Some(match self.schedule.front() {
                        Some((n, _)) => format!("L{n}: {error}"),
                        None => error,
                    });
                    return;
                }
                self.release_schedule();
                self.clock.stamp(&mut line);
            } else {
                accepted = check;
                // Independent chains can advance ahead of the scheduler.
                // Leave a hole so remaining() still locates the first due action.
                let (_, side) = self
                    .schedule
                    .iter_mut()
                    .find(|(_, side)| side.as_ref() == Some(&line.side))
                    .expect("cursor consumed an unscheduled side");
                *side = None;
                while matches!(self.schedule.front(), Some((_, None))) {
                    self.schedule.pop_front();
                }
            }
        } else {
            self.clock.stamp(&mut line);
        }
        if self.relaxed {
            for label in objects(accepted.as_ref().unwrap_or(&line)) {
                if let Some(chain) = self.objects.get_mut(label)
                    && let Some((_, expected)) = chain.pop_front()
                    && expected != discriminant(&line.event)
                {
                    // Never search past a missing operation for a later match.
                    chain.clear();
                }
            }
        }
        if matches!(line.side, Side::Guest(_)) {
            self.guest_progress += 1;
        }
        self.jsonl.push_str(&trace::json(&line));
        self.jsonl.push('\n');
        // Pass the accepted labels to the same after hook that observed the
        // guest handles. A joined subtask can outlive its binding in Γ.
        if let Some(set) = line.set {
            self.set_change = match line.event {
                Event::WaitableSetNew => Some(SetChange::Created(set)),
                Event::WaitableJoin(name) => Some(SetChange::Joined((set, name))),
                Event::WaitableSetDrop => Some(SetChange::Dropped(set)),
                _ => None,
            };
        }
        // A synchronous guest can run past the last input before JS gets
        // control again. Release the cursor in the accepting hook itself.
        if self.prefix && self.schedule.is_empty() {
            self.resume();
            self.prefix = false;
        }
    }
}

type Recorder = Runtime<LocalGamma, Record<Observations>>;
struct State {
    rt: Recorder,
    failure: Option<String>,
    finished: bool,
}

pub struct Session(RefCell<State>);

impl Session {
    fn create(
        sites: Vec<HookSite>,
        use_pairs: bool,
        text: Option<&str>,
        prefix: bool,
    ) -> Result<abi::Session, String> {
        let sites = sites
            .into_iter()
            .enumerate()
            .map(|(i, site)| {
                let op = Op::of(&site.op);
                if let Op::Other(name) = &op {
                    return Err(format!(
                        "unsupported hook {name} at site {i} (offset {})",
                        site.offset
                    ));
                }
                Ok(Site {
                    op,
                    instance: site.instance,
                    functions: site.functions,
                })
            })
            .collect::<Result<Vec<_>, String>>()?;

        // A reply can be immediately returned or delivered later. Only peek
        // at values here. The caller decides when to supply each one.
        let mut answers: HashMap<_, VecDeque<_>> = HashMap::new();
        let mut schedule = VecDeque::new();
        let lines = text
            .map(|text| {
                document::strict_with_sources(text, |n, line| {
                    schedule.push_back((n, Some(line.side.clone())));
                })
            })
            .transpose()?;
        let clock = Clock::new(lines.as_deref());
        let mut chains = HashMap::new();
        let expected = lines.map(|lines| {
            for (i, line) in lines.iter().enumerate() {
                for label in objects(line) {
                    chains
                        .entry(label.clone())
                        .or_insert_with(VecDeque::new)
                        .push_back((i as u32 + 1, discriminant(&line.event)));
                }
                match &line.event {
                    Event::Ret(ret) => answers
                        .entry(ret.subtask.clone())
                        .or_default()
                        .push_back(ret.ret.clone()),
                    event => {
                        if let Some(ready) = event.ready()
                            && let WaitableEvent::Subtask(result) = &ready.event
                        {
                            answers
                                .entry(ready.source.clone())
                                .or_default()
                                .push_back(result.ret.clone());
                        }
                    }
                }
            }
            Cursor::new(lines)
        });
        let writer = Observations {
            clock,
            guest_progress: 0,
            set_change: None,
            schedule,
            objects: chains,
            prefix,
            pairs: use_pairs.then(Pairs::default),
            expected,
            relaxed: false,
            answers,
            jsonl: String::new(),
            live_start: 0,
            mismatch: None,
            divergent_event: None,
        };
        let rt = Runtime::new(sites, LocalGamma(Gamma::new()), Record::new(writer));
        Ok(abi::Session::new(Self(RefCell::new(State {
            rt,
            failure: None,
            finished: false,
        }))))
    }

    // Invalid form choices and failed resource checks are recoverable. Use the
    // recorder's own Γ, without latching a trace mismatch through hook().
    fn gamma(&self) -> std::cell::RefMut<'_, Gamma> {
        std::cell::RefMut::map(self.0.borrow_mut(), |state| &mut state.rt.ctx_mut().0)
    }

    // Hooks can mutate the upstream runtime before reporting an error. Keep
    // the first failure and the accepted prefix until the resource is dropped.
    fn hook<T>(&self, op: impl FnOnce(&mut Recorder) -> Result<T, Error>) -> Result<T, String> {
        let mut state = self.0.borrow_mut();
        if state.finished {
            return Err("session finished".into());
        }
        if let Some(e) = &state.failure {
            return Err(e.clone());
        }
        state.rt.mode_mut().trace_mut().clock.begin();
        let result = op(&mut state.rt).map_err(|e| e.0);
        let writer = state.rt.mode_mut().trace_mut();
        writer.clock.end();
        let result = match writer.mismatch.take() {
            Some(e) => Err(e),
            None => result,
        };
        if let Err(e) = &result {
            state.failure = Some(e.clone());
        }
        result
    }
}

impl GuestSession for Session {
    fn record_run(sites: Vec<HookSite>, use_pairs: bool) -> Result<abi::Session, String> {
        Self::create(sites, use_pairs, None, false)
    }

    fn replay(sites: Vec<HookSite>, use_pairs: bool, text: String) -> Result<abi::Session, String> {
        Self::create(sites, use_pairs, Some(&text), false)
    }

    fn replay_prefix(
        sites: Vec<HookSite>,
        use_pairs: bool,
        text: String,
    ) -> Result<abi::Session, String> {
        Self::create(sites, use_pairs, Some(&text), true)
    }

    fn relax_replay(&self) {
        self.0.borrow_mut().rt.mode_mut().trace_mut().relaxed = true;
    }

    fn release_schedule(&self) {
        self.0
            .borrow_mut()
            .rt
            .mode_mut()
            .trace_mut()
            .release_schedule();
    }

    fn replaying(&self) -> bool {
        self.0
            .borrow_mut()
            .rt
            .mode_mut()
            .trace_mut()
            .expected
            .is_some()
    }

    fn resume(&self) -> Result<(), String> {
        self.hook(|rt| {
            if let Some(cursor) = &rt.mode_mut().trace_mut().expected {
                cursor.finish().map_err(Error)?;
            }
            rt.finish()?;
            rt.mode_mut().trace_mut().resume();
            Ok(())
        })
    }

    fn relate(
        &self,
        ty: ResourceType,
        id: u32,
        borrow: bool,
        sender: Sender,
        expected: Option<String>,
        scope: Option<String>,
    ) -> Result<String, String> {
        self.gamma()
            .relate(
                &ty,
                id,
                borrow,
                sender,
                expected.as_deref(),
                scope.as_deref(),
            )
            .map_err(|e| e.to_string())
    }

    fn elab(
        &self,
        handle: String,
        ty: ResourceType,
        borrow: bool,
        scope: Option<String>,
    ) -> Result<Elaborated, String> {
        self.gamma()
            .elab(&handle, &ty, borrow, scope.as_deref())
            .map_err(|e| e.to_string())
    }

    fn attach(&self, label: String, ty: ResourceType, id: u32) -> Result<(), String> {
        self.gamma()
            .attach(&label, &Kind::Resource(ty), Location::ProxyHandle(id))
            .map_err(|e| e.to_string())
    }

    fn take(&self, handle: String) -> Result<(ResourceType, u32), String> {
        self.gamma().take(&handle).map_err(|e| e.to_string())
    }

    fn label_of(&self, ty: ResourceType, id: u32) -> Option<String> {
        self.gamma()
            .label_of(&Kind::Resource(ty), Location::ProxyHandle(id))
            .map(str::to_owned)
    }

    fn choices(&self, ty: ResourceType, borrow: bool, used: Vec<String>) -> Vec<String> {
        self.gamma().choices(&ty, borrow, &used)
    }

    fn bindings(&self) -> Vec<Binding> {
        self.gamma()
            .bindings()
            .filter_map(|(label, b)| {
                let (Kind::Resource(ty), Some(Location::ProxyHandle(id))) = (&b.kind, &b.location)
                else {
                    return None;
                };
                Some(Binding {
                    label: label.to_owned(),
                    ty: ty.clone(),
                    id: *id,
                    scope: b.scope.clone(),
                })
            })
            .collect()
    }

    // Elab reserves the label. Form validation must leave it free until the
    // user submits the value and the export task exists.
    fn check_free(&self, label: String) -> Result<(), String> {
        if self.gamma().binding(&label).is_some() {
            return Err(gamma::Error::AlreadyBound { label }.to_string());
        }
        Ok(())
    }

    fn end_scope(&self, task: String) {
        self.gamma().end_lends(&task);
    }

    fn begin_work(&self) -> u64 {
        self.0.borrow_mut().rt.mode_mut().trace_mut().clock.begin()
    }

    fn end_work(&self) -> u64 {
        self.0.borrow_mut().rt.mode_mut().trace_mut().clock.end()
    }

    fn guest_drop(&self, handle: String) -> Result<(), String> {
        self.hook(|rt| rt.guest_drop(handle))
    }

    fn open_export(&self) -> Result<String, String> {
        self.hook(|rt| rt.open_export())
    }

    fn start_export(&self, task: String, method: String, args: Vec<String>) -> Result<(), String> {
        self.hook(|rt| rt.export(&task, method, args))
    }

    fn export_ret(
        &self,
        task: String,
        value: Option<String>,
        handed: Vec<String>,
    ) -> Result<(), String> {
        self.hook(|rt| {
            let mut seen = HashSet::new();
            for label in &handed {
                if !seen.insert(label) {
                    return Err(Error(format!("repeated object {label}")));
                }
                rt.handed(end_name(label)?);
            }
            rt.export_ret(&task, value)
        })
    }

    fn before(&self, site: u32, thread: u32, a: u32, b: u32, c: u32) -> Result<(), String> {
        self.hook(|rt| rt.before(site, thread, a, b, c))
    }

    fn after(
        &self,
        site: u32,
        thread: u32,
        a: u32,
        b: u32,
        c: u32,
        value: u64,
    ) -> Result<Option<SetChange>, String> {
        self.hook(|rt| {
            rt.after(site, thread, a, b, c, value)?;
            Ok(rt.mode_mut().trace_mut().set_change.take())
        })
    }

    fn event(
        &self,
        site: u32,
        thread: u32,
        set: u32,
        code: u32,
        payload: Vec<(u32, u32)>,
    ) -> Result<(), String> {
        self.hook(|rt| {
            let words = match (code, payload.as_slice()) {
                (0, _) => (0, 0),
                (_, [pair]) => *pair,
                _ => return Err(Error("expected one event payload".into())),
            };
            rt.event(site, thread, set, code, words)
        })
    }

    fn call(&self, method: String, args: Vec<String>) -> Result<(String, Option<String>), String> {
        self.hook(|rt| {
            let id = rt.call(method, args)?;
            let writer = rt.mode_mut().trace_mut();
            let answer = writer
                .answers
                .get_mut(&format!("#{id}"))
                .and_then(VecDeque::pop_front)
                .flatten();
            Ok((id, answer))
        })
    }

    fn ret(
        &self,
        subtask: String,
        value: Option<String>,
        timing: Option<Times>,
    ) -> Result<(), String> {
        self.hook(|rt| {
            rt.ret(
                &subtask,
                value,
                timing.map(|t| abi_proxy::Times {
                    called_at: t.called_at,
                    returned_at: t.returned_at,
                }),
            )
        })
    }

    // Name host streams and futures before their JS values are lowered. Replay binds
    // each name explicitly, even if another import settles first.
    fn host_label(&self, stream: bool, recorded: Option<String>) -> Result<String, String> {
        self.hook(|rt| {
            let kind = if stream { Kind::Stream } else { Kind::Future };
            let label = rt
                .ctx_mut()
                .0
                .open(kind, recorded.as_deref().map(end_name).transpose()?, None)
                .map_err(gamma_err)?;
            Ok(format!("#{label}"))
        })
    }

    fn next_on_object(&self, label: String) -> Option<u32> {
        let mut state = self.0.borrow_mut();
        let writer = state.rt.mode_mut().trace_mut();
        writer.objects.get(&label)?.front().map(|(n, _)| *n)
    }

    fn host_read(&self, label: String, capacity: u32) -> Result<(), String> {
        self.hook(|rt| {
            rt.host_copy(label, Event::HostRead(HostRead { capacity }));
            Ok(())
        })
    }

    fn host_write(&self, label: String, items: String) -> Result<(), String> {
        self.hook(|rt| {
            rt.host_copy(label, Event::HostWrite(HostWrite { items }));
            Ok(())
        })
    }

    fn host_done(
        &self,
        label: String,
        count: u32,
        items: Option<String>,
        status: CopyResult,
    ) -> Result<(), String> {
        self.hook(|rt| {
            rt.host_copy(
                label,
                Event::HostDone(HostDone {
                    count,
                    items,
                    result: status,
                }),
            );
            Ok(())
        })
    }

    fn start_resource_drop(&self, handle: String) -> Result<(), String> {
        self.hook(|rt| rt.host_drop(handle))
    }

    fn end_resource_drop(&self) -> Result<(), String> {
        self.hook(|rt| rt.host_dropped())
    }

    fn host_end_drop(&self, label: String, end: EndKind) -> Result<(), String> {
        self.hook(|rt| {
            let event = match end {
                EndKind::Readable => Event::HostReadableDrop,
                EndKind::Writable => Event::HostWritableDrop,
            };
            rt.host_copy(label, event);
            Ok(())
        })
    }

    fn open_pair(&self, id: u64, stream: bool, label: Option<String>) -> Result<String, String> {
        self.hook(|rt| {
            let kind = if stream { Kind::Stream } else { Kind::Future };
            let gamma = &mut rt.ctx_mut().0;
            let label = if let Some(label) = label {
                end_name(&label)?.to_owned()
            } else {
                // A guest-created pair starts entirely inside the guest.
                let name = gamma.open(kind.clone(), None, None).map_err(gamma_err)?;
                gamma
                    .attach_end(&name, &kind, EndKind::Writable)
                    .map_err(gamma_err)?;
                name
            };
            gamma
                .attach_end(&label, &kind, EndKind::Readable)
                .map_err(gamma_err)?;
            rt.mode_mut()
                .trace_mut()
                .pairs
                .as_mut()
                .ok_or_else(|| Error("pair tracking disabled".into()))?
                .bind(id, label.clone())
                .map_err(Error)?;
            Ok(format!("#{label}"))
        })
    }

    fn pair_bindings(&self) -> Vec<(String, EndPair)> {
        self.gamma()
            .bindings()
            .filter_map(|(label, binding)| match binding.location {
                Some(Location::Pair(ends)) => Some((format!("#{label}"), ends)),
                _ => None,
            })
            .collect()
    }

    fn move_reader(&self, label: String, to: Place) -> Result<(), String> {
        self.hook(|rt| {
            let name = end_name(&label)?;
            let gamma = &mut rt.ctx_mut().0;
            let (kind, ends) = pair_binding(gamma, name)?;
            if ends.readable == Some(to) {
                return Ok(());
            }
            match to {
                Place::Guest => gamma.attach_end(name, &kind, EndKind::Readable),
                Place::Out => gamma.detach_end(name, &kind, EndKind::Readable),
            }
            .map_err(gamma_err)
        })
    }

    fn drop_end(&self, label: String, end: EndKind) -> Result<Place, String> {
        self.hook(|rt| {
            let name = end_name(&label)?;
            let gamma = &mut rt.ctx_mut().0;
            let (_, ends) = pair_binding(gamma, name)?;
            let place = ends
                .get(end)
                .ok_or_else(|| Error(format!("end of {label} already dropped")))?;
            gamma.drop_end(name, end).map_err(gamma_err)?;
            Ok(place)
        })
    }

    fn pair_label(&self, instance: u32, handle: u32) -> Result<String, String> {
        let mut state = self.0.borrow_mut();
        state
            .rt
            .mode_mut()
            .trace_mut()
            .pairs
            .as_ref()
            .and_then(|pairs| pairs.label(instance, handle))
            .map(str::to_owned)
            .ok_or_else(|| format!("no live pair for @{instance}:{handle}"))
    }

    fn next_delivery(&self) -> Result<Option<abi::Delivery>, String> {
        self.hook(|rt| {
            let writer = rt.mode_mut().trace_mut();
            Ok(writer
                .expected
                .as_ref()
                .and_then(Cursor::next)
                .and_then(|line| {
                    let ready = line.event.ready()?;
                    let source = writer
                        .pairs
                        .as_ref()
                        .and_then(|pairs| pairs.pending_label(&ready.source))
                        .unwrap_or(&ready.source);
                    Some(abi::Delivery {
                        set: line.set.clone()?,
                        source: source.to_owned(),
                    })
                }))
        })
    }

    fn omit_timing(&self) {
        let mut state = self.0.borrow_mut();
        let writer = state.rt.mode_mut().trace_mut();
        // A mock may be requested before the replay prefix finishes.
        // Only timestamps produced by this live run can be discarded.
        if writer.clock.offset.take().is_none() {
            return;
        }
        writer.clock.origin = None;
        if writer.expected.is_none() && writer.live_start < writer.jsonl.len() {
            let mut lines = document::strict(&writer.jsonl[writer.live_start..])
                .expect("recorder produced invalid JSONL");
            for line in &mut lines {
                writer.clock.stamp(line);
            }
            writer.jsonl.truncate(writer.live_start);
            writer.jsonl.push_str(&trace::print(&lines));
        }
    }

    fn snapshot(&self) -> String {
        self.0.borrow_mut().rt.mode_mut().trace_mut().jsonl.clone()
    }

    fn divergent_event(&self) -> Option<String> {
        self.0
            .borrow_mut()
            .rt
            .mode_mut()
            .trace_mut()
            .divergent_event
            .clone()
    }

    fn remaining(&self) -> u32 {
        let mut state = self.0.borrow_mut();
        if state.failure.is_some() {
            return 0;
        }
        state.rt.mode_mut().trace_mut().schedule.len() as u32
    }

    fn guest_progress(&self) -> Result<u32, String> {
        let mut state = self.0.borrow_mut();
        if let Some(error) = &state.failure {
            return Err(error.clone());
        }
        Ok(state.rt.mode_mut().trace_mut().guest_progress)
    }

    fn finish(&self) -> Result<String, String> {
        self.resume()?;
        let text = self.snapshot();
        self.0.borrow_mut().finished = true;
        Ok(text)
    }
}
