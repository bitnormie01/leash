<!-- demo-script-schema: v2 -->
# Leash — demo script

> Historical production plan recovered 2026-12-23 from an earlier cut, **not** the current released recording at media/leash-demo.mp4 (159.8 s, 1280×720 at 10 fps, H.264/AAC). Earlier local-only / recorded evidence assertions apply only to that earlier cut, not a new production approval. See [current runsheet](../guide/2026-12-23-stellar-hacks-full-orbit-runsheet.md).


## 0 — Production card
| field | value |
|---|---|
| Project | Leash |
| Event | Stellar Hacks: Full Orbit |
| Target length | 3:00 |
| Resolution / fps | 1920×1080 @ 30 |
| Voice | Kokoro ONNX · af_heart · English · 1.0× |
| Music | off |
| Wallet on camera | N/A: keyless in-process demo; no wallet or network transaction |
| Upload target | Private local cut only now; later candidate: GitHub Release, bitnormie01, gated |
| Layout | framed · 1360×765 |
| Assembly | compose |
| Schema | v2 |


## 1 — Story & time budget
Prove: in a genuine local Soroban host test the restricted account pays approved merchant A six token base units, refuses three requests for distinct reasons, and keeps balances and counters unchanged across each refusal.
Money shot: scene S1; S2 immediately supplies the counterexamples. This is the working **local** portion of the [brief](../idea-forge/history/2026-12-17-leash-brief.md), not its parked Testnet milestone.

| criterion | weight | seconds |
|---|---|---|
| Working product | 30 | 54 |
| Innovation | 25 | 45 |
| Market fit | 25 | 45 |
| Code quality | 20 | 36 |

The [event pack](../resources/2026-12-16-stellar-hacks-full-orbit/event.md) uses points out of 100. Working product: S1–S2; innovation: S3–S4; market fit: S0, S5, S8; code quality: S6–S7. Total 180 s. No general novelty, security audit or adoption claim.


## 2 — Pre-flight — set up before recording
| # | item | how to verify | ✓ |
|---|---|---|---|
| 1 | App running — from this clean checkout with locked deps, run `sh scripts/demo.sh > <private-recording-workspace> 2>&1` and retain its actual exit code. For filming, serve a separate allowlisted evidence directory with `python3 -m http.server 4173 --bind 127.0.0.1 --directory <private-recording-workspace>`. | http://127.0.0.1:4173/ must display the current verified command, transcript, status and labeled source excerpts. The viewer is a private recording aid, not a deployed app. Never serve the repository, .git, .env or an arbitrary file path. | ✓ |
| 2 | Demo data — native host creates its own token, payer 100, A cap 6, B cap 8, rolling total 10; no persistent seed. Separate offline HTTP fixture. | On **this take's checkout**, rerun the real command before the take. Require exit 0, all four LOCAL_SOROBAN lines, named passing tests and final OFFLINE_FIXTURE line. If a fact is missing, stop; never supply it from this script. | ✓ |
| 3 | Wallet state — N/A: native host delegates and injected offline signer only. | No extension, burner, external RPC, Testnet accounts or funds. Do not link to an explorer. | ✓ |
| 4 | Browser hygiene — fresh headless context at 1360×765; no login or persistent state. | Block every non-loopback request. Use a separate disposable profile and no shared clipboard. Evidence viewer only. | ✓ |
| 5 | Desktop hygiene — headless only. | No foreground, notifications, shell history, host home, private file paths, keys, headers or signed payloads in frame. Review staged transcript and source selections before capture. | ✓ |
| 6 | Capture toolchain — session card and deferred recorder check. | See [Leash tollgate](../tollgate/2026-12-17-tollgate.md), Episode 6 and the production session's appended card. Hard row 20 clears only after approved scaffold; measure real per-sentence voice before the take. Do not tick from a previous episode. | ✓ |
| 7 | Assets — original text title/outro and real Leash evidence only. No logo, artwork, QR, URL, music or borrowed project media. | Compare titles to S0/S8 and raw excerpts to this checkout. Persist exact source HEAD, command, exit code and SHA-256 of the take's unedited transcript in private build metadata. | ✓ |



## 3 — Shot list
| id | title | seconds | visual (route/action/window) | narration cue | driver | wallet verbs | gate assertion | retakes | take |
|---|---|---|---|---|---|---|---|---|---|
| S0 | Who decides where an agent can spend? | 8 | showCard title — “Leash” / “Who sets the spending rules?” / “Local account test” | S0 “Give an agent…” | recorder | N/A | Title and local qualifier legible; no wallet or chain indicator. | 1 | 1 |
| S1 | Six units reach the approved merchant | 27 | / → select Allowed; frame the original LOCAL_SOROBAN result beside the matching source assertions for 94 and 6. Select “See source” using the pointer. | S1 “Here is the…” | recorder | N/A | Exact stdout line shows A 6, payer −6 and merchant +6; accompanying source is the identified local_demo_cases function from this checkout. Evidence label stays visible. | 3 | 1 |
| S2 | Three refusals, three different reasons | 27 | / → Refusals; select each of the three untouched output lines. Keep all visible when the last one is selected. Keep the allowed line above them. | S2 “Now look at…” | recorder | N/A | Three distinct genuine lines: unknown / unchanged; A 1 / MerchantCap / unchanged; B 5 / SpendingLimitExceeded / unchanged. Source compares pre/post state before emitting the summary. | 3 | 1 |
| S3 | Four fits both limits | 23 | / → Limits; highlight the real fixture configuration, the B +4 call and its following balances and stock-counter assertions. Keep local source label and exact path visible. | S3 “Why did B…” | recorder | N/A | Source shows fresh(10,[6,8]), pay_ok(1,4), balances [90,6,4,0] and cached total 10; four_verdicts passed in the same captured run. Never invent a fifth output line. | 3 | 1 |
| S4 | A rolling window, not a midnight reset | 22 | / → Window; show the source-bound 17_279 and 17_280 checks in composed_window_boundaries and its genuine passing test line, zoomed to fit. | S4 “The budget does…” | recorder | N/A | Selected source shows the preceding ledger, boundary and surviving later debit; captured stdout names the passing composed_window_boundaries test. Not elapsed real time. | 3 | 1 |
| S5 | Buying access without handing over the wallet | 28 | / → Scope; pair the actual README “What it does” excerpt with the passing account-scope test and the source paths for owner/agent rules. Mark the API example as an example, not another executed purchase. | S5 “Imagine paying for…” | recorder | N/A | README excerpt is byte-derived; agent_rule_is_not_a_management_or_other_token_rule passed; matching scoped assertions show other-token transfer and policy removal refused. | 3 | 1 |
| S6 | The HTTP payment path is a separate fixture | 22 | / → HTTP fixture; show the real passing offline bridge test and exact OFFLINE_FIXTURE closing line. Highlight the verified source sequence in stellar-bridge.test.mjs, without displaying payload data. | S6 “The HTTP payment…” | recorder | N/A | Actual pass + explicit final offline label both present; same test asserts challenge, payload, retry, verify, settle, content. Fixture label persists, browser never contacts a facilitator. | 3 | 1 |
| S7 | Rerun it; distinguish a test from a receipt | 14 | / → Reproduce; show the exact judge command, captured process exit status, and real Rust, JavaScript and Python summaries from that invocation. Never synthesize a terminal prompt. | S7 “After setup, one…” | recorder | N/A | Exit status 0 and original summaries: 4 composed, 10 JavaScript, 7 proof tests. Final evidence label visible; no credentials, live receipt or fabricated transaction ID. | 3 | 1 |
| S8 | Where the evidence stops | 9 | showCard outro — “Local policy proven” / “Testnet and hosted settlement not verified” / “Rerun: sh scripts/demo.sh”. No URL or QR. | S8 “Leash shows who…” | recorder | N/A | Both boundaries and the local command legible; no public link, payment claim or invitation to request access. | 1 | 1 |

Treat the viewer as a read-only lens on **an actual completed run**, not a simulated terminal or transaction UI. Label native scenes “Local Soroban test” and fixture scenes “Offline HTTP fixture”; every source panel names its checked-in path. Pin the original stdout/stderr in private build storage, bind excerpts to the actual run, HTML-escape them, and render the matching source from the same clean revision. Product surfaces: `contracts/merchant-policy/tests/{composed.rs,support/mod.rs}`, `payments/stellar-bridge.test.mjs`, `scripts/demo.sh`, and `README.md`. No replayed typewriter, manufactured receipts or hand-entered terminal output. If assertions fail, retake within budget or mark BLOCKED; never patch the displayed answer.



## 4 — Narration script
**S0** · words: 18 · planned: 7.5s @ ~2.4 w/s · tone: direct · gloss: Leash → leash
1. Give an agent a spending budget, not a blank check.
2. Watch who decides whether a purchase goes through.

**S1** · words: 55 · planned: 22.9s @ ~2.4 w/s · tone: concrete · gloss: Soroban → SOH-roh-bahn
1. Here is the first purchase, captured from a local Soroban run.
2. The agent asks its account to send six token units to merchant A.
3. The payer loses six, and the approved merchant gains six.
4. The test reads both balances from the token contract.
5. Those numbers are local test units, not dollars or a network payment.

**S2** · words: 55 · planned: 22.9s @ ~2.4 w/s · tone: clear contrasts · gloss: MerchantCap → merchant cap
1. Now look at the requests the same account refused.
2. An unlisted merchant cannot receive even one unit.
3. Another unit for merchant A fails because A already got its full six.
4. Merchant B is approved, but five would exceed the shared budget of ten.
5. Each refusal leaves token balances and spending counters exactly where they were.

**S3** · words: 48 · planned: 20.0s @ ~2.4 w/s · tone: explain the contrast · gloss: Leash → leash
1. Why did B fail when its own cap was eight?
2. The agent has four units left across all merchants combined.
3. In the same test, sending B exactly four works.
4. The account now has ninety, A has six, and B has four.
5. Both limits must allow the same transfer.

**S4** · words: 46 · planned: 19.2s @ ~2.4 w/s · tone: measured · gloss: ledger → LEJ-er
1. The budget does not reset at midnight.
2. It looks back over a rolling window counted in Stellar ledgers.
3. The test advances the local ledger clock to the exact boundary.
4. One debit drops out, while a later debit still counts.
5. That matters when purchases land close together.

**S5** · words: 63 · planned: 26.2s @ ~2.4 w/s · tone: address the owner · gloss: API → A P I
1. Imagine paying for a data feed that your agent checks throughout the day.
2. You might trust the feed without trusting every new address the agent sees.
3. Here the owner chooses recipients and limits before the agent starts shopping.
4. The agent can request a purchase, but cannot rewrite its own policy.
5. This separate test checks that it cannot switch tokens or remove the restriction.

**S6** · words: 47 · planned: 19.6s @ ~2.4 w/s · tone: literal · gloss: x402 → ex four oh two
1. The HTTP payment test asks a different question.
2. Can the client handle a price challenge and make one paid retry?
3. Here the signer and facilitator are test doubles.
4. The merchant releases content only after successful verification and settlement responses in that fixture.
5. No hosted payment was made.

**S7** · words: 29 · planned: 12.1s @ ~2.4 w/s · tone: inviting · gloss: Soroban → SOH-roh-bahn
1. After setup, one command repeats the run offline.
2. It checks the account, the payment fixture, and the receipt validator.
3. A passing validator test is not a receipt from Stellar.

**S8** · words: 20 · planned: 8.3s @ ~2.4 w/s · tone: plain · gloss: Testnet → test net
1. Leash shows who can spend, where, and how much in this local test.
2. Testnet deployment and hosted settlement remain unverified.


## 5 — Assembly plan
Order: S0 (title) → S1 → S2 → S3 → S4 → S5 → S6 → S7 → S8 (outro). Hard cuts; no speed changes or artificial typing. Use high-contrast sentence-timed captions in the reserved lower frame, SRT alongside; keep source, outcomes and evidence labels above them. Music off. Render with compose, then finish.py to −14 LUFS; export 1080p H.264 to `exports/demo-final.mp4`. Mechanics and pins: kit `references/demo-stack.md`.

Production: stage code and assets before recording. Use measured voice lengths and the kit gate (no override); scroll only to preselected source windows, with at most one brief pointer glide at a time. Check the **raw take's** actual scene clocks and final duration against the approved 180 s before final encoding. A take that runs long must be retimed/re-recorded, not simply sped up or frozen. Review all end states, every failed take and page error; independently check frames **and** audio against §4 before any publication decision.


## 6 — QC record
| check | scene(s) | pass/fail | note |
|---|---|---|---|
| money shot visible | S1–S2 | PASS | Decoded frame + source: A 6, payer −6, merchant +6, then three specific unchanged-state refusals. |
| text legible at 1080p | S0–S8 | PASS | Read the actual end states and 27 decoded QC frames; source excerpts and labels remain inside the product region. |
| captions present + synced | S0–S8 | PASS | 37 exact sentences in burned captions and SRT. All 37 actual AAC cue windows match source voice envelopes (minimum correlation .978, maximum offset .130s, presentation-time seeks). Raw PCM without PTS overstated end delay at .280s; see QC note. |
| no capture yellow border | all | N/A | Headless browser, no native capture. |
| no secret / no address that shouldn't be on screen | S0–S8 | PASS | Checked 27 decoded frames + nine end states against the two-file allowlist. Only short source/log digests, relative source paths and labeled excerpts shown. |
| per-scene duration within budget | S0–S8 | PASS | Kept times 8.13 / 27.25 / 27.80 / 23.55 / 22.33 / 28.23 / 22.36 / 14.35 / 9.67 seconds; maximum overhead 0.81s, no fast motion or editorial speedup. |
| total duration within ±10% | all | PASS | 183.946s measured on the finalized MP4 vs 180s target (+2.2%). |
| audio present, loudness sane | S0–S8 | PASS | Actual mono AAC 48 kHz; integrated −14.7 LUFS, true peak −1.0 dBFS, no music. Synthetic af_heart, no human listening claimed. |
| pointer visible at every click | S1–S7 | PASS | Real mouse overlay before each interactive click, with bounded 4–7 step glides and visible press. All nine real end states and 27 sampled frames checked; pointer present on selected panels; no click on bookend cards. |
| title and captions clear of the product | all | PASS | Title and captions occupy the outer frame; no overlap with source or verdicts. |
| narration matches the recorded result | all | PASS | Exact SRT matches all 37 approved sentences; decoded AAC envelope matches every actual corresponding generated clip. Read transcript/frames against the claims; no Testnet transfer or hosted payment. |
| page errors reviewed (each listed with a verdict) | all | PASS | Recording reports 0 page errors, 0 blocked scenes and 0 failed takes. Before any take the missing cache-stamp attempt failed; verified remedy in runsheet. |


## 7 — Publish block
| field | value |
|---|---|
| Upload target + account | Private local media now; future GitHub Release on bitnormie01/leash as bitnormie01 only after separate closing checks |
| Title | Leash: six units allowed, three requests refused |
| Description | See an agent pay an approved merchant in a local Soroban test, then see three requests refused. The separate x402 handshake uses offline fixtures, not a hosted payment. Sample token units; synthetic Kokoro af_heart English voice. No sped-up footage. Music attribution: none (no music). |
| Tags | Stellar, Soroban, smart accounts, merchant limits, x402, local demo |
| Disclosures | local sample accounts and token base units; genuine in-process Soroban host run with test-only delegate consent; x402 is an offline fixture; no verified Testnet deployment, transfer or hosted settlement; synthetic voice: Kokoro af_heart; sped-up footage: none |
| Visibility | Private working media; no upload, public link or entry approved by this call sheet |
| URL | TBD |
| Verified logged-out | TBD |
| Resolves | submission-draft demo video URL |


## 8 — Status ledger
| date | event | by |
|---|---|---|
| 2026-12-21 | scripted | demo-studio |
| 2026-12-21 | approved | Delegated lead after the hub verified private main 280a3a96243a686cde9e47407b8ef268dee773a0. Exact reviewed call sheet SHA-256 7d7a56e7f8ae2cd01df6c3a06935bf1f18b43e022277d548380bde760e1d8be1, v2 validation and 180.0s estimate. Approved nine scenes: first balance proof at 0:08; 54/45/45/36 judging allocation; real local output and separate offline fixture, no live payment; narrative, source-only visuals, caption/voice and private release copy match contract 3/5/8/9/10/12/14. This does not approve a final cut or publication. |
| 2026-12-21 | pre-flight verified | Fresh clean product clone 0ed8d60, command exit 0, complete original transcript SHA-256 1837c1bf5a60d74e6e60782366b4574b4ee56950939b8d7296264af3a3598c5b. Seven source-bound loopback views passed layout and content checks; row 20 and isolated privacy checks passed. |
| 2026-12-21 | rehearsed (silent preview) | Eight-second real-pointer capture measured 8.866s including startup; actual nine end-state images and rendered QC samples reviewed. |
| 2026-12-21 | recorded (9/9 scenes) | Each on first take. Raw duration 184.766s; finalization 4.3s. No blocked scenes, failed takes or page errors. |
| 2026-12-21 | narrated (kokoro-onnx full, af_heart) | 37 true clips, 1.0×. Kit measured 180.155s effective plan, against 180s target (allowance 5.4s); no override. |
| 2026-12-21 | assembled | 9 continuous real kept takes, 37 sentence captions; 183.80s scene timeline. |
| 2026-12-21 | finished (I=-14.7 LUFS) | Final H.264 1920×1080/30, mono 48 kHz AAC; true peak −1.0 dBFS. FFprobe container duration 183.946s. No music. |
| 2026-12-21 | QC passed | Lead compared the exact final export, nine end-state images, 27 decoded frame samples, source-bound results and AAC speech alignment. Subject to separate delegated independent review; nothing published. |
| 2026-12-21 | delegated-review passed | Independent final-file frame/OCR, ASR, PTS-sync and loudness review passed for this private cut; lead checked the exact MP4 digest and [review](2026-12-21-independent-review.md). Early refusal highlighting and long reading holds disclosed. No human listening, release, public URL or submission. |
