//! Shared component preparation, trace inspection and execution sessions.
#![allow(
    clippy::too_many_arguments,
    reason = "wit-bindgen flattens WIT signatures into core Wasm arguments"
)]

mod document;
mod pairs;
mod session;

wit_bindgen::generate!({ world: "runtime" });

use exports::local::p3::api::{self, Guest, HookSite, Prepared, SiteKind};

struct Runtime;

impl Guest for Runtime {
    type Cursor = document::Cursor;
    type Session = session::Session;

    fn prepare(component: Vec<u8>) -> Result<Prepared, String> {
        use abi_instrument::Kind;
        let guest = abi_instrument::instrument(&component).map_err(|e| format!("{e:#}"))?;
        let sites = guest
            .sites
            .into_iter()
            .map(|site| HookSite {
                kind: match site.kind {
                    Kind::Canonical => SiteKind::Canonical,
                    Kind::Entry => SiteKind::Entry,
                    Kind::Callback => SiteKind::Callback,
                    Kind::PostReturn => SiteKind::PostReturn,
                },
                offset: site.offset,
                op: site.op.to_owned(),
                functions: site.functions,
                instance: site.instance,
                definition: site.definition,
            })
            .collect();
        Ok(Prepared {
            component: guest.component,
            sites,
        })
    }

    fn inspect(text: String) -> Result<api::Document, String> {
        document::inspect(&text)
    }
}

export!(Runtime);
