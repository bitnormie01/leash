// Unit-test the policy host entrypoints and storage, not a token payment or signer dispatch.
// Each successful authorization is scoped to one exact account, policy method and argument list.
use merchant_policy::policy::{Fault, MerchantLimits, MerchantParams};
use soroban_sdk::{
    auth::{Context, ContractContext, CreateContractHostFnContext},
    symbol_short, testutils::{Address as _, EnvTestConfig, Ledger, MockAuth, MockAuthInvoke},
    vec, Address, BytesN, ContractExecutable, Env, Error, IntoVal, String, Symbol, TryFromVal, Val, Vec,
    xdr::{ScErrorCode, ScErrorType},
};
use stellar_accounts::smart_account::{ContextRule, ContextRuleType, Signer};

struct H {
    e: Env,
    policy: Address,
    account: Address,
    token: Address,
    a: Address,
    b: Address,
    signer: Signer,
}

type Outcome = Result<(), Error>;

impl H {
    fn new() -> Self {
        let mut e = Env::default();
        e.set_config(EnvTestConfig { capture_snapshot_at_drop: false });
        e.ledger().set_sequence_number(100);
        let policy = e.register(MerchantLimits, ());
        Self { policy, account: Address::generate(&e), token: Address::generate(&e),
            a: Address::generate(&e), b: Address::generate(&e),
            signer: Signer::Delegated(Address::generate(&e)), e }
    }

    fn rule(&self, id: u32) -> ContextRule {
        let e = &self.e;
        ContextRule { id, context_type: ContextRuleType::CallContract(self.token.clone()),
            name: String::from_str(e, "merchant"), signers: vec![e, self.signer.clone()],
            signer_ids: vec![e, 0], policies: vec![e, self.policy.clone()],
            policy_ids: vec![e, 0], valid_until: None }
    }

    fn invoke<T: TryFromVal<Env, Val>>(&self, name: &str, args: Vec<Val>, auth: Option<&Address>) -> Result<T, Error> {
        if let Some(account) = auth {
            self.e.mock_auths(&[MockAuth { address: account, invoke: &MockAuthInvoke {
                contract: &self.policy, fn_name: name, args: args.clone(), sub_invokes: &[] } }]);
        } else {
            self.e.mock_auths(&[]);
        }
        match self.e.try_invoke_contract::<T, Error>(&self.policy, &Symbol::new(&self.e, name), args) {
            Ok(Ok(value)) => Ok(value),
            Err(Ok(error)) => Err(error),
            _ => panic!("unexpected ABI conversion in {name}"),
        }
    }

    fn install(&self, account: &Address, rule: &ContextRule, caps: &[(Address, i128)], auth: Option<&Address>) -> Outcome {
        let params = MerchantParams { merchants: Vec::from_slice(&self.e, caps) };
        self.invoke("install", (params, rule, account).into_val(&self.e), auth)
    }

    fn limits(&self, rule: &ContextRule, account: &Address, a: i128, b: i128) {
        self.install(account, rule, &[(self.a.clone(), a), (self.b.clone(), b)], Some(account)).unwrap();
    }

    fn transfer(&self, from: &Address, to: &Address, amount: i128) -> ContractContext {
        ContractContext { contract: self.token.clone(), fn_name: symbol_short!("transfer"),
            args: (from, to, amount).into_val(&self.e) }
    }

    fn enforce(&self, account: &Address, rule: &ContextRule, ctx: Context, signers: Vec<Signer>, auth: Option<&Address>) -> Outcome {
        self.invoke("enforce", (ctx, signers, rule, account).into_val(&self.e), auth)
    }

    fn debit(&self, account: &Address, rule: &ContextRule, to: &Address, amount: i128) -> Outcome {
        self.enforce(account, rule, Context::Contract(self.transfer(account, to, amount)),
            rule.signers.clone(), Some(account))
    }

    fn snapshot(&self, account: &Address, rule: &ContextRule, to: &Address) -> Result<(i128, i128), Error> {
        self.invoke("snapshot", (account, rule.id, to).into_val(&self.e), None)
    }

    fn uninstall(&self, account: &Address, rule: &ContextRule, auth: Option<&Address>) -> Outcome {
        self.invoke("uninstall", (rule, account).into_val(&self.e), auth)
    }
}

fn fault(f: Fault) -> Error { Error::from_contract_error(f as u32) }

#[test]
fn merchant_behavior() {
    let h = H::new();
    let (p, r) = (&h.account, h.rule(1));
    h.limits(&r, p, 6, 8);
    h.debit(p, &r, &h.a, 4).unwrap();
    assert_eq!(h.debit(p, &r, &h.a, 3), Err(fault(Fault::MerchantCap)));
    assert_eq!(h.debit(p, &r, &Address::generate(&h.e), 1), Err(fault(Fault::NotAllowed)));
    for n in [0, -1] {
        assert_eq!(h.debit(p, &r, &h.a, n), Err(fault(Fault::BadTransfer)));
    }
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((6, 4)));
    assert_eq!(h.snapshot(p, &r, &h.b), Ok((8, 0)));
    assert_eq!(h.snapshot(p, &r, &Address::generate(&h.e)), Err(fault(Fault::NotAllowed)));
    // Staggered debits demonstrate per-entry expiry, not a single window reset.
    h.e.ledger().set_sequence_number(101);
    h.debit(p, &r, &h.a, 2).unwrap();
    for (ledger, spent) in [(17_379, 6), (17_380, 2), (17_381, 0)] {
        h.e.ledger().set_sequence_number(ledger);
        assert_eq!(h.snapshot(p, &r, &h.a), Ok((6, spent)));
    }
    h.debit(p, &r, &h.a, 6).unwrap();
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((6, 6)));
    h.uninstall(p, &r, Some(p)).unwrap();
    assert_eq!(h.snapshot(p, &r, &h.a), Err(fault(Fault::NotInstalled)));
    assert_eq!(h.debit(p, &r, &h.a, 1), Err(fault(Fault::NotInstalled)));
    assert_eq!(h.uninstall(p, &r, Some(p)), Err(fault(Fault::NotInstalled)));
    h.limits(&r, p, 9, 10);
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((9, 0)));
}

#[test]
fn configuration_is_validated_before_any_write() {
    let h = H::new();
    let (p, r) = (&h.account, h.rule(7));
    let a = &h.a;
    let nine: std::vec::Vec<_> = (0..9).map(|_| (Address::generate(&h.e), 1i128)).collect();
    let mut wrong = r.clone();
    wrong.context_type = ContextRuleType::Default;
    assert_eq!(h.install(p, &wrong, &[(a.clone(), 3)], Some(p)), Err(fault(Fault::BadConfig)));
    for caps in [&[][..], &[(a.clone(), 0)], &[(a.clone(), -1)],
                 &[(a.clone(), 2), (a.clone(), 3)], &nine] {
        assert_eq!(h.install(p, &r, caps, Some(p)), Err(fault(Fault::BadConfig)));
        assert_eq!(h.snapshot(p, &r, a), Err(fault(Fault::NotInstalled)));
    }
    h.install(p, &r, &nine[..8], Some(p)).unwrap();
    h.debit(p, &r, &nine[7].0, 1).unwrap();
    assert_eq!(h.install(p, &r, &[(a.clone(), 99)], Some(p)), Err(fault(Fault::AlreadyInstalled)));
    assert_eq!(h.snapshot(p, &r, &nine[7].0), Ok((1, 1)));
    assert_eq!(h.snapshot(p, &r, a), Err(fault(Fault::NotAllowed)));
}

#[test]
fn mutating_entrypoints_require_the_matching_account() {
    let h = H::new();
    let (p, r) = (&h.account, h.rule(1));
    let other = Address::generate(&h.e);
    // Soroban try_call intentionally exposes failed host authorization as this generic host error.
    let denied = Err(Error::from_type_and_code(ScErrorType::Context, ScErrorCode::InvalidAction));
    for auth in [None, Some(&other)] {
        assert_eq!(h.install(p, &r, &[(h.a.clone(), 5)], auth), denied);
        assert_eq!(h.snapshot(p, &r, &h.a), Err(fault(Fault::NotInstalled)));
    }
    h.limits(&r, p, 5, 8);
    h.debit(p, &r, &h.a, 2).unwrap();
    for auth in [None, Some(&other)] {
        assert_eq!(h.enforce(p, &r, Context::Contract(h.transfer(p, &h.a, 1)), r.signers.clone(), auth), denied);
        assert_eq!(h.uninstall(p, &r, auth), denied);
        assert_eq!(h.snapshot(p, &r, &h.a), Ok((5, 2)));
    }
}

#[test]
fn require_the_pinned_direct_typed_transfer() {
    let h = H::new();
    let (p, r) = (&h.account, h.rule(2));
    h.limits(&r, p, 6, 8);
    h.debit(p, &r, &h.a, 2).unwrap();
    let original = h.transfer(p, &h.a, 1);
    let check = |rule: &ContextRule, ctx: Context, signers: Vec<Signer>| {
        assert_eq!(h.enforce(p, rule, ctx, signers, Some(p)), Err(fault(Fault::BadTransfer)));
        assert_eq!(h.snapshot(p, &r, &h.a), Ok((6, 2)));
        assert_eq!(h.snapshot(p, &r, &h.b), Ok((8, 0)));
    };
    let direct = |c| Context::Contract(c);
    check(&r, direct(original.clone()), Vec::new(&h.e));
    for ty in [ContextRuleType::Default, ContextRuleType::CallContract(h.b.clone())] {
        let mut wrong = r.clone();
        wrong.context_type = ty;
        check(&wrong, direct(original.clone()), r.signers.clone());
    }
    for c in [
        ContractContext { contract: h.b.clone(), ..original.clone() },
        ContractContext { fn_name: symbol_short!("approve"), ..original.clone() },
        h.transfer(&h.b, &h.a, 1),
    ] { check(&r, direct(c), r.signers.clone()); }
    let e = &h.e;
    for args in [
        (p, &h.a).into_val(e), (p, &h.a, 1i128, 0u32).into_val(e),
        (1u32, &h.a, 1i128).into_val(e), (p, 1u32, 1i128).into_val(e),
        (p, &h.a, 1u32).into_val(e),
    ] { check(&r, direct(ContractContext { args, ..original.clone() }), r.signers.clone()); }
    let zero = BytesN::from_array(e, &[0; 32]);
    check(&r, Context::CreateContractHostFn(CreateContractHostFnContext {
        executable: ContractExecutable::Wasm(zero.clone()), salt: zero,
    }), r.signers.clone());
}

#[test]
fn accounts_rules_and_merchants_have_independent_state() {
    let h = H::new();
    let (p, q) = (&h.account, &Address::generate(&h.e));
    let (r, s) = (h.rule(1), h.rule(2));
    h.limits(&r, p, 4, 5);
    h.limits(&s, p, 7, 8);
    h.limits(&r, q, 9, 10);
    h.debit(p, &r, &h.a, 4).unwrap();
    h.debit(p, &r, &h.b, 5).unwrap();
    h.debit(p, &s, &h.a, 3).unwrap();
    h.debit(q, &r, &h.a, 2).unwrap();
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((4, 4)));
    assert_eq!(h.snapshot(p, &r, &h.b), Ok((5, 5)));
    h.uninstall(p, &r, Some(p)).unwrap();
    assert_eq!(h.snapshot(p, &r, &h.b), Err(fault(Fault::NotInstalled)));
    assert_eq!(h.snapshot(p, &s, &h.a), Ok((7, 3)));
    assert_eq!(h.snapshot(q, &r, &h.a), Ok((9, 2)));
    assert_eq!(h.snapshot(q, &r, &h.b), Ok((10, 0)));
    assert_eq!(h.snapshot(q, &s, &h.a), Err(fault(Fault::NotInstalled)));
}

#[test]
fn history_full_refuses_without_eviction_and_expiry_releases_a_slot() {
    let h = H::new();
    let (p, r) = (&h.account, h.rule(1));
    h.limits(&r, p, 100, 9);
    h.debit(p, &r, &h.a, 2).unwrap();
    h.e.ledger().set_sequence_number(101);
    for _ in 1..32 { h.debit(p, &r, &h.a, 1).unwrap(); }
    h.e.ledger().set_sequence_number(17_379);
    assert_eq!(h.debit(p, &r, &h.a, 5), Err(fault(Fault::HistoryFull)));
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((100, 33)));
    h.debit(p, &r, &h.b, 9).unwrap();
    h.e.ledger().set_sequence_number(17_380);
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((100, 31)));
    h.debit(p, &r, &h.a, 5).unwrap();
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((100, 36)));
    h.e.ledger().set_sequence_number(17_381);
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((100, 5)));
    assert_eq!(h.snapshot(p, &r, &h.b), Ok((9, 9)));
}

#[test]
fn overflowing_proposed_debit_is_a_cap_refusal() {
    let h = H::new();
    let (p, r) = (&h.account, h.rule(1));
    h.limits(&r, p, i128::MAX, 1);
    h.debit(p, &r, &h.a, i128::MAX).unwrap();
    assert_eq!(h.debit(p, &r, &h.a, 1), Err(fault(Fault::MerchantCap)));
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((i128::MAX, i128::MAX)));
}

#[test]
fn only_a_successful_write_renews_the_single_rule_key() {
    use soroban_sdk::testutils::storage::Persistent;
    let h = H::new();
    let (p, r) = (&h.account, h.rule(1));
    h.e.ledger().set_min_persistent_entry_ttl(5_000);
    h.e.ledger().set_max_entry_ttl(34_559);
    assert_eq!(h.install(p, &r, &[(h.a.clone(), 4)], Some(p)), Err(fault(Fault::BadConfig)));
    assert_eq!(h.snapshot(p, &r, &h.a), Err(fault(Fault::NotInstalled)));
    h.e.ledger().set_max_entry_ttl(34_560);
    h.limits(&r, p, 4, 8);
    let ttl = || h.e.as_contract(&h.policy, || {
        let store = h.e.storage().persistent();
        assert_eq!(store.all().len(), 1);
        store.get_ttl(&(p, r.id))
    });
    assert_eq!(ttl(), 34_560);
    h.e.ledger().set_sequence_number(17_381);
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((4, 0)));
    assert_eq!(ttl(), 17_279);
    assert_eq!(h.debit(p, &r, &h.a, 5), Err(fault(Fault::MerchantCap)));
    assert_eq!(ttl(), 17_279);
    h.debit(p, &r, &h.a, 4).unwrap();
    assert_eq!(ttl(), 34_560);
    assert_eq!(h.snapshot(p, &r, &h.a), Ok((4, 4)));
    h.uninstall(p, &r, Some(p)).unwrap();
    assert!(h.e.as_contract(&h.policy, || h.e.storage().persistent().all().is_empty()));
}
