"""Synthetic parser fixtures only. No keys, network observations or real receipts."""
import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from tools.proof import validate_record

# Fixed arbitrary public identifier vectors; no keypair was generated.
PAYER = "CAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQC526"
PAYEE = "GABAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEJXA"
GLOBAL = "CABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGCK3"
MERCHANT = "CACAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAINCW"
OWNER = "GACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKG7N"
AGENT = "GADAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDANWXK"
USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA"


def fixture(kind, mode="simulation", purpose="unknownMerchant"):
    meta = dict(kind=kind, provenance="synthetic-fixture", source="https://rpc.invalid",
                reviewedAt="2026-12-21T10:00:00Z")
    quote = dict(network="stellar:testnet", payer=PAYER, token=USDC, payTo=PAYEE, amount="60000000")
    finalized = dict(tx="1" * 64, ledger=1234, outcome="SUCCESS")
    if kind == "deploy":
        facts = dict(network=quote["network"], payer=PAYER, token=USDC,
                     globalPolicy=GLOBAL, merchantPolicy=MERCHANT, accountWasmHash="2" * 64,
                     ownerRule=dict(id=0, signer=OWNER, scope="Default"),
                     agentRules=[dict(id=1, signer=AGENT, scope="CallContract", target=USDC,
                                      policies=[GLOBAL, MERCHANT])])
        return dict(**meta, expected=facts, tx=finalized["tx"],
                    rpc={**copy.deepcopy(facts), **finalized})
    if kind == "refusal":
        quote["amount"] = "50000000" if purpose == "globalBudget" else "10000000"
        error = dict(policy=MERCHANT, policyType="MerchantLimits",
                     code="MerchantCap" if purpose == "merchantCap" else "NotAllowed")
        if purpose == "globalBudget":
            error = dict(policy=GLOBAL, policyType="SpendingLimit", code="SpendingLimitExceeded")
        state = dict(payerBalance="990000000", payeeBalance="100000000",
                     globalSpent="60000000", merchantSpent="0")
        observation = dict(**quote, error=error.copy(), ledger=1234)
        if mode == "ledger":
            observation.update(outcome="FAILED", tx=finalized["tx"])
        else:
            observation.update(outcome="SIMULATION_FAILED")
        return dict(**meta, purpose=purpose, mode=mode, quote=quote, error=error,
                    before=state.copy(), after=state.copy(), rpc=observation,
                    **({"tx": observation["tx"], "ledger": observation["ledger"]} if mode == "ledger" else {}))
    r = dict(**meta, quote=quote, rpc={**quote, **finalized})
    if kind in ("hosted", "selfhosted"):
        facilitator = "https://localhost:8444" if kind == "selfhosted" else "https://facilitator.invalid"
        r.update(resource="https://merchant.invalid/report", facilitator=facilitator,
                 prepaymentStatus=402, verify=dict(valid=True), settle=dict(success=True, tx=finalized["tx"]),
                 paidHttpStatus=200)
    return r


class TestProof(unittest.TestCase):
    def bad(self, r, kind=None):
        with self.assertRaises(ValueError):
            validate_record(r, kind or r["kind"])

    def test_all_supported_shapes(self):
        for kind in ("deploy", "direct", "hosted", "selfhosted"):
            self.assertIsNone(validate_record(fixture(kind), kind))
        for mode in ("simulation", "ledger"):
            for purpose in ("unknownMerchant", "merchantCap", "globalBudget"):
                self.assertIsNone(validate_record(fixture("refusal", mode, purpose), "refusal"))

    def test_incomplete_or_mismatched_receipts(self):
        for key in ("network", "token", "payer", "payTo", "amount", "tx", "ledger", "outcome"):
            with self.subTest(missing=key):
                r = fixture("hosted")
                del r["rpc"][key]
                self.bad(r)
        for key, val in dict(payer=GLOBAL, payTo=AGENT, amount="50000000", outcome="PENDING",
                             ledger=True, token=MERCHANT, network="stellar:mainnet").items():
            with self.subTest(changed=key):
                r = fixture("direct")
                r["rpc"][key] = val
                self.bad(r)
        r = fixture("hosted")
        r["settle"]["tx"] = "f" * 64
        self.bad(r)
        r = fixture("hosted")
        r["kind"] = "direct"
        self.bad(r, "hosted")
        self.bad(r, "direct")
        self.bad(fixture("direct"), "hosted")

    def test_self_run_never_passes_as_hosted(self):
        for kind, other in (("hosted", "selfhosted"), ("selfhosted", "hosted")):
            r = fixture(kind)
            r["kind"] = other
            self.bad(r, other)

    def test_hosted_http_and_facilitator(self):
        for key, value in (("verify", {"valid": 1}), ("settle", {"success": False, "tx": "1"*64}),
                           ("prepaymentStatus", 200), ("paidHttpStatus", 302), ("resource", ""),
                           ("facilitator", "https://bad.invalid/?access_key=redacted"),
                           ("source", "https://facilitator.invalid/rpc")):
            with self.subTest(key=key):
                r = fixture("hosted")
                r[key] = value
                self.bad(r)

    def test_value_types_checksums_and_closed_keys(self):
        for key, value in (("amount", "01"), ("amount", 1), ("amount", "-1"), ("amount", "0"),
                           ("amount", str(2**127)), ("payer", OWNER), ("payTo", PAYEE[:-1] + "B"),
                           ("token", MERCHANT), ("network", "stellar:mainnet")):
            with self.subTest(field=key, value=value):
                r = fixture("direct")
                r["rpc"][key] = r["quote"][key] = value
                self.bad(r)
        for key, value in (("tx", "z"*64), ("ledger", 0), ("outcome", "FAILED")):
            r = fixture("direct")
            r["rpc"][key] = value
            self.bad(r)
        for loc in ((), ("rpc",), ("quote",), ("verify",), ("settle",)):
            r = fixture("hosted")
            obj = r if not loc else r[loc[0]]
            obj["rawEnvelope"] = "not accepted"
            self.bad(r)
        r = fixture("hosted")
        del r["reviewedAt"]
        self.bad(r)
        for key, val in (("reviewedAt", "not a date"), ("source", ""), ("kind", "other")):
            r = fixture("direct")
            r[key] = val
            self.bad(r)

    def test_deploy_must_match_scopes_and_hash(self):
        for key, val in (("accountWasmHash", "9"*64), ("tx", "3"*64), ("merchantPolicy", PAYER)):
            r = fixture("deploy")
            r["rpc"][key] = val
            self.bad(r)
        for mutate in (lambda f: f["agentRules"].append(f["agentRules"][0]),
                       lambda f: f["agentRules"][0].update(scope="Default"),
                       lambda f: f["agentRules"][0].update(signer=OWNER),
                       lambda f: f["agentRules"][0].update(id=0),
                       lambda f: f["agentRules"][0].update(target=PAYER),
                       lambda f: f["agentRules"][0].update(policies=[MERCHANT, MERCHANT]),
                       lambda f: f.update(merchantPolicy=GLOBAL)):
            r = fixture("deploy")
            for k in ("expected", "rpc"):
                mutate(r[k])
            self.bad(r)

    def test_refusals_require_policy_and_unchanged_balances_and_meters(self):
        for key in ("payerBalance", "payeeBalance", "globalSpent", "merchantSpent"):
            r = fixture("refusal")
            r["after"][key] = "1"
            self.bad(r)
        r = fixture("refusal", mode="ledger")
        r["rpc"]["error"]["policy"] = GLOBAL
        self.bad(r)
        r = fixture("refusal", purpose="globalBudget")
        r["rpc"]["error"]["code"] = r["error"]["code"] = "NotAllowed"
        self.bad(r)
        r = fixture("refusal")
        r["mode"] = "ledger"
        self.bad(r)
        r = fixture("refusal", mode="ledger")
        del r["rpc"]["tx"]
        self.bad(r)
        for k, value in (("tx", "4"*64), ("ledger", 1235)):
            r = fixture("refusal", mode="ledger")
            r["rpc"][k] = value
            self.bad(r)
        r = fixture("refusal", mode="ledger")
        r["rpc"]["outcome"] = "SUCCESS"
        self.bad(r)
        r = fixture("refusal")
        r["rpc"]["tx"] = "3"*64
        self.bad(r)

    def test_cli_distinguishes_structure_from_provenance(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "fixture.json"
            r = fixture("hosted")
            path.write_text(json.dumps(r))
            cmd = [sys.executable, "tools/proof.py", "--kind", "hosted", str(path)]
            result = subprocess.run(cmd, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("synthetic", result.stderr.lower())
            # Exercise the structural success message only, NOT a real receipt.
            r.update(provenance="operator-observation", source="https://rpc.example.org",
                     facilitator="https://facilitator.example.org", resource="https://merchant.example.org/report")
            path.write_text(json.dumps(r))
            result = subprocess.run(cmd, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout.strip(), "STRUCTURE OK; inspect independent RPC sources")
            path.write_text('{"kind":"direct",' + json.dumps(r)[1:])
            self.assertNotEqual(subprocess.run(cmd, capture_output=True).returncode, 0)
