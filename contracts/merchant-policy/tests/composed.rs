mod support;

#[test]
fn four_verdicts() {
    for outcome in support::local_demo_cases() {
        println!("{}", outcome);
    }
}

#[test]
fn agent_rule_is_not_a_management_or_other_token_rule() {
    support::Harness::fresh(10, [6,8]).assert_scope();
}

#[test]
fn composed_window_boundaries() {
    use merchant_policy::policy::Fault;
    // Two independent fixtures: exactly one cap binds in each. The second
    // debit is one ledger later, so expiration cannot reset the entire window.
    for (global,merchant) in [(6,50),(50,6)] {
        let mut h = support::Harness::fresh(global,[merchant,50]);
        h.pay_ok(0,4);
        h.at(1);
        h.pay_ok(0,2);
        h.at(17_279);
        if global==6 { h.global_denied(0,1); } else { h.merchant_denied(0,1,Fault::MerchantCap); }
        assert_eq!(h.state().merchants[0],(merchant,6));
        for (elapsed,live,new,balances,rows) in [
            (17_280,2,4,[90,10,0,0],[(101,2),(17_380,4)]),
            (17_281,4,2,[88,12,0,0],[(17_380,4),(17_381,2)]),
        ] {
            h.at(elapsed);
            assert_eq!(h.state().merchants[0],(merchant,live));
            h.pay_ok(0,new);
            let state=h.state();
            assert_eq!(state.balances,balances);
            assert_eq!(state.merchants,[(merchant,6),(50,0)]);
            // Stock evicts stale history on successful enforce, not on read.
            assert_eq!(state.stock.cached_total_spent,6);
            let actual: Vec<_> = state.stock.spending_history.iter().map(|s| (s.ledger_sequence,s.amount)).collect();
            assert_eq!(actual,rows);
        }
    }
}

#[test]
fn full_merchant_history_cannot_displace_a_live_debit() {
    use merchant_policy::policy::Fault;
    let mut h=support::Harness::fresh(100,[100,100]);
    for _ in 0..32 {h.pay_ok(0,1);}
    h.merchant_denied(0,1,Fault::HistoryFull);
    let s=h.state();
    assert_eq!(s.balances,[68,32,0,0]);
    assert_eq!(s.stock.spending_history.len(),32);
    assert_eq!(s.stock.cached_total_spent,32);
    assert_eq!(s.merchants[0],(100,32));
    h.at(17_280);
    h.pay_ok(0,1);
    let s=h.state();
    assert_eq!(s.balances,[67,33,0,0]);
    assert_eq!(s.merchants[0],(100,1));
    assert_eq!(s.stock.spending_history.len(),1);
    assert_eq!(s.stock.cached_total_spent,1);
}
