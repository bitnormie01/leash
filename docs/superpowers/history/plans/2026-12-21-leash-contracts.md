# Contracts Implementation Plan

**Goal:** Deployable policy on the official smart account.
**Architecture:** Compose a small merchant policy with the stock global budget on one token rule. Verify behavior against the real contract interfaces, not only a numerical model.
**Tech Stack:** Rust 2021; soroban-sdk =28.0.0; stellar-accounts =0.8.0; Stellar CLI 30.0.1 (local WASM build/inspection); Node >=22.12 (WASM export check)
**Source spec:** docs/superpowers/specs/2026-12-21-leash-contracts-design.md

For agentic workers: execute one scoped task via the assigned executor. Every green command is rerun by the lead; only the lead commits. A gated task stays pending if necessary access, authorization or objective evidence is missing. Product tests described below have not run during architecture.

---

### Task 1: Create the pinned WASM crate and rolling-window arithmetic

**Files:**
- Create: `Cargo.toml`
- Create: `Cargo.lock`
- Modify: `.gitignore`
- Create: `contracts/merchant-policy/Cargo.toml`
- Create: `contracts/merchant-policy/src/lib.rs`
- Test: `contracts/merchant-policy/tests/window.rs`

**Effort:** medium
**Model tier:** standard
**Provides:** `pub fn live_at(debit: u32, now: u32) -> bool`, `pub fn fits(limit: i128, spent: i128, amount: i128) -> bool`
**Requires:** None

- [ ] **Step 1: Write the failing test**
Create window.rs with the body below; baseline is missing the package/functions. Use the sandbox's public dependency cache after preflight; no credentials.

```text
use merchant_policy::{fits,live_at};
#[test] fn edges() {
    assert!(live_at(100,17379)); assert!(!live_at(100,17380)); assert!(!live_at(100,17381));
    assert!(!live_at(110,100)); assert!(fits(10,4,6));
    assert!(!fits(10,4,7)); assert!(!fits(10,0,0)); assert!(!fits(10,0,-1));
    assert!(!fits(i128::MAX,i128::MAX,1));
}
```
- [ ] **Step 2: Run to confirm it fails**
Run: `cargo test -p merchant-policy --test window`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
Workspace members = ["contracts/merchant-policy"], resolver = "2". Package merchant-policy 0.1.0, edition 2021, library crate-type ["cdylib","rlib"]. Pin soroban-sdk = "=28.0.0" and stellar-accounts = "=0.8.0"; for dev soroban-sdk same version with testutils. Release opts: panic = "abort", overflow-checks = true, opt-level = "z", lto = true. Generate Cargo.lock with cargo generate-lockfile. Preserve the existing root secret protections. Ignore only generated/developer files: /target/, /node_modules/, /.env, /.env.*, !/.env.example, /artifacts/private/, /test_snapshots/. No secrets or generated wallet config in Git. Library code:

```text
#![cfg_attr(target_family = "wasm", no_std)]
#[cfg(target_family = "wasm")]
extern crate soroban_sdk as _; // Link the SDK panic handler and standard metadata even before policy entrypoints exist.
pub fn live_at(debit:u32,now:u32)->bool { debit <= now && debit > now.saturating_sub(17_280) }
pub fn fits(limit:i128,spent:i128,amount:i128)->bool {
    amount > 0 && spent >= 0 && spent.checked_add(amount).is_some_and(|v| v <= limit)
}
```
Use a clean, credential-free worker with the target and locked public registry inputs provisioned. The CLI owns the SDK build handshake and V2 spec shaking. Do not set SDK/CLI signaling variables, spoof cfgs, substitute raw cargo, or add contract entrypoints to satisfy an artifact check. This task produces a release scaffold with decoded SDK, CLI and environment metadata, not a callable merchant policy. Preserve the output path and hash from the gate; a fresh output directory prevents an old WASM from passing. Run from the repository root.

- [ ] **Step 4: Run to confirm it passes**
Run: `export CARGO_NET_OFFLINE=true && test "$(stellar version --only-version)" = 30.0.1 && before=$(sha256sum Cargo.lock) && cargo test --locked -p merchant-policy --test window && mkdir -p target/leash-wasm && d=$(mktemp -d target/leash-wasm/scaffold.XXXXXX) && w="$d/merchant_policy.wasm" && stellar contract build --locked --package merchant-policy --profile release --out-dir "$d" && test -s "$w" && test "$before" = "$(sha256sum Cargo.lock)" && stellar contract info meta --wasm "$w" > "$d/meta.txt" && grep -Fq "cliver: 30.0.1#" "$d/meta.txt" && grep -Fq "rssdkver: 28.0.0#" "$d/meta.txt" && grep -Eq "rssdk_spec_shaking: 2$" "$d/meta.txt" && stellar contract info env-meta --wasm "$w" > "$d/env.txt" && grep -Eq "Protocol: v[1-9][0-9]*$" "$d/env.txt" && sha256sum "$w" && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `feat: pin Soroban workspace and verify rolling-window limits`

### Task 2: Implement the account-scoped merchant policy lifecycle

**Files:**
- Create: `contracts/merchant-policy/src/policy.rs`
- Modify: `contracts/merchant-policy/src/lib.rs`
- Test: `contracts/merchant-policy/tests/policy.rs`

**Depends on:** Task 1
**Effort:** xhigh
**Model tier:** top
**Provides:** `MerchantLimits: stellar_accounts::policies::Policy`, `snapshot(account: Address, rule_id: u32, merchant: Address) -> (i128, i128)`
**Requires:** `pub fn live_at(debit: u32, now: u32) -> bool`, `pub fn fits(limit: i128, spent: i128, amount: i128) -> bool`

- [ ] **Step 1: Write the failing test**
Build a Soroban testutils harness registering MerchantLimits and supplying account authorization only for the tested lifecycle calls. Encode actual AuthContext/ContextRule/Signer types from the pin, not JSON. Assert exact contract errors, no successful debit on refusal.

```text
// In #[test] fn merchant_behavior(), with fresh Env/registered fixture h for each scenario:
h.install(1, &[("A",6),("B",8)]);
h.debit_ok(1,"A",4);
h.debit_fails(1,"A",3,"MerchantCap");
assert_eq!(h.snapshot(1,"A"),(6,4));
h.debit_fails(1,"C",1,"NotAllowed");
h.debit_fails(1,"A",0,"BadTransfer");
h.at_ledger(17_379); assert_eq!(h.snapshot(1,"A"),(6,4));
h.at_ledger(17_380); assert_eq!(h.snapshot(1,"A"),(6,0));
h.uninstall(1); h.assert_not_installed(1);
```
- [ ] **Step 2: Run to confirm it fails**
Run: `cargo test --locked -p merchant-policy --test policy`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
Add pub mod policy; use #[contract], #[contractimpl] and the pinned Policy trait. Implement h in the named test file: assign unique Env-generated Addresses per label, initial ledger 100, synthesize direct token Context::Contract with fn_name transfer and exactly [from,to,amount]; change Env ledger for clock tests. Include independent account/rule, wrong token/function/sender, unauthorized lifecycle, nonpositive amount, 32-entry capacity (the 33rd debit must raise HistoryFull without evicting a live entry), and uninstall. Test repeated configuration, no mixed account/rule counters, and stable state at exactly 17,279/17,280/17,281 elapsed ledgers. Document this count restriction in user-facing limits. Permit mock account auth in unit lifecycle tests only; contract authorization path is task 3. Store a single persistent RuleState keyed on (account,rule.id) containing token, fixed merchant Map and per-merchant active debit Vectors. Below is the binding sequence; use #[contracterror] for named failures and #[contracttype] for the three record types. Never use default-empty on missing RuleState. Reject configuration replacement/reinstallation while live. Store caps as a Vec<(Address,i128)> on the install wire to detect duplicate merchants before inserting in a Map.

Use exactly these upstream contracts: `pub fn live_at(debit: u32, now: u32) -> bool`, `pub fn fits(limit: i128, spent: i128, amount: i128) -> bool`.

```text
install(e, params, rule, account):
  account.require_auth(); require CallContract(token), 1..=8 unique merchants, all caps > 0
  require persistent key (account,rule.id) absent; save RuleState(token,caps,empty_history); extend TTL
enforce(e, context, signers, rule, account):
  account.require_auth(); state = load_required(account,rule.id); require signers.len() > 0
  require rule.context_type == CallContract(state.token); require direct token transfer, exactly 3 typed args
  require from == account and amount > 0; cap = state.caps.get(to) or NotAllowed
  retained = all prior (ledger,value) for to where live_at(ledger,e.ledger().sequence())
  spent = checked sum of retained amounts; if !fits(cap,spent,amount): MerchantCap
  require retained.len() < 32; append (current ledger,amount); write RuleState once; extend TTL
snapshot(account,rule_id,merchant): return (configured cap, checked sum of currently live matching debits)
uninstall(e,rule,account): account.require_auth(); require installed; remove the single persistent key
extend TTL: use persistent().extend_ttl(&key,17_280,34_560) only on chains where maximum TTL >=34_560
```

Reference body for `contracts/merchant-policy/src/policy.rs` (native/WASM correctness is a Step-2 gate, not an architecture claim):
```rust
use soroban_sdk::{
    auth::Context, contract, contracterror, contractimpl, contracttype, panic_with_error,
    symbol_short, Address, Env, Map, TryFromVal, Vec,
};
use stellar_accounts::{policies::Policy, smart_account::{ContextRule, ContextRuleType, Signer}};
use crate::{fits,live_at};

#[contract]
pub struct MerchantLimits;
#[contracttype]
#[derive(Clone)]
pub struct MerchantParams { pub merchants: Vec<(Address,i128)> }
#[contracttype]
#[derive(Clone)]
struct RuleState {
    token: Address, caps: Map<Address,i128>, entries: Map<Address,Vec<(u32,i128)>>,
}
#[contracterror]
#[derive(Copy,Clone,Debug,Eq,PartialEq)]
#[repr(u32)]
pub enum Fault { BadConfig=1, AlreadyInstalled=2, NotInstalled=3, BadTransfer=4,
                  NotAllowed=5, MerchantCap=6, HistoryFull=7, Arithmetic=8 }
fn key(account:&Address,id:u32)->(Address,u32) {(account.clone(),id)}
fn state(e:&Env,k:&(Address,u32))->RuleState {
    e.storage().persistent().get(k).unwrap_or_else(||panic_with_error!(e,Fault::NotInstalled))
}
fn save(e:&Env,k:&(Address,u32),s:&RuleState) {
    let p=e.storage().persistent(); p.set(k,s); p.extend_ttl(k,17_280,34_560);
}
fn current(e:&Env,s:&RuleState,m:&Address)->(Vec<(u32,i128)>,i128) {
    let mut keep=Vec::new(e); let mut sum=0i128; let now=e.ledger().sequence();
    if let Some(v)=s.entries.get(m.clone()) {
        for (at,n) in v.iter() {if live_at(at,now) {
            sum=sum.checked_add(n).unwrap_or_else(||panic_with_error!(e,Fault::Arithmetic));
            keep.push_back((at,n));
        }}
    }
    (keep,sum)
}
#[contractimpl]
impl Policy for MerchantLimits {
    type AccountParams=MerchantParams;
    fn install(e:&Env, params:MerchantParams, rule:ContextRule, account:Address) {
        account.require_auth();
        let ContextRuleType::CallContract(token)=rule.context_type else {panic_with_error!(e,Fault::BadConfig)};
        let k=key(&account,rule.id);
        if e.storage().persistent().has(&k) {panic_with_error!(e,Fault::AlreadyInstalled)}
        if params.merchants.is_empty() || params.merchants.len()>8 {panic_with_error!(e,Fault::BadConfig)}
        let mut caps=Map::new(e);
        for (m,n) in params.merchants.iter() {
            if n<=0 || caps.contains_key(m.clone()) {panic_with_error!(e,Fault::BadConfig)}
            caps.set(m,n)
        }
        save(e,&k,&RuleState{token,caps,entries:Map::new(e)});
    }
    fn enforce(e:&Env, context:Context, authenticated_signers:Vec<Signer>, rule:ContextRule, account:Address) {
        account.require_auth(); let k=key(&account,rule.id); let mut s=state(e,&k);
        let Context::Contract(c)=context else {panic_with_error!(e,Fault::BadTransfer)};
        if authenticated_signers.is_empty() || c.contract!=s.token || c.fn_name!=symbol_short!("transfer")
            || c.args.len()!=3 || rule.context_type!=ContextRuleType::CallContract(s.token.clone())
        {panic_with_error!(e,Fault::BadTransfer)}
        let from=Address::try_from_val(e,&c.args.get_unchecked(0)).unwrap_or_else(|_|panic_with_error!(e,Fault::BadTransfer));
        let to=Address::try_from_val(e,&c.args.get_unchecked(1)).unwrap_or_else(|_|panic_with_error!(e,Fault::BadTransfer));
        let n=i128::try_from_val(e,&c.args.get_unchecked(2)).unwrap_or_else(|_|panic_with_error!(e,Fault::BadTransfer));
        if from!=account || n<=0 {panic_with_error!(e,Fault::BadTransfer)}
        let cap=s.caps.get(to.clone()).unwrap_or_else(||panic_with_error!(e,Fault::NotAllowed));
        let (mut keep,sum)=current(e,&s,&to);
        if !fits(cap,sum,n) {panic_with_error!(e,Fault::MerchantCap)}
        if keep.len()>=32 {panic_with_error!(e,Fault::HistoryFull)}
        keep.push_back((e.ledger().sequence(),n)); s.entries.set(to,keep); save(e,&k,&s);
    }
    fn uninstall(e:&Env,rule:ContextRule,account:Address) {
        account.require_auth(); let k=key(&account,rule.id); state(e,&k); e.storage().persistent().remove(&k);
    }
}
#[contractimpl]
impl MerchantLimits {
    pub fn snapshot(e:&Env,account:Address,rule_id:u32,merchant:Address)->(i128,i128) {
        let s=state(e,&key(&account,rule_id));
        (s.caps.get(merchant.clone()).unwrap_or_else(||panic_with_error!(e,Fault::NotAllowed)),current(e,&s,&merchant).1)
    }
}
```
The WASM is now a policy, not the scaffold. Build from the locked workspace on the clean offline toolchain used for Task 1, then compare its actual callable exports and decoded spec functions against the four intended endpoints. The file whose digest is printed is the reviewed build artifact; passing this gate does not prove account composition or deployment.

- [ ] **Step 4: Run to confirm it passes**
Run: `export CARGO_NET_OFFLINE=true && test "$(stellar version --only-version)" = 30.0.1 && before=$(sha256sum Cargo.lock) && cargo test --locked -p merchant-policy --test policy && mkdir -p target/leash-wasm && d=$(mktemp -d target/leash-wasm/policy.XXXXXX) && w="$d/merchant_policy.wasm" && stellar contract build --locked --package merchant-policy --profile release --out-dir "$d" && test -s "$w" && test "$before" = "$(sha256sum Cargo.lock)" && stellar contract info meta --wasm "$w" > "$d/meta.txt" && grep -Fq "cliver: 30.0.1#" "$d/meta.txt" && grep -Fq "rssdkver: 28.0.0#" "$d/meta.txt" && grep -Eq "rssdk_spec_shaking: 2$" "$d/meta.txt" && stellar contract info env-meta --wasm "$w" > "$d/env.txt" && grep -Eq "Protocol: v[1-9][0-9]*$" "$d/env.txt" && stellar contract info interface --wasm "$w" --output json > "$d/spec.json" && node -e 'const fs=require("node:fs"), a=require("node:assert/strict"), [w,s]=process.argv.slice(1), m=new WebAssembly.Module(fs.readFileSync(w)), names=["enforce","install","snapshot","uninstall"]; a.deepEqual(WebAssembly.Module.exports(m).filter(e=>e.kind==="function").map(e=>e.name).sort(),names); a.deepEqual(JSON.parse(fs.readFileSync(s,"utf8")).filter(e=>e.function_v0).map(e=>e.function_v0.name).sort(),names)' "$w" "$d/spec.json" && sha256sum "$w" && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `feat: enforce approved merchants and cumulative merchant quotas`

### Task 3: Exercise native smart-account authorization and both policies

**Files:**
- Create: `contracts/merchant-policy/tests/support/mod.rs`
- Test: `contracts/merchant-policy/tests/composed.rs`

**Depends on:** Task 2
**Effort:** xhigh
**Model tier:** top
**Provides:** `local_demo_cases() -> four named Soroban host outcomes`
**Requires:** `MerchantLimits: stellar_accounts::policies::Policy`, `snapshot(account: Address, rule_id: u32, merchant: Address) -> (i128, i128)`

- [ ] **Step 1: Write the failing test**
Implement this native acceptance test against actual Soroban Env, registered SEP-41 SAC, actual OZ v0.8.0 account and stock policy wrappers. No mocks of the account, policy enforcement or resulting balance mutations. Do not use mock_all_auth for a spending verdict. No key material or network calls; use SDK testutils authorize_as_current_contract or an in-host delegated Signer fixture and native account invocation tied to the same transfer. If the host API cannot prove actual signer dispatch in a secretless fixture, explicitly mark that case unverified; do not return green by replacing it with a model.

```text
#[test] fn four_verdicts() {
    let mut h=support::Harness::fresh(10,[("A",6),("B",8)]);
    h.pay_ok("A",6); let before=h.balances_and_meters();
    h.pay_denied("B",5,"SpendingLimitExceeded");
    assert_eq!(before,h.balances_and_meters());
    h.pay_denied("A",1,"MerchantCap"); assert_eq!(before,h.balances_and_meters());
    h.pay_denied("unknown",1,"NotAllowed"); assert_eq!(before,h.balances_and_meters());
    h.pay_ok("B",4);
}
```
- [ ] **Step 2: Run to confirm it fails**
Run: `cargo test --locked -p merchant-policy --test composed -- --nocapture`
Expected: FAIL: absent implementation, absent test target/record or baseline conformance mismatch. If it passes, verify that the named acceptance case was actually collected; do not accept a no-op.
- [ ] **Step 3: Minimal implementation**
Use the released OpenZeppelin Agent Wallet example as a reference for an in-host smart-account constructor: owner and agent distinct; owner Default, agent one CallContract(token); agent rule map has both deployed policy addresses. Compile source-compatible thin test wrappers delegating to the released do_check_auth and spending_limit::{install,enforce,uninstall}. Mount the real merchant policy, generate fresh test addresses (no external wallets), exercise positive case, exact global equality, negative cases, pre-boundary and post-boundary spending for both controls. Check authorization can't change the agent’s own configuration and rule is not available for other token calls. Capture each failure reason, unchanged stock history and merchant snapshot and SAC balances. If policy iteration order differs, make denials where exactly one control binds instead of depending on its order. Print the specified evidence labels only after assertions, and add test-only contract wrappers plus Harness implementations in support/mod.rs. Verify actual SAC debit in successful case; don't compare results to themselves.

Use exactly these upstream contracts: `MerchantLimits: stellar_accounts::policies::Policy`, `snapshot(account: Address, rule_id: u32, merchant: Address) -> (i128, i128)`.

```text
Expected host evidence labels (verdict plus observed state):
LOCAL_SOROBAN allowed A 6 | payer balance -6 | merchant balance +6
LOCAL_SOROBAN denied unknown | unchanged
LOCAL_SOROBAN denied A 1: MerchantCap | unchanged
LOCAL_SOROBAN denied B 5: SpendingLimitExceeded | unchanged
```
- [ ] **Step 4: Run to confirm it passes**
Run: `cargo test --locked -p merchant-policy --test composed -- --nocapture && printf 'PASS\n'`
Expected: PASS
- [ ] **Step 5: Commit (kernel-performed; worker does not run Git)**
Message: `test: prove stock and merchant policies on the agent rule`
