"""Validate sanitized Leash Testnet records locally; no network, signer or provenance checks.

Fields common to all records: kind, provenance (operator-observation or synthetic-fixture),
reviewedAt (timezone-aware RFC 3339), source (public RPC HTTPS URL). Amounts are decimal
strings in token base units; ledger and rule IDs are JSON integers. The tests contain
annotated in-memory examples of each closed schema; never copy a fixture into a release.
Operators must independently inspect these source records and policy configuration. Passing
this tool establishes only structural consistency, not the authenticity of any observation.
"""
import argparse
import base64
import binascii
from datetime import datetime
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit


NETWORK = "stellar:testnet"
USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA"
# "selfhosted" is the x402 flow through a facilitator the operator ran on localhost;
# it must never pass as "hosted", nor the other way round.
KINDS = ("deploy", "direct", "hosted", "selfhosted", "refusal")
COMMON = {"kind", "provenance", "reviewedAt", "source"}
QUOTE = {"network", "token", "payer", "payTo", "amount"}
DEPLOY = {"network", "token", "payer", "accountWasmHash", "globalPolicy", "merchantPolicy",
          "ownerRule", "agentRules"}
LEDGER = {"outcome", "tx", "ledger"}
STATES = {"payerBalance", "payeeBalance", "globalSpent", "merchantSpent"}
VERDICT = "STRUCTURE OK; inspect independent RPC sources"


class SchemaError(ValueError):
    """Only static, public-safe diagnostics may use this type."""


def require(ok, message):
    if not ok:
        raise SchemaError(message)


def fields(obj, keys):
    require(type(obj) is dict and obj.keys() == keys, "unexpected or missing record fields")


def integer(n, low=0, high=2**32-1):
    require(type(n) is int and low <= n <= high, "invalid integer")


def amount(s, *, allow_zero=False):
    require(isinstance(s, str) and re.fullmatch(r"0|[1-9][0-9]{0,38}", s) is not None
            and (allow_zero or s != "0") and int(s) < 2**127, "invalid base-unit amount")


def hash256(s):
    require(isinstance(s, str) and re.fullmatch(r"[0-9a-f]{64}", s) is not None,
            "invalid 32-byte hex hash")


def address(s, allowed):
    # Canonical, unpadded Stellar public StrKey: version, 32 bytes, little-endian CRC16.
    require(isinstance(s, str) and re.fullmatch(r"[A-Z2-7]{56}", s) is not None,
            "invalid public address")
    raw = base64.b32decode(s)
    require(s[0] in allowed and raw[0] == {"C": 16, "G": 48}.get(s[0])
            and int.from_bytes(raw[-2:], "little") == binascii.crc_hqx(raw[:-2], 0),
            "invalid address type or checksum")


def source_host(url):
    # Only sanitized, public HTTPS references; never emit the supplied URL on error.
    require(isinstance(url, str) and url.isascii() and
            re.fullmatch(r"https://[A-Za-z0-9.-]+(?::[0-9]+)?(?:/[A-Za-z0-9._~/-]*)?", url)
            is not None, "expected a sanitized public HTTPS reference")
    parts = urlsplit(url)
    host = parts.hostname
    require(host and all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
                         for label in host.split(".")), "invalid source host")
    if parts.port is not None:
        integer(parts.port, 1, 65535)
    return host


def timestamp(value):
    require(isinstance(value, str) and re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?"
        r"(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])", value) is not None,
        "expected an RFC 3339 review timestamp")
    try:
        datetime.fromisoformat(value)
    except ValueError:
        raise SchemaError("invalid review date") from None


def testnet(obj):
    require(obj["network"] == NETWORK and obj["token"] == USDC, "wrong network or token")
    address(obj["payer"], "C")
    require(obj["payer"] != USDC, "token and payer must differ")


def quote(obj):
    fields(obj, QUOTE)
    testnet(obj)
    address(obj["payTo"], "GC")
    require(obj["payTo"] != obj["payer"], "self-transfer is not a merchant payment")
    amount(obj["amount"])


def matches(expected, observed):
    require(all(expected[k] == observed[k] for k in expected), "independent observation mismatch")


def finalized(obj, outcome):
    require(obj["outcome"] == outcome, "wrong ledger outcome")
    hash256(obj["tx"])
    integer(obj["ledger"], 1)


def deployment_facts(obj):
    testnet(obj)
    hash256(obj["accountWasmHash"])
    stock, merchant = obj["globalPolicy"], obj["merchantPolicy"]
    address(stock, "C")
    address(merchant, "C")
    require(len({stock, merchant, obj["payer"], USDC}) == 4, "contract roles overlap")
    owner, agents = obj["ownerRule"], obj["agentRules"]
    fields(owner, {"id", "scope", "signer"})
    require(type(agents) is list and len(agents) == 1, "expected one agent rule")
    agent = agents[0]
    fields(agent, {"id", "scope", "target", "signer", "policies"})
    for rule in (owner, agent):
        integer(rule["id"])
        address(rule["signer"], "G")
    require(owner["scope"] == "Default" and owner["id"] != agent["id"]
            and owner["signer"] != agent["signer"], "owner and agent need distinct roles")
    require(agent["scope"] == "CallContract" and agent["target"] == USDC
            and agent["policies"] in ([stock, merchant], [merchant, stock]),
            "agent rule must restrict token and require both policies")


def deployment(r):
    fields(r, COMMON | {"expected", "tx", "rpc"})
    expected, rpc = r["expected"], r["rpc"]
    fields(expected, DEPLOY)
    fields(rpc, DEPLOY | LEDGER)
    deployment_facts(expected)
    deployment_facts(rpc)
    matches(expected, rpc)
    finalized(rpc, "SUCCESS")
    require(r["tx"] == rpc["tx"], "deployment transaction mismatch")


def payment(r, kind, rpc_host):
    x402 = {"resource", "facilitator", "prepaymentStatus", "verify", "settle", "paidHttpStatus"}
    fields(r, COMMON | {"quote", "rpc"} | (set() if kind == "direct" else x402))
    quote(r["quote"])
    rpc = r["rpc"]
    fields(rpc, QUOTE | LEDGER)
    matches(r["quote"], rpc)
    finalized(rpc, "SUCCESS")
    if kind == "direct":
        return
    facilitator = source_host(r["facilitator"])
    require(rpc_host not in (facilitator, source_host(r["resource"])),
            "record needs an independent RPC source")
    require((facilitator == "localhost") == (kind == "selfhosted"),
            "facilitator does not match the hosted or self-run claim")
    integer(r["prepaymentStatus"], 402, 402)
    fields(r["verify"], {"valid"})
    fields(r["settle"], {"success", "tx"})
    require(r["verify"]["valid"] is True and r["settle"]["success"] is True
            and r["settle"]["tx"] == rpc["tx"], "verify/settle evidence mismatch")
    integer(r["paidHttpStatus"], 200, 299)


def refusal(r):
    mode = r.get("mode")
    fields(r, COMMON | {"quote", "rpc", "purpose", "mode", "error", "before", "after"}
           | ({"tx", "ledger"} if mode == "ledger" else set()))
    quote(r["quote"])
    require(mode in ("ledger", "simulation"), "unknown refusal observation mode")
    rpc = r["rpc"]
    fields(rpc, QUOTE | {"error", "outcome", "ledger"} | ({"tx"} if mode == "ledger" else set()))
    matches(r["quote"], rpc)
    if mode == "ledger":
        finalized(rpc, "FAILED")
        integer(r["ledger"], 1)
        require(r["tx"] == rpc["tx"] and r["ledger"] == rpc["ledger"],
                "admitted refusal transaction or ledger mismatch")
    else:
        integer(rpc["ledger"], 1)
        require(rpc["outcome"] == "SIMULATION_FAILED", "expected simulation refusal")
    errors = {"unknownMerchant": ("MerchantLimits", "NotAllowed"),
              "merchantCap": ("MerchantLimits", "MerchantCap"),
              "globalBudget": ("SpendingLimit", "SpendingLimitExceeded")}
    require(isinstance(r["purpose"], str) and r["purpose"] in errors, "unknown refusal purpose")
    err = r["error"]
    fields(err, {"policy", "policyType", "code"})
    address(err["policy"], "C")
    require((err["policyType"], err["code"]) == errors[r["purpose"]]
            and err == rpc["error"], "policy diagnostic mismatch")
    for name in ("before", "after"):
        fields(r[name], STATES)
        for value in r[name].values():
            amount(value, allow_zero=True)
    require(r["before"] == r["after"], "balance or spending meter changed on refusal")


def validate_record(record: dict, kind: str) -> None:
    """Raise ValueError unless record conforms to the requested public-facts schema."""
    require(kind in KINDS and type(record) is dict and COMMON <= record.keys()
            and record["kind"] == kind, "missing common fields or wrong evidence kind")
    require(record["provenance"] in ("operator-observation", "synthetic-fixture"),
            "unknown record provenance")
    timestamp(record["reviewedAt"])
    host = source_host(record["source"])
    if kind == "deploy":
        deployment(record)
    elif kind == "refusal":
        refusal(record)
    else:
        payment(record, kind, host)


def object_fields(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "duplicate JSON field")
    return obj


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--kind", required=True, choices=KINDS)
    parser.add_argument("path", type=Path)
    args = parser.parse_args()
    try:
        record = json.loads(args.path.read_text(encoding="utf-8"), object_pairs_hook=object_fields)
        validate_record(record, args.kind)
        require(record["provenance"] == "operator-observation",
                "synthetic fixture cannot satisfy an operator evidence gate")
    except SchemaError as exc:
        print(f"Evidence rejected: {exc}.", file=sys.stderr)
        return 1
    except (ValueError, OSError, RecursionError):
        # Parser and OS errors may contain private input (including a file path).
        print("Invalid or unreadable evidence record.", file=sys.stderr)
        return 1
    print(VERDICT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
