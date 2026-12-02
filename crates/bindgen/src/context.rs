//! `local:bindgen/gamma`: proxy-component's Γ, for component-ui (see docs/gamma.md). Each
//! function is a direct call into the `gamma` crate, which applies the rules; this file only
//! converts types and turns errors into their messages.
use std::cell::RefCell;

use crate::exports::local::bindgen::gamma as wit;

pub struct Context(RefCell<gamma::Gamma>);

fn owner(owner: wit::Owner) -> gamma::Owner {
    match owner {
        wit::Owner::Host => gamma::Owner::Host,
        wit::Owner::Guest => gamma::Owner::Guest,
    }
}

fn ty(ty: wit::ResourceType) -> gamma::ResourceType {
    gamma::ResourceType::new(owner(ty.owner), ty.name)
}

fn to_wit(ty: gamma::ResourceType) -> wit::ResourceType {
    let owner = match ty.owner {
        gamma::Owner::Host => wit::Owner::Host,
        gamma::Owner::Guest => wit::Owner::Guest,
    };
    wit::ResourceType { owner, name: ty.name }
}

fn sender(sender: wit::Sender) -> gamma::Sender {
    match sender {
        wit::Sender::Host => gamma::Sender::Host,
        wit::Sender::Guest => gamma::Sender::Guest,
    }
}

fn message(err: gamma::Error) -> String {
    err.to_string()
}

pub fn rule_of(t: wit::ResourceType, borrow: bool, s: wit::Sender) -> Result<wit::Rule, String> {
    let rule = gamma::Rule::of(&ty(t), borrow, sender(s)).map_err(message)?;
    Ok(match rule {
        gamma::Rule::Bind => wit::Rule::Bind,
        gamma::Rule::Lend => wit::Rule::Lend,
        gamma::Rule::Move => wit::Rule::Move,
        gamma::Rule::Borrow => wit::Rule::Borrow,
    })
}

impl wit::GuestContext for Context {
    fn new() -> Self {
        Context(RefCell::new(gamma::Gamma::new()))
    }

    fn relate(
        &self,
        t: wit::ResourceType,
        id: u32,
        borrow: bool,
        s: wit::Sender,
        expected: Option<String>,
    ) -> Result<String, String> {
        self.0
            .borrow_mut()
            .relate(&ty(t), id, borrow, sender(s), expected.as_deref())
            .map_err(message)
    }

    fn elab(&self, handle: String, t: wit::ResourceType, borrow: bool) -> Result<wit::Elaborated, String> {
        let elaborated = self.0.borrow_mut().elab(&handle, &ty(t), borrow).map_err(message)?;
        Ok(match elaborated {
            gamma::Elaborated::New { label, scoped } => wit::Elaborated::New(wit::Pending { label, scoped }),
            gamma::Elaborated::Existing(id) => wit::Elaborated::Existing(id),
        })
    }

    fn bind(&self, label: String, t: wit::ResourceType, id: u32, scoped: bool) -> Result<(), String> {
        self.0.borrow_mut().bind(&label, &ty(t), id, scoped).map_err(message)
    }

    fn take(&self, handle: String) -> Result<(wit::ResourceType, u32), String> {
        let (t, id) = self.0.borrow_mut().take(&handle).map_err(message)?;
        Ok((to_wit(t), id))
    }

    fn end_scope(&self) {
        self.0.borrow_mut().end_scope()
    }

    fn label_of(&self, t: wit::ResourceType, id: u32) -> Option<String> {
        self.0.borrow().label_of(&ty(t), id).map(str::to_string)
    }

    fn choices(&self, t: wit::ResourceType, borrow: bool, used: Vec<String>) -> Vec<String> {
        self.0.borrow_mut().choices(&ty(t), borrow, &used)
    }

    fn bindings(&self) -> Vec<wit::Binding> {
        self.0
            .borrow()
            .bindings()
            .map(|(label, binding)| wit::Binding {
                label: label.to_string(),
                ty: to_wit(binding.ty.clone()),
                id: binding.id,
                scoped: binding.scoped,
            })
            .collect()
    }
}
