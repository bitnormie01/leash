//! Native host-only composition fixtures. Only the leaf delegate's consent is a
//! fixture. SAC, rule validation, signer dispatch and both policy implementations
//! execute via their actual host entrypoints.
use merchant_policy::policy::{Fault, MerchantLimits, MerchantLimitsClient, MerchantParams};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface}, contract, contractimpl, crypto::Hash, map,
    symbol_short, testutils::{Address as _, EnvTestConfig, Ledger}, token, vec,
    xdr::{ContractEventBody, Hash as XdrHash, HashIdPreimage, HashIdPreimageSorobanAuthorization,
          InvokeContractArgs, Limits, ScAddress, ScError, ScVal, SorobanAddressCredentials,
          SorobanAuthorizationEntry, SorobanAuthorizedFunction, SorobanAuthorizedInvocation,
          SorobanCredentials, WriteXdr},
    Address, Bytes, Env, Error, IntoVal, Map, String, Symbol, TryFromVal, Val, Vec,
};
use stellar_accounts::{
    policies::{spending_limit::{self, SpendingLimitAccountParams, SpendingLimitData, SpendingLimitError}, Policy},
    smart_account::{add_context_rule, do_check_auth, AuthDigestPreimage, AuthPayload, ContextRule,
                    ContextRuleType, Signer, SmartAccount, SmartAccountError},
};

const L: u32 = 100;
const PERIOD: u32 = 17_280;
const OWNER_RULE: u32 = 0;
const AGENT_RULE: u32 = 1;
const FUNDS: i128 = 100;

mod account {
    use soroban_sdk::{vec, BytesN};
    use super::*;
    #[contract]
    pub struct Account;

    #[contractimpl]
    impl Account {
        pub fn __constructor(e: &Env, owner: Address, agent: Address, token: Address, policies: Map<Address, Val>) {
            add_context_rule(e, &ContextRuleType::Default, &String::from_str(e,"owner"), None,
                &vec![e, Signer::Delegated(owner)], &Map::new(e));
            add_context_rule(e, &ContextRuleType::CallContract(token), &String::from_str(e,"agent"), None,
                &vec![e, Signer::Delegated(agent)], &policies);
        }
    }

    #[contractimpl]
    impl CustomAccountInterface for Account {
        type Error = SmartAccountError;
        type Signature = AuthPayload;
        fn __check_auth(e: Env, payload: Hash<32>, signatures: AuthPayload, contexts: Vec<Context>) -> Result<(), Self::Error> {
            do_check_auth(&e, &payload, &signatures, &contexts)
        }
    }

    #[contractimpl(contracttrait)]
    impl SmartAccount for Account {}
}

mod stock {
    use super::*;
    #[contract]
    pub struct Stock;

    #[contractimpl]
    impl Policy for Stock {
        type AccountParams = SpendingLimitAccountParams;
        fn install(e: &Env, params: SpendingLimitAccountParams, rule: ContextRule, account: Address) {
            spending_limit::install(e, &params, &rule, &account)
        }
        fn enforce(e: &Env, context: Context, signers: Vec<Signer>, rule: ContextRule, account: Address) {
            spending_limit::enforce(e, &context, &signers, &rule, &account)
        }
        fn uninstall(e: &Env, rule: ContextRule, account: Address) {
            spending_limit::uninstall(e, &rule, &account)
        }
    }

    #[contractimpl]
    impl Stock {
        pub fn history(e: &Env, id: u32, account: Address) -> SpendingLimitData {
            spending_limit::get_spending_limit_data(e, id, &account)
        }
    }
}

mod delegate {
    use super::*;
    #[contract]
    pub struct Leaf;

    // Replaces only the off-host owner/agent's consent with a distinct in-host
    // address. Count successful calls so a missing signer dispatch can't pass.
    #[contractimpl]
    impl CustomAccountInterface for Leaf {
        type Error = SmartAccountError;
        type Signature = Val;
        fn __check_auth(e: Env, _payload: Hash<32>, _signature: Val, _contexts: Vec<Context>) -> Result<(), Self::Error> {
            let k = symbol_short!("count");
            let n: u32 = e.storage().instance().get(&k).unwrap_or(0);
            e.storage().instance().set(&k, &(n+1));
            Ok(())
        }
    }

    #[contractimpl]
    impl Leaf {
        pub fn count(e: &Env) -> u32 { e.storage().instance().get(&symbol_short!("count")).unwrap_or(0) }
    }
}

fn scval<T: IntoVal<Env, Val>>(e: &Env, t: T) -> ScVal {
    ScVal::try_from_val(e, &t.into_val(e)).unwrap()
}
fn invocation(e: &Env, contract: &Address, name: &str, args: &Vec<Val>) -> SorobanAuthorizedInvocation {
    let args: std::vec::Vec<_> = args.iter().map(|v| scval(e,v)).collect();
    SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: contract.into(), function_name: name.try_into().unwrap(), args: args.try_into().unwrap(),
        }), sub_invocations: Default::default(),
    }
}
fn entry(address: &Address, nonce: i64, until: u32, signature: ScVal, root_invocation: SorobanAuthorizedInvocation) -> SorobanAuthorizationEntry {
    SorobanAuthorizationEntry {
        credentials: SorobanCredentials::Address(SorobanAddressCredentials {
            address: address.into(), nonce, signature_expiration_ledger: until, signature
        }),
        root_invocation,
    }
}

/// Adapted from the released stellar-accounts 0.8.0 delegated signer fixture.
/// Each invocation is bound to its real args, fresh nonce, expiration and rule.
/// No keys, external signer, wallet, network, or blanket authorization.
fn set_entries(e: &Env, account: &Address, signer: &Address, id: u32, nonce: i64, root: SorobanAuthorizedInvocation) {
    let until = e.ledger().sequence() + 10;
    let tx = HashIdPreimage::SorobanAuthorization(HashIdPreimageSorobanAuthorization {
        network_id: XdrHash(e.ledger().get().network_id), nonce,
        signature_expiration_ledger: until, invocation: root.clone(),
    });
    let payload = e.crypto().sha256(&Bytes::from_slice(e, &tx.to_xdr(Limits::none()).unwrap())).to_bytes();
    let ids = vec![e,id];
    let preimage = AuthDigestPreimage { account: account.clone(), signature_payload: payload, context_rule_ids: ids.clone() };
    let auth = AuthPayload { signers: map![e,(Signer::Delegated(signer.clone()), Bytes::new(e))], context_rule_ids: ids };
    e.set_auths(&[
        entry(account,nonce,until,scval(e,auth),root),
        entry(signer,nonce+1,until,ScVal::Void,invocation(e,account,"__check_auth",&(preimage,).into_val(e))),
    ]);
}

#[derive(Debug, PartialEq)]
pub struct State {
    // payer, merchant A, merchant B, unlisted recipient
    pub balances: [i128;4],
    pub merchants: [(i128,i128);2],
    pub stock: SpendingLimitData,
}

pub struct Harness {
    e: Env, account: Address, agent: Address, owner: Address, stock: Address, merchant: Address,
    token: Address, other: Address, recipients: [Address;3], nonce: i64,
}

impl Harness {
    pub fn fresh(global: i128, caps: [i128;2]) -> Self {
        let mut e = Env::default();
        e.set_config(EnvTestConfig { capture_snapshot_at_drop: false });
        e.ledger().set_sequence_number(L);
        e.ledger().set_max_entry_ttl(1_000_000);
        e.ledger().set_min_persistent_entry_ttl(100_000);
        let owner = e.register(delegate::Leaf, ());
        let agent = e.register(delegate::Leaf, ());
        let issuer = e.register(delegate::Leaf, ());
        let token = e.register_stellar_asset_contract_v2(issuer.clone()).address();
        let other = e.register_stellar_asset_contract_v2(issuer.clone()).address();
        let recipients = std::array::from_fn(|_| Address::generate(&e));
        let stock = e.register(stock::Stock, ());
        let merchant = e.register(MerchantLimits, ());
        let mut policies: Map<Address,Val> = Map::new(&e);
        policies.set(stock.clone(),SpendingLimitAccountParams {spending_limit:global,period_ledgers:PERIOD}.into_val(&e));
        policies.set(merchant.clone(),MerchantParams {merchants:vec![&e,(recipients[0].clone(),caps[0]),(recipients[1].clone(),caps[1])]}.into_val(&e));
        let account = e.register(account::Account, (&owner, &agent, &token, &policies));
        // Seed both real SACs so insufficient balance cannot explain other-token denial.
        for (nonce, sac) in [(1, &token),(2, &other)] {
            let root = invocation(&e,sac,"mint",&(&account,FUNDS).into_val(&e));
            e.set_auths(&[entry(&issuer,nonce,L+10,ScVal::Void,root)]);
            token::StellarAssetClient::new(&e,sac).mint(&account,&FUNDS);
        }
        let h = Self { e,account,agent,owner,stock,merchant,token,other,recipients,nonce:10 };
        let client = h.account_client();
        assert_eq!(client.get_context_rules_count(),2);
        let owner = client.get_context_rule(&OWNER_RULE);
        assert_ne!(h.owner,h.agent);
        assert_eq!(owner.context_type, ContextRuleType::Default);
        assert_eq!(owner.signers,vec![&h.e,Signer::Delegated(h.owner.clone())]);
        assert!(owner.policies.is_empty());
        let agent = client.get_context_rule(&AGENT_RULE);
        assert_eq!(agent.context_type,ContextRuleType::CallContract(h.token.clone()));
        assert_eq!(agent.signers,vec![&h.e,Signer::Delegated(h.agent.clone())]);
        assert_eq!(agent.policies.len(),2);
        assert!(agent.policies.contains(&h.stock) && agent.policies.contains(&h.merchant));
        let s=h.state();
        assert_eq!(s.balances,[FUNDS,0,0,0]);
        assert_eq!(s.merchants,[(caps[0],0),(caps[1],0)]);
        assert_eq!((s.stock.spending_limit,s.stock.period_ledgers,s.stock.cached_total_spent),(global,PERIOD,0));
        assert!(s.stock.spending_history.is_empty());
        h
    }

    fn account_client(&self) -> account::AccountClient<'_> {account::AccountClient::new(&self.e,&self.account)}
    fn balances(&self, token: &Address) -> [i128;4] {
        let c=token::TokenClient::new(&self.e,token);
        [c.balance(&self.account),c.balance(&self.recipients[0]),c.balance(&self.recipients[1]),c.balance(&self.recipients[2])]
    }
    pub fn state(&self) -> State {
        let c=MerchantLimitsClient::new(&self.e,&self.merchant);
        State {balances:self.balances(&self.token), merchants:std::array::from_fn(|i| c.snapshot(&self.account,&AGENT_RULE,&self.recipients[i])),
            stock:stock::StockClient::new(&self.e,&self.stock).history(&AGENT_RULE,&self.account)}
    }
    pub fn at(&self, offset:u32) {self.e.ledger().set_sequence_number(L+offset)}
    fn call(&mut self, contract: &Address, name:&str,args:Vec<Val>,rule:u32) -> Result<(),Error> {
        self.nonce += 2;
        set_entries(&self.e,&self.account,&self.agent,rule,self.nonce,invocation(&self.e,contract,name,&args));
        match self.e.try_invoke_contract::<(),Error>(contract,&Symbol::new(&self.e,name),args) {
            Ok(Ok(()))=>Ok(()), Err(Ok(e))=>Err(e), other=>panic!("unexpected host return: {other:?}"),
        }
    }

    fn transfer_args(&self,to:usize,n:i128)->Vec<Val>{(&self.account,&self.recipients[to],n).into_val(&self.e)}
    fn signer_calls(&self)->u32 {delegate::LeafClient::new(&self.e,&self.agent).count()}
    pub fn pay_ok(&mut self,to:usize,n:i128) {
        let mut expected=self.balances(&self.token);
        expected[0]-=n; expected[to+1]+=n;
        let count=self.signer_calls();
        self.call(&self.token.clone(),"transfer",self.transfer_args(to,n),AGENT_RULE).unwrap();
        assert_eq!(self.signer_calls(),count+1);
        assert_eq!(self.balances(&self.token),expected);
    }

    // The outer token returns an auth error. Check the failed contract's own
    // typed error topic, not a matching integer or a generic top-level refusal.
    fn denied(&mut self, target:&Address,name:&str,args:Vec<Val>,rule:u32,origin:&Address,code:u32) {
        let before=self.e.host().get_diagnostic_events().unwrap().0.len();
        self.call(target,name,args,rule).expect_err("operation must be refused");
        let events=self.e.host().get_diagnostic_events().unwrap().0;
        let ScAddress::Contract(id)=ScAddress::from(origin) else { panic!("expected contract address") };
        let topics=[ScVal::Symbol("error".try_into().unwrap()),ScVal::Error(ScError::Contract(code))];
        assert!(events[before..].iter().any(|event| {
            let ContractEventBody::V0(body)=&event.event.body;
            event.failed_call && event.event.contract_id.as_ref()==Some(&id) && body.topics.as_slice()==topics
        }), "missing current contract diagnostic {code}: {:?}", &events[before..]);
    }

    fn pay_denied(&mut self,to:usize,n:i128,global:bool,code:u32) {
        let before=self.state();
        let origin=if global {self.stock.clone()} else {self.merchant.clone()};
        self.denied(&self.token.clone(),"transfer",self.transfer_args(to,n),AGENT_RULE,&origin,code);
        assert_eq!(self.state(),before);
    }
    pub fn global_denied(&mut self,to:usize,n:i128) {
        self.pay_denied(to,n,true,SpendingLimitError::SpendingLimitExceeded as u32)
    }
    pub fn merchant_denied(&mut self,to:usize,n:i128,reason:Fault) {
        self.pay_denied(to,n,false,reason as u32)
    }

    pub fn assert_scope(&mut self) {
        let config=self.account_client().get_context_rule(&AGENT_RULE);
        let before=self.state();
        let other=self.balances(&self.other);
        assert_eq!(other,[FUNDS,0,0,0]);
        let account=self.account.clone();
        let reason=SmartAccountError::UnvalidatedContext as u32;
        self.denied(&self.other.clone(),"transfer",self.transfer_args(0,1),AGENT_RULE,&account,reason);
        assert_eq!(self.balances(&self.other),other);
        assert_eq!(self.state(),before);
        let pid=self.account_client().get_policy_id(&self.merchant);
        for rule in [AGENT_RULE,OWNER_RULE] {
            self.denied(&account,"remove_policy",(AGENT_RULE,pid).into_val(&self.e),rule,&account,reason);
            assert_eq!(self.account_client().get_context_rule(&AGENT_RULE),config);
            assert_eq!(self.state(),before);
        }
        self.pay_ok(0,1);
    }
}

pub fn local_demo_cases() -> [&'static str;4] {
    let mut h=Harness::fresh(10,[6,8]);
    h.pay_ok(0,6);
    let s=h.state();
    assert_eq!(s.balances,[94,6,0,0]);
    assert_eq!(s.merchants,[(6,6),(8,0)]);
    assert_eq!(s.stock.cached_total_spent,6);
    assert_eq!(s.stock.spending_history.len(),1);
    h.global_denied(1,5);
    h.merchant_denied(0,1,Fault::MerchantCap);
    h.merchant_denied(2,1,Fault::NotAllowed);
    h.pay_ok(1,4);
    let s=h.state();
    assert_eq!(s.balances,[90,6,4,0]);
    assert_eq!(s.merchants,[(6,6),(8,4)]);
    assert_eq!(s.stock.cached_total_spent,10);
    assert_eq!(s.stock.spending_history.len(),2);
    ["LOCAL_SOROBAN allowed A 6 | payer balance -6 | merchant balance +6",
     "LOCAL_SOROBAN denied unknown | unchanged",
     "LOCAL_SOROBAN denied A 1: MerchantCap | unchanged",
     "LOCAL_SOROBAN denied B 5: SpendingLimitExceeded | unchanged"]
}
