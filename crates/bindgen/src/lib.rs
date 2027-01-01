mod ast;
mod document;
mod names;
mod pairs;
mod session;
mod source;
mod wave;

wit_bindgen::generate!({
    world: "local:bindgen/bindgen",
    with: {
        "proxy:util/gamma-types": gamma::types,
        "proxy:recorder/types@0.1.0": trace::types,
    },
});

use abi::{HookSite, Prepared, SiteKind};
use exports::local::bindgen::{
    abi, gamma as rules, trace as reader,
    wave::{TypeNode, ValueNode},
};

struct Component;
impl Guest for Component {
    fn demangle(symbol: String) -> Option<String> {
        if let Ok(name) = rustc_demangle::try_demangle(&symbol) {
            // Without the hash, e.g. `::h7aff65a257b1f7ed`.
            return Some(format!("{name:#}"));
        }
        let name = cpp_demangle::Symbol::new(symbol.as_bytes()).ok()?;
        name.demangle().ok()
    }

    fn generate_ast(component: Vec<u8>) -> Result<String, String> {
        ast::generate_ast(&component).map_err(|e| e.to_string())
    }
}

impl exports::local::bindgen::wave::Guest for Component {
    fn format(ty: Vec<TypeNode>, value: Vec<ValueNode>) -> Result<String, String> {
        wave::format(&ty, &value)
    }
    fn parse(ty: Vec<TypeNode>, text: String) -> Result<Vec<ValueNode>, String> {
        wave::parse(&ty, &text)
    }
}

impl rules::Guest for Component {
    fn rule_of(
        ty: gamma::ResourceType,
        borrow: bool,
        sender: gamma::Sender,
    ) -> Result<rules::Rule, String> {
        let rule = gamma::Rule::of(&ty, borrow, sender).map_err(|e| e.to_string())?;
        Ok(match rule {
            gamma::Rule::Bind => rules::Rule::Bind,
            gamma::Rule::Lend => rules::Rule::Lend,
            gamma::Rule::Move => rules::Rule::Move,
            gamma::Rule::Borrow => rules::Rule::Borrow,
        })
    }
}

impl reader::Guest for Component {
    type Cursor = document::Cursor;

    fn inspect(text: String) -> Result<reader::Document, String> {
        document::inspect(&text)
    }
}

impl abi::Guest for Component {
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
}

export!(Component);
