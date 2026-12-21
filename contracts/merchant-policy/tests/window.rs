use merchant_policy::{fits, live_at};

#[test]
fn window_excludes_cutoff_and_future_ledgers() {
    assert!(live_at(100, 17_379));
    assert!(!live_at(100, 17_380));
    assert!(!live_at(100, 17_381));
    assert!(!live_at(110, 100));
}

#[test]
fn budget_requires_positive_amount_and_never_overflows() {
    assert!(fits(10, 4, 6));
    assert!(!fits(10, 4, 7));
    assert!(!fits(10, 0, 0));
    assert!(!fits(10, 0, -1));
    assert!(!fits(10, -1, 1));
    assert!(!fits(i128::MAX, i128::MAX, 1));
}
