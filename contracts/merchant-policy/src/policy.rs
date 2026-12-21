//! A rule can approve at most 8 merchants, each with its own rolling monetary cap.
//! Each merchant also has room for 32 unexpired debits. A 33rd is refused even
//! if it fits the monetary cap. A debit expires after 17,280 ledgers.
use crate::{fits, live_at};
use soroban_sdk::{
    auth::Context, contract, contracterror, contractimpl, contracttype, panic_with_error,
    symbol_short, Address, Env, Map, TryFromVal, Vec,
};
use stellar_accounts::{
    policies::Policy,
    smart_account::{ContextRule, ContextRuleType, Signer},
};

const WINDOW: u32 = 17_280;
const EXTEND_TO: u32 = 2 * WINDOW;
const MAX_MERCHANTS: u32 = 8;
const MAX_ENTRIES: u32 = 32;

#[contract]
pub struct MerchantLimits;

#[contracttype]
#[derive(Clone)]
pub struct MerchantParams {
    /// Unique recipient and positive cap in token base units.
    pub merchants: Vec<(Address, i128)>,
}

#[contracttype]
#[derive(Clone)]
struct RuleState {
    token: Address,
    caps: Map<Address, i128>,
    entries: Map<Address, Vec<(u32, i128)>>,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Fault {
    BadConfig = 1,
    AlreadyInstalled = 2,
    NotInstalled = 3,
    BadTransfer = 4,
    NotAllowed = 5,
    MerchantCap = 6,
    HistoryFull = 7,
    Arithmetic = 8,
}

type RuleKey = (Address, u32);

fn load(e: &Env, key: &RuleKey) -> RuleState {
    e.storage().persistent().get(key)
        .unwrap_or_else(|| panic_with_error!(e, Fault::NotInstalled))
}

fn save(e: &Env, key: &RuleKey, state: &RuleState) {
    // Never replace a missing counter with a new one or accept a shorter lease.
    if e.storage().max_ttl() < EXTEND_TO {
        panic_with_error!(e, Fault::BadConfig);
    }
    let store = e.storage().persistent();
    store.set(key, state);
    store.extend_ttl(key, WINDOW, EXTEND_TO);
}

fn active(e: &Env, state: &RuleState, merchant: &Address) -> (Vec<(u32, i128)>, i128) {
    let now = e.ledger().sequence();
    let mut retained = Vec::new(e);
    let mut spent = 0i128;
    if let Some(entries) = state.entries.get(merchant.clone()) {
        for (ledger, amount) in entries.iter() {
            if live_at(ledger, now) {
                spent = spent.checked_add(amount)
                    .unwrap_or_else(|| panic_with_error!(e, Fault::Arithmetic));
                retained.push_back((ledger, amount));
            }
        }
    }
    (retained, spent)
}

fn cap(e: &Env, state: &RuleState, merchant: &Address) -> i128 {
    state.caps.get(merchant.clone())
        .unwrap_or_else(|| panic_with_error!(e, Fault::NotAllowed))
}

#[contractimpl]
impl Policy for MerchantLimits {
    type AccountParams = MerchantParams;

    fn install(e: &Env, params: MerchantParams, rule: ContextRule, account: Address) {
        account.require_auth();
        let ContextRuleType::CallContract(token) = rule.context_type else {
            panic_with_error!(e, Fault::BadConfig);
        };
        let key = (account, rule.id);
        if e.storage().persistent().has(&key) {
            panic_with_error!(e, Fault::AlreadyInstalled);
        }
        if params.merchants.is_empty() || params.merchants.len() > MAX_MERCHANTS {
            panic_with_error!(e, Fault::BadConfig);
        }
        let mut caps = Map::new(e);
        for (merchant, limit) in params.merchants.iter() {
            if limit <= 0 || caps.contains_key(merchant.clone()) {
                panic_with_error!(e, Fault::BadConfig);
            }
            caps.set(merchant, limit);
        }
        save(e, &key, &RuleState { token, caps, entries: Map::new(e) });
    }

    fn enforce(e: &Env, context: Context, authenticated_signers: Vec<Signer>, rule: ContextRule, account: Address) {
        account.require_auth();
        let key = (account.clone(), rule.id);
        let mut state = load(e, &key);
        let Context::Contract(call) = context else {
            panic_with_error!(e, Fault::BadTransfer);
        };
        if authenticated_signers.is_empty()
            || rule.context_type != ContextRuleType::CallContract(state.token.clone())
            || call.contract != state.token
            || call.fn_name != symbol_short!("transfer")
            || call.args.len() != 3
        {
            panic_with_error!(e, Fault::BadTransfer);
        }
        let from = Address::try_from_val(e, &call.args.get_unchecked(0))
            .unwrap_or_else(|_| panic_with_error!(e, Fault::BadTransfer));
        let to = Address::try_from_val(e, &call.args.get_unchecked(1))
            .unwrap_or_else(|_| panic_with_error!(e, Fault::BadTransfer));
        let amount = i128::try_from_val(e, &call.args.get_unchecked(2))
            .unwrap_or_else(|_| panic_with_error!(e, Fault::BadTransfer));
        if from != account || amount <= 0 {
            panic_with_error!(e, Fault::BadTransfer);
        }
        let limit = cap(e, &state, &to);
        let (mut entries, spent) = active(e, &state, &to);
        if !fits(limit, spent, amount) {
            panic_with_error!(e, Fault::MerchantCap);
        }
        if entries.len() >= MAX_ENTRIES {
            panic_with_error!(e, Fault::HistoryFull);
        }
        entries.push_back((e.ledger().sequence(), amount));
        state.entries.set(to, entries);
        save(e, &key, &state);
    }

    fn uninstall(e: &Env, rule: ContextRule, account: Address) {
        account.require_auth();
        let key = (account, rule.id);
        load(e, &key);
        e.storage().persistent().remove(&key);
    }
}

#[contractimpl]
impl MerchantLimits {
    /// Returns the configured cap and currently unexpired debits without writing state.
    pub fn snapshot(e: &Env, account: Address, rule_id: u32, merchant: Address) -> (i128, i128) {
        let state = load(e, &(account, rule_id));
        (cap(e, &state, &merchant), active(e, &state, &merchant).1)
    }
}
