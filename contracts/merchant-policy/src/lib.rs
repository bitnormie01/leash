#![cfg_attr(target_family = "wasm", no_std)]

// Include the SDK runtime and metadata in the release scaffold.
#[cfg(target_family = "wasm")]
extern crate soroban_sdk as _;

/// Whether a debit is in the rolling 17,280-ledger window ending at `now`.
pub fn live_at(debit: u32, now: u32) -> bool {
    debit <= now && debit > now.saturating_sub(17_280)
}

/// Whether adding a positive debit keeps a valid running total at or below the limit.
pub fn fits(limit: i128, spent: i128, amount: i128) -> bool {
    amount > 0 && spent >= 0 && spent.checked_add(amount).is_some_and(|total| total <= limit)
}
