//! Policy rules in the native Soroban host. The account's consent is mocked
//! here; the signed, composed path is exercised on Testnet (see `evidence/`).
use leash_policy::{Fault, LeashPolicy, LeashPolicyClient, Params, MAX_LIFETIME};
use soroban_sdk::{
    auth::{Context, ContractContext},
    symbol_short,
    testutils::{Address as _, Events, Ledger},
    vec, Address, Env, Error, IntoVal, String, Symbol, Vec,
};
use stellar_accounts::smart_account::{ContextRule, ContextRuleType, Signer};

struct World {
    e: Env,
    policy: LeashPolicyClient<'static>,
    account: Address,
    token: Address,
    a: Address,
    b: Address,
}

fn world() -> World {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().with_mut(|l| {
        l.sequence_number = 100;
        l.max_entry_ttl = 3_110_400;
    });
    let id = e.register(LeashPolicy, ());
    World {
        policy: LeashPolicyClient::new(&e, &id),
        account: Address::generate(&e),
        token: Address::generate(&e),
        a: Address::generate(&e),
        b: Address::generate(&e),
        e,
    }
}

impl World {
    fn rule(&self, context_type: ContextRuleType, valid_until: Option<u32>) -> ContextRule {
        ContextRule {
            id: 1,
            context_type,
            name: String::from_str(&self.e, "agent"),
            signers: vec![&self.e],
            signer_ids: vec![&self.e],
            policies: vec![&self.e],
            policy_ids: vec![&self.e],
            valid_until,
        }
    }
    fn agent_rule(&self) -> ContextRule {
        self.rule(
            ContextRuleType::CallContract(self.token.clone()),
            Some(1_000),
        )
    }
    fn params(&self, budget: i128) -> Params {
        let e = &self.e;
        Params {
            budget,
            payees: vec![e, (self.a.clone(), 6), (self.b.clone(), 8)],
        }
    }
    fn install(&self) {
        self.policy
            .install(&self.params(10), &self.agent_rule(), &self.account);
    }
    fn signers(&self) -> Vec<Signer> {
        vec![&self.e, Signer::Delegated(Address::generate(&self.e))]
    }
    fn call(&self, contract: &Address, name: Symbol, to: &Address, amount: i128) -> Context {
        let e = &self.e;
        Context::Contract(ContractContext {
            contract: contract.clone(),
            fn_name: name,
            args: vec![
                e,
                self.account.into_val(e),
                to.into_val(e),
                amount.into_val(e),
            ],
        })
    }
    fn try_context(&self, context: Context, signers: Vec<Signer>) -> Result<(), Error> {
        match self
            .policy
            .try_enforce(&context, &signers, &self.agent_rule(), &self.account)
        {
            Ok(_) => Ok(()),
            Err(Ok(e)) => Err(e),
            Err(Err(e)) => panic!("unexpected invoke error {e:?}"),
        }
    }
    fn pay(&self, to: &Address, amount: i128) -> Result<(), Error> {
        let context = self.call(&self.token, symbol_short!("transfer"), to, amount);
        self.try_context(context, self.signers())
    }
}

fn fault(f: Fault) -> Result<(), Error> {
    Err(Error::from_contract_error(f as u32))
}

#[test]
fn allows_within_limits_and_refuses_past_each_one() {
    let w = world();
    w.install();
    assert_eq!(w.pay(&w.a, 6), Ok(()));
    assert_eq!(
        w.pay(&Address::generate(&w.e), 1),
        fault(Fault::PayeeNotAllowed)
    );
    assert_eq!(w.pay(&w.a, 1), fault(Fault::PayeeCapExceeded));
    assert_eq!(w.pay(&w.b, 5), fault(Fault::BudgetExceeded));
    assert_eq!(w.pay(&w.b, 4), Ok(()));
    let leash = w.policy.status(&w.account, &1);
    assert_eq!((leash.spent, leash.budget, leash.expires), (10, 10, 1_000));
    let spent = |i| leash.payees.get_unchecked(i).spent;
    assert_eq!((spent(0), spent(1)), (6, 4));
}

#[test]
fn a_refusal_changes_nothing() {
    let w = world();
    w.install();
    let before = w.policy.status(&w.account, &1);
    assert!(w.pay(&w.a, 7).is_err());
    assert!(w.pay(&w.a, i128::MAX).is_err());
    assert_eq!(w.policy.status(&w.account, &1), before);
}

#[test]
fn enforce_emits_no_event() {
    let w = world();
    w.install();
    assert_eq!(w.pay(&w.a, 1), Ok(()));
    assert!(w.e.events().all().events().is_empty());
}

#[test]
fn only_a_signed_transfer_of_the_leashed_token() {
    let w = world();
    w.install();
    let other = Address::generate(&w.e);
    let bad = fault(Fault::BadTransfer);
    let transfer = symbol_short!("transfer");
    let wrong_token = w.call(&other, transfer.clone(), &w.a, 1);
    assert_eq!(w.try_context(wrong_token, w.signers()), bad);
    let approve = w.call(&w.token, symbol_short!("approve"), &w.a, 1);
    assert_eq!(w.try_context(approve, w.signers()), bad);
    let unsigned = w.call(&w.token, transfer.clone(), &w.a, 1);
    assert_eq!(w.try_context(unsigned, vec![&w.e]), bad);
    assert_eq!(w.pay(&w.a, 0), bad);
    assert_eq!(w.pay(&w.a, -1), bad);
}

#[test]
fn install_rejects_bad_limits() {
    let w = world();
    let token = ContextRuleType::CallContract(w.token.clone());
    let e = &w.e;
    let too_many: Vec<(Address, i128)> = {
        let mut list = vec![e];
        for _ in 0..9 {
            list.push_back((Address::generate(e), 1));
        }
        list
    };
    let cases = [
        (w.params(0), w.agent_rule()),
        (
            Params {
                budget: 1,
                payees: vec![e],
            },
            w.agent_rule(),
        ),
        (
            Params {
                budget: 1,
                payees: too_many,
            },
            w.agent_rule(),
        ),
        (
            Params {
                budget: 1,
                payees: vec![e, (w.a.clone(), 0)],
            },
            w.agent_rule(),
        ),
        (
            Params {
                budget: 1,
                payees: vec![e, (w.a.clone(), 1), (w.a.clone(), 2)],
            },
            w.agent_rule(),
        ),
        (w.params(10), w.rule(ContextRuleType::Default, Some(1_000))),
        (w.params(10), w.rule(token.clone(), None)),
        (w.params(10), w.rule(token.clone(), Some(100))),
        (w.params(10), w.rule(token, Some(101 + MAX_LIFETIME))),
    ];
    for (params, rule) in cases {
        assert!(w.policy.try_install(&params, &rule, &w.account).is_err());
    }
}

#[test]
fn install_once_and_uninstall_removes_the_meter() {
    let w = world();
    w.install();
    assert!(w
        .policy
        .try_install(&w.params(99), &w.agent_rule(), &w.account)
        .is_err());
    w.policy.uninstall(&w.agent_rule(), &w.account);
    assert!(w.policy.try_status(&w.account, &1).is_err());
    assert_eq!(w.pay(&w.a, 1), fault(Fault::NotInstalled));
}
