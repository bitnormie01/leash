<!-- demo-script-schema: v2 -->
# Leash — demo script

## 0 — Production card

| field | value |
|---|---|
| Project | Leash |
| Event | Stellar Hacks: Full Orbit |
| Target length | 1:30 |
| Resolution / fps | 1920×1080 @ 30 |
| Voice | Kokoro ONNX · af_heart |
| Music | off |
| Wallet on camera | N/A · read-only |
| Upload target | Local review only |
| Layout | framed · 1360×765 |
| Assembly | compose |
| Schema | v2 |

## 1 — Story & time budget

Prove: The recorded smart account refuses spending beyond a shop limit even with money left.
Money shot: scene S2.

| criterion | weight | seconds |
|---|---|---|
| Working product | 30 | 27 |
| Innovation | 25 | 22.5 |
| Market fit | 25 | 22.5 |
| Code quality | 20 | 18 |

## 2 — Pre-flight — set up before recording

| # | item | how to verify | ✓ |
|---|---|---|---|
| 1 | App running | Hosted build, no local server. Open https://bitnormie01.github.io/leash/ and https://github.com/bitnormie01/leash and verify project headings. | |
| 2 | Demo data | Check the public Testnet example against the README. Confirm shop A cap error follows two paid purchases. | |
| 3 | Wallet state | N/A. Public examples only, no signing or funding. | |
| 4 | Browser hygiene | New headless context at 1360×765, no login, storage state or extensions. | |
| 5 | Desktop hygiene | No desktop capture. Check the viewport for private data and notifications. | |
| 6 | Capture toolchain | See the session card below. Require row 20 before capture. | |
| 7 | Assets | Text title “Leash”, Full Orbit outro and QR for https://github.com/bitnormie01/leash. No logo or music. | |

Session card · 2026-12-24 · Step 2.5. Rows 9, 11, 16 and 19 passed with Node 22.21, npm 10.9, Python 3.13, over 35 GiB free and FFmpeg 8.1.1 with libx264, AAC and subtitles. Rows 5, 6, 8, 10, 12 and 13 are inapplicable for local headless capture with Kokoro. Row 20 deferred until recorder setup.

## 3 — Shot list

| id | title | seconds | visual (route/action/window) | narration cue | driver | wallet verbs | gate assertion | retakes | take |
|---|---|---|---|---|---|---|---|---|---|
| S0 | Leash | 6.3 | showCard title | S0 An agent has… | recorder | — | Project and claim visible | 3 | |
| S1 | Set the allowance | 18.3 | Open the owner console and inspect the allowance controls without creating an account | S1 With Leash, the… | recorder | — | Owner and passkey instructions visible | 3 | |
| S2 | One dollar left | 25.0 | Open README What happened on Testnet and follow the shop A rows | S2 Follow this earlier… | recorder | — | shop A cap error follows two paid purchases | 3 | |
| S3 | A different shop | 19.7 | Trace shop B attempts and the owner revocation link | S3 Now the agent… | recorder | — | Budget failure, final payment and revocation visible | 3 | |
| S4 | Check the evidence | 13.5 | Show the verification command and README limits | S4 Each linked receipt… | recorder | — | Keyless verification instructions visible | 3 | |
| S5 | Try it yourself | 5.3 | showCard outro | S5 Scan the code… | recorder | — | Full Orbit and repository QR visible | 3 | |

## 4 — Narration script

**S0** · words: 13 · planned: 5.4s @ ~2.4 w/s · tone: conversational · gloss: USDC → U S D C
1. An agent has one dollar left, so why does its next purchase fail?

**S1** · words: 38 · planned: 15.8s @ ~2.4 w/s · tone: conversational · gloss: USDC → U S D C
1. With Leash, the owner keeps a passkey and gives the agent a separate key.
2. The owner chooses a budget, an expiry and a list of shops.
3. Each shop gets its own limit.
4. The smart account enforces those choices.

**S2** · words: 52 · planned: 21.7s @ ~2.4 w/s · tone: conversational · gloss: USDC → U S D C
1. Follow this earlier Testnet run, starting with five units of test currency.
2. Shop A receives one for the first purchase and three for the second.
3. The agent tries to spend one more at the same shop.
4. That would fit the total budget, but shop A has reached its cap.
5. The account refuses.

**S3** · words: 41 · planned: 17.1s @ ~2.4 w/s · tone: conversational · gloss: USDC → U S D C
1. Now the agent asks to spend three at shop B.
2. This time the overall budget stops it.
3. A smaller payment for the last unit succeeds.
4. The owner can also revoke the rule, cutting off the agent without changing the owner's key.

**S4** · words: 28 · planned: 11.7s @ ~2.4 w/s · tone: conversational · gloss: USDC → U S D C
1. Each linked receipt lets a reviewer check what settled or failed.
2. The repository includes a verification command that needs no signing key.
3. This is an unaudited Testnet project.

**S5** · words: 11 · planned: 4.6s @ ~2.4 w/s · tone: conversational · gloss: USDC → U S D C
1. Scan the code for the owner console and the payment receipts.

## 5 — Assembly plan

Cut directly from the title through S1, S2, S3 and S4 to the S5 repository card. Use compose with high-contrast sentence captions below the footage and a separate SRT. Music off. Normalize to −14 LUFS with finish.py and export 1080p H.264 to exports/demo-final.mp4 per references/demo-stack.md.

## 6 — QC record

| check | scene(s) | pass/fail | note |
|---|---|---|---|
| money shot visible | | | |
| text legible at 1080p | | | |
| captions present + synced | | | |
| no capture yellow border | | | N/A unless a gfxcapture scene exists |
| no secret / no address that shouldn't be on screen | | | |
| per-scene duration within budget | | | |
| total duration within ±10% | | | |
| audio present, loudness sane | | | |
| pointer visible at every click | | | |
| title and captions clear of the product | | | |
| narration matches the recorded result | | | |
| page errors reviewed (each listed with a verdict) | | | |

## 7 — Publish block

| field | value |
|---|---|
| Upload target + account | Local only, no upload authorized |
| Title | Leash — One dollar left |
| Description | The recorded smart account refuses spending beyond a shop limit even with money left. Try it at https://bitnormie01.github.io/leash/ Source https://github.com/bitnormie01/leash · Public Stellar Testnet examples and prior results; synthetic voice Kokoro af_heart; no sped-up footage. Music attribution is inapplicable. |
| Tags | Stellar, Full Orbit, Testnet, Leash |
| Disclosures | Public Stellar Testnet examples and prior results; synthetic voice Kokoro af_heart; no sped-up footage |
| Visibility | unlisted |
| URL | TBD |
| Verified logged-out | TBD |
| Resolves | submission-draft demo video URL |

## 8 — Status ledger

| date | event | by |
|---|---|---|
| 2026-12-24 | scripted | demo-studio |
