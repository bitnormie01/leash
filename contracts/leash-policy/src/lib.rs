//! The Leash policy for an OpenZeppelin smart account.
//!
//! One installation is one leash: a total budget, up to eight payees with a cap
//! each, and the expiry of the context rule it is attached to. A transfer must
//! be to a listed payee, fit that payee's cap and fit the budget.
//!
//! Two properties matter for x402:
//! - the stored record has the same size before and after a payment, so a
//!   payment does not pay rent for a growing history;
//! - `enforce` emits no event, so the unmodified x402 Stellar facilitator, which
//!   refuses any event other than the token transfer, accepts the payment.
#![no_std]

use soroban_sdk::{
    auth::Context, contract, contracterror, contractimpl, contracttype, panic_with_error,
    symbol_short, Address, Env, TryFromVal, Vec,
};
use stellar_accounts::{
    policies::Policy,
    smart_account::{ContextRule, ContextRuleType, Signer},
};

pub const MAX_PAYEES: u32 = 8;
/// Longest leash: 30 days of 5 second ledgers.
pub const MAX_LIFETIME: u32 = 518_400;
const DAY: u32 = 17_280;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Params {
    /// Total the agent may spend over the life of the leash, in token base units.
    pub budget: i128,
    /// Unique recipients, each with a positive cap.
    pub payees: Vec<(Address, i128)>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Payee {
    pub to: Address,
    pub cap: i128,
    pub spent: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Leash {
    pub token: Address,
    pub budget: i128,
    pub spent: i128,
    /// Last ledger on which the account accepts the agent's signature.
    pub expires: u32,
    pub payees: Vec<Payee>,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Fault {
    BadConfig = 1,
    AlreadyInstalled = 2,
    NotInstalled = 3,
    BadTransfer = 4,
    PayeeNotAllowed = 5,
    PayeeCapExceeded = 6,
    BudgetExceeded = 7,
}

#[contract]
pub struct LeashPolicy;

fn load(e: &Env, account: Address, rule_id: u32) -> Leash {
    e.storage()
        .persistent()
        .get(&(account, rule_id))
        .unwrap_or_else(|| panic_with_error!(e, Fault::NotInstalled))
}

/// `spent + amount`, if it does not exceed `limit`.
fn charge(limit: i128, spent: i128, amount: i128) -> Option<i128> {
    spent.checked_add(amount).filter(|total| *total <= limit)
}

#[contractimpl]
impl Policy for LeashPolicy {
    type AccountParams = Params;

    fn install(e: &Env, params: Params, rule: ContextRule, account: Address) {
        account.require_auth();
        let ContextRuleType::CallContract(token) = rule.context_type else {
            panic_with_error!(e, Fault::BadConfig);
        };
        // A leash must expire.
        let now = e.ledger().sequence();
        let expires = match rule.valid_until {
            Some(until) if until > now && until - now <= MAX_LIFETIME => until,
            _ => panic_with_error!(e, Fault::BadConfig),
        };
        let count = params.payees.len();
        if params.budget <= 0 || count == 0 || count > MAX_PAYEES {
            panic_with_error!(e, Fault::BadConfig);
        }
        let mut payees: Vec<Payee> = Vec::new(e);
        for (to, cap) in params.payees.iter() {
            if cap <= 0 || payees.iter().any(|p| p.to == to) {
                panic_with_error!(e, Fault::BadConfig);
            }
            payees.push_back(Payee { to, cap, spent: 0 });
        }
        let key = (account, rule.id);
        if e.storage().persistent().has(&key) {
            panic_with_error!(e, Fault::AlreadyInstalled);
        }
        let leash = Leash {
            token,
            budget: params.budget,
            spent: 0,
            expires,
            payees,
        };
        e.storage().persistent().set(&key, &leash);
        // Paid once, by the owner, so that payments never pay for it.
        let ttl = expires - now + DAY;
        e.storage().persistent().extend_ttl(&key, ttl, ttl);
    }

    fn enforce(
        e: &Env,
        context: Context,
        authenticated_signers: Vec<Signer>,
        rule: ContextRule,
        account: Address,
    ) {
        account.require_auth();
        let mut leash = load(e, account.clone(), rule.id);
        let Context::Contract(call) = context else {
            panic_with_error!(e, Fault::BadTransfer);
        };
        if authenticated_signers.is_empty()
            || call.contract != leash.token
            || call.fn_name != symbol_short!("transfer")
            || call.args.len() != 3
        {
            panic_with_error!(e, Fault::BadTransfer);
        }
        let (Ok(from), Ok(to), Ok(amount)) = (
            Address::try_from_val(e, &call.args.get_unchecked(0)),
            Address::try_from_val(e, &call.args.get_unchecked(1)),
            i128::try_from_val(e, &call.args.get_unchecked(2)),
        ) else {
            panic_with_error!(e, Fault::BadTransfer);
        };
        if from != account || amount <= 0 {
            panic_with_error!(e, Fault::BadTransfer);
        }
        let Some(index) = leash.payees.iter().position(|p| p.to == to) else {
            panic_with_error!(e, Fault::PayeeNotAllowed);
        };
        let index = index as u32;
        let mut payee = leash.payees.get_unchecked(index);
        payee.spent = charge(payee.cap, payee.spent, amount)
            .unwrap_or_else(|| panic_with_error!(e, Fault::PayeeCapExceeded));
        leash.spent = charge(leash.budget, leash.spent, amount)
            .unwrap_or_else(|| panic_with_error!(e, Fault::BudgetExceeded));
        leash.payees.set(index, payee);
        e.storage().persistent().set(&(account, rule.id), &leash);
    }

    fn uninstall(e: &Env, rule: ContextRule, account: Address) {
        account.require_auth();
        load(e, account.clone(), rule.id);
        e.storage().persistent().remove(&(account, rule.id));
    }
}

#[contractimpl]
impl LeashPolicy {
    /// The limits and what has been spent against them.
    pub fn status(e: &Env, account: Address, rule_id: u32) -> Leash {
        load(e, account, rule_id)
    }
}
