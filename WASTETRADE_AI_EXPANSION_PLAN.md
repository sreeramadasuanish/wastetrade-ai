# WasteTrade AI — AI expansion architecture and implementation plan

**Status — AI1 through AI6 complete locally with simulated providers.** [WasteTrade-AI-Architecture.md](WasteTrade-AI-Architecture.md) records implemented contracts. All eight features passed local verification. Live provider and deployment validation are outstanding.

## 1. Delivery sequence

Deliver each feature through React, Spring Boot and any necessary persistence together. Each paired stage has two independently usable controls, two acceptance checks and an integration check. Complete both before closing that stage. The feature numbers refer to the original request.

| Order | Stage and user outcome | Feature coverage | Technical prerequisites |
|---|---|---|---|
| AI1 | Read and listen in a preferred language | F1 multilingual descriptions, F4 text to speech | E7 application, current Mayura and AI error handling |
| AI2 | Find eligible stock and understand the dashboard | F2 intelligent search, F3 dashboard insights | AI1 request controls, existing inventory queries and dashboard calculations |
| AI3 | Check material consistency and prepare drafts from PDFs | F6 consistency checker, F5 document creation | AI1 provider controls, AI2 typed result validation, current editors |
| AI4 | Review a negotiation and prepare proposed terms | F7 negotiation assistant | AI1–AI2 authorization, facts and formatting, current trade services. AI3 is independent of trade eligibility |
| AI5 | Ask questions and navigate by voice | F8 conversational voice assistant | Verified AI1–AI4 capabilities, secure session transport and authorized tools |
| AI6 | Verify all eight features as one application | F1–F8 and affected existing workflows | Five functional stages with evidence, release gates still in force |

AI1 pairs the same content and language choice with speech. AI2 shares a structured 105B client while keeping the two data sources separate. AI3 introduces the form checker before applying it to document rows. The trade and voice stages remain separate because they cross different authorization and transaction boundaries. AI6 verifies interactions and resolves defects. There is no standalone infrastructure stage.

**Progress and approvals**

| Stage | Authorization | Implementation | Local acceptance | Provider evidence | Independent review | Evidence / blocker |
|---|---|---|---|---|---|---|
| AI1 | Authorized | Complete | Locally verified | Loopback only | Focused review passed after fixes | §5. Both switches default off. Live speaker, language quality and quotas pending |
| AI2 | Authorized | Complete | Locally verified | Loopback only | Focused review passed after fixes | §6. Both switches default off. Live interpretation, ranking and hosting checks pending |
| AI3 | Authorized | Complete | Locally verified | Loopback only | Focused review passed after fixes | §7. Both switches default off. Real document use, retention, provider access and hosting checks pending |
| AI4 | Authorized | Complete | Locally verified | Loopback only | Focused review passed after fixes | §8. Default off pending authorized model evaluation and hosting checks |
| AI5 | Authorized | Complete locally | Locally verified | Loopback only | Focused review passed after fixes | §9. Default off. Workspace, cost, retention, live provider and hosting approval pending |
| AI6 | Authorized | Complete locally | Locally verified | Loopback only | Focused review passed after fix | §10. Release gates in §11 remain open |

For each authorized stage, record the revision, changed paths, decisions, commands, fixture IDs, pass/fail/skip counts, defects and focused reruns here. Record independent verification separately from implementation. Use **Blocked** for incomplete integration and **Locally verified** only after every local exit check passes. Keep mock, approved live-provider and deployment results separate. Never turn missing access into a pass. At a verified handoff update only the corresponding implemented sections of the existing architecture, including actual flags, limitations and contracts. Stop for authorization of the next stage.

## 2. Current application and proposed extension

The existing application is a React 19 and TypeScript SPA with Vite, React Router, Tailwind and Axios, backed by Java 21, Spring Boot MVC, Spring Security, JPA, PostgreSQL and Flyway. Vercel serves the SPA and the intended Render service runs the Dockerized API. Local verification does not establish hosted readiness. In this document frontend paths start at `frontend/src/` and Java paths at `src/main/java/com/example/SARVAM_AI_HACK/`.

- Existing AI routes under `/api/v1/ai` include POST `/transcribe`, `/translate`, `/draft` and `/explain`. AI1 through AI5 add GET `/capabilities` and the operations in §§5–9. Keep the existing clients, response shapes, cancellation and manual prompts working. The explanation route rechecks deterministic facts after the model call.
- The six trading tables are businesses, users, listings, requirements, offers and deals. V1 defines them, V2 adds listing revision, V3 adds inclusive business dates and V4 adds temporary document jobs and receipts. Preserve existing rows, foreign keys and migration checksums.
- Marketplace eligibility, matching, availability, offers, fulfillment and dashboard counts belong to domain services. Existing JWT authentication reloads active users and business membership. A role or business supplied in a prompt conveys no authority.
- `AppShell`, `AuthContext`, `services/api.ts`, `live.ts`, `calendarActivity.ts`, `readQueue.ts` and `viewLifecycle.ts` already handle session state, scoped updates and stale reads. Keep D8 and calendar evaluation settings unchanged. Existing image storage is private and has its own lifecycle.

### Proposed request flow

```mermaid
flowchart TD
  UI[Existing screens and optional AI controls] -->|JWT and typed requests| API[Spring controllers]
  API --> Auth[Current user and resource authorization]
  Auth --> Facts[Domain services and bounded read projections]
  Facts --> PG[(PostgreSQL)]
  Facts --> AI[Minimal facts or untrusted user input]
  AI --> Provider[Server-side Sarvam clients]
  Provider --> Check[Validate output and recheck access and freshness]
  Check --> Review[Preview, listen or edit]
  Review -->|Explicit user action only| Existing[Existing queries, forms and trade endpoints]
  Existing --> Rules[Validation, locks and transactions]
  Rules --> PG
  Rules -->|After commit| Events[Existing scoped live hints]
  Events --> UI
  UI -->|Explicit voice session| Gateway[Authenticated voice gateway]
  Gateway -->|Read tools and draft previews| Auth
```

A provider response can propose typed data or select verified facts. It cannot execute repository queries, supply permissions or trigger a transaction. The only new writes needed for the assistants themselves are operational state where specified. AI-generated text, audio and completion events are not trading records.

## 3. Sarvam capability and contract register

These are documented capabilities and planning choices. No account, credit balance, model quality, billing, live latency or entitlement was checked. Eight requested integration areas share infrastructure. [Token Factory](https://docs.sarvam.ai/api/token-factory) serves 105B and Prism as well as other models. It is a model platform, not an additional model ID.

| Area | Existing or proposed contract | Boundary and decision |
|---|---|---|
| [Saaras](https://docs.sarvam.ai/api/getting-started/models) | Existing `saaras:v4`, multipart POST `/speech-to-text`, transcript and detected language | Keep reviewed transcription, existing supported audio types and 5 MiB limit. Reuse for explicit draft dictation. A separate hosted voice session need not transcribe the same audio twice |
| [Mayura](https://docs.sarvam.ai/api/api-guides-tutorials/models/mayura) | Existing `mayura:v1`, POST `/translate`, input text and source/target language codes, translated text | 1,000 characters per call. English to or from ten supported Indian languages. Support source detection where applicable. Never assume direct translation between every pair |
| [Sarvam 105B](https://docs.sarvam.ai/api/token-factory/models/sarvam-105b) | Existing `sarvam-105b`, POST `/v2/chat/completions`, messages and bounded output. Parse assistant content | Reuse for filter interpretation and insight selection. Validate the response locally even when structured output is available |
| [Bulbul](https://docs.sarvam.ai/api-reference/text-to-speech/convert) | Proposed POST `/text-to-speech` with text, target language, model and speaker. Decode base64 audio from `audios` on the server | Prefer [bulbul:v4-flash](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul) with a supported speaker. REST input up to 2,500 characters. Validate audio type, size and ordering |
| [Document AI Extract](https://docs.sarvam.ai/api-reference/doc-ai/job/extract) | Multipart POST `/doc-ai/v1/job/extract` with PDF and schema. Use the returned job ID with [status and results](https://docs.sarvam.ai/doc-ai/getting-started/concepts) | Use [array schemas](https://docs.sarvam.ai/doc-ai/extract/schema-design) for line items. Check plan-specific page limits and [retention](https://docs.sarvam.ai/doc-ai/api/document-intelligence/languages-formats-limits). Published capabilities report eight days. Confirm the applicable terms before sending documents |
| [Prism](https://docs.sarvam.ai/api/token-factory/models/sarvam-prism) | `sarvam-prism`, POST `/v2/systemone`, state plus named typed questions. Parse decisions, probabilities and confidence | Bounded choices with an insufficient-information option. Limit input below the documented 32,768 tokens per question. Generate explanations from known decision codes |
| [Token Factory chat](https://docs.sarvam.ai/api/token-factory/chat-completions) | AI4 uses a separately configurable model on `/v2/chat/completions`. Candidate `sarvam-105b-conversations` for dialogue, compare with existing `sarvam-105b` for numerical reasoning | Confirm the chosen ID, supported structured response mode, privacy, latency, cost and performance on negotiation examples before adoption. Do not change the global chat default |
| [Voice Agents](https://docs.sarvam.ai/voice-agents/deploy/deploy-with-code) | Configured agent and real-time WebSocket session. [Web SDK](https://docs.sarvam.ai/voice-agents/deploy/sdks/web) documents browser audio. [API tools](https://docs.sarvam.ai/voice-agents/build/tools/https-tool) support controlled requests | Confirm the workspace, supported languages, tool signals, authentication and session lifecycle. Use a server proxy. Do not infer that a browser SDK example safely hides a permanent key |

Use the existing `SARVAM_API_KEY` server binding and [documented authentication](https://docs.sarvam.ai/api-reference/authentication) for supported calls. Retain the subscription-key header, particularly for Document AI. Never forward a WasteTrade bearer token to Sarvam. Validate Voice Agents credentials separately. Recheck only changing contracts when implementing each stage. Any live provider smoke test needs explicit approval, a cost ceiling and synthetic or approved material.

## 4. Common requirements for every stage

**Application integration**

1. Implement the control, typed service call, controller, DTO validation, authorized data read, provider adapter, response validation and recovery in the same stage. Extend `ai/AiService.java`, `ai/SarvamClient.java`, `ai/SarvamProperties.java`, `controller/AiController.java`, `dto/ai/`, `services/aiService.ts` and `types/ai.ts` where suitable. Give long-running jobs and voice sessions their own handlers. Avoid a generic prompt or unrestricted tool endpoint.
2. All proposed REST paths below are relative to `/api/v1`. Use additive contracts, UUID references, decimal strings, INR, existing enum values and ISO dates in Asia/Kolkata. Distinguish an unknown field from zero or an explicit clear. Return only the signed-in user's authorized projection. Do not expose database keys for third-party jobs, provider responses or secrets.
3. Read facts in short transactions. Release locks and connections before network calls. Revalidate ownership, status, dates and the relevant revision or facts before returning sensitive results, applying previews or submitting normal writes. Discard revoked or stale results. Existing action APIs still perform their own checks.
4. No assistant may publish, accept, counter, reject, withdraw, cancel or complete a trade, adjust inventory or override a restriction. Existing forms retain explicit confirmation, validation and conflict handling. Never trust AI-computed stock, quantities, amounts, deadlines or match scores.

**Session, UX and live changes**

- Reuse existing Button, FormField, InlineAlert, ConfirmDialog, cards, FilterBar and accessible progress patterns. One contextual action per purpose. Keep normal controls usable at phone, tablet and desktop widths. No floating panel may mask trade controls. Support keyboard operation, readable labels, non-color cues, polite status announcements and focus return.
- Show idle, processing, partial, empty, successful, outdated and failed states as appropriate. Cancel stops local work and suppresses late results. Explain when upstream execution may continue. Retain original data, manual entry, selection, route, pagination, scroll, focus and open valid dialogs. Never reload a page for an AI result.
- Adapt existing abort signals, view guards and read queues. Key in-flight results by session, business, resource version, operation, locale and input fingerprint. Coalesce identical reads and suppress superseded responses. Clear transient caches, audio, polling and conversations on logout, account change, disablement or expiry. Never share private results between businesses or persist prompts in browser storage.
- Use existing scoped listing, requirement, trade, business and calendar hints to invalidate dependent previews. On wake, reconnect or fallback, reconcile through the normal authorized reads. In modes without live evaluation recheck on explicit use. No paid AI regeneration on render, hints, heartbeat, polling or tab focus. No new public event carrying private content.

**Provider safety, operations and deployment**

- Bind new settings through server configuration in `src/main/resources/application.properties` and the corresponding properties classes. Proposed switches `AI_DESCRIPTIONS_ENABLED`, `AI_SPEECH_ENABLED`, `AI_SEARCH_ENABLED`, `AI_INSIGHTS_ENABLED`, `AI_CHECK_ENABLED`, `AI_DOCUMENTS_ENABLED`, `AI_NEGOTIATION_ENABLED` and `AI_VOICE_ENABLED` default off. Expose supported non-secret capabilities via authenticated GET `/ai/capabilities`. A disabled expansion feature must not disable the current AI panel.
- Use server-enforced request, concurrent job, token, character, page and voice-minute budgets as appropriate. Set caps before enabling each product. Start with explicit actions and bounded inputs. Record operation, duration, sanitized failure class and usage. Do not log raw prompts, PDFs, audio, transcripts, credentials, private budgets or signed URLs.
- Separate system instructions from quoted, untrusted descriptions, search text, documents, history and speech. Allowlist fields, operations and result codes. Validate sizes, syntax, ranges, language and relationships. Reject injected commands, arbitrary URLs, raw HTML, SQL or invented facts. Use safe plain text rendering.
- Keep the current 5 s connect, 45 s provider read and 50 s frontend AI timeout as the initial synchronous baseline. Use bounded short requests for job status and separate voice idle/maximum durations. Map errors to the existing API envelope. Distinguish invalid input, denied access, stale state, rate limiting, unavailable service, malformed output and timeout. Provider authentication failures must not sign the user out. Honor retry delays. Automatically retry only safe bounded reads. Do not replay uncertain paid submissions or writes.
- Keep Vercel as the SPA host and Render as the API boundary. Reuse `VITE_API_BASE_URL`, exact allowed origins and HTTPS. No provider secrets in Vite configuration. Validate hosting limits and feature-off behavior in every stage. Add no always-on background service, public file store or new deployment platform by default.
- Use a forward-only Flyway migration only where persistence is justified. Check the current latest version before assigning a number. Do not edit V1–V3. Roll back functionality by disabling its switch while preserving records and compatibility.

**Stage exit rule.** For each stage exercise positive, denied, stale, malformed, timeout, cancellation and provider-off paths with controlled fixtures. Run affected Maven tests and packaging, frontend typecheck and build, and targeted integrated Chrome checks on isolated PostgreSQL. Test migrations on clean and populated copies when changed. Obtain a focused independent check of the high-risk path. Fix confirmed defects, rerun affected cases and record any unverified external behavior. These rules and the specific exits below both apply.

## 5. AI1 — Multilingual descriptions and speech

**Outcome and dependencies.** From an existing listing or requirement, read the original, switch to a supported translation and listen to the selected text. Implement shared request controls first, then F1 Mayura and F4 Bulbul. Reuse existing Saaras transcription separately. Do not require a microphone for playback.

**F1 — Description workflow**

- Extend `pages/MarketplacePage.tsx`, `components/MaterialCard.tsx`, `pages/ListingDetailPage.tsx`, `MyListingsPage.tsx` and `MyRequirementsPage.tsx` with a shared description control. Offer preferred language in ProfilePage and a contextual override. Keep a clear Show Original action. If a description is absent, show an empty state with no paid call.
- Current `ListingSummary` has an ID and updatedAt but no description. Fetch the authorized listing detail lazily on expansion through listingService rather than downloading every description or translating the whole grid. RequirementResponse already has description. Keep the original unchanged. Reuse the existing POST `/ai/translate` for user-entered content.
- Proposed POST `/ai/descriptions/translate` accepts resource kind, ID, expected version and target locale. Use ListingService or RequirementService to load the precise permitted text. Return translated text, detected source, target and source version. Enforce public availability for outside-business reads and owner-only requirements. Recheck the resource after conversion.
- Respect the existing language allowlist. Prefer supported direct pairs. For an unsupported Indian-language pair offer a clearly identified, opt-in English intermediate translation only if both legs are supported and within budget. Preserve original units and numeric facts. Split long text at safe boundaries and cap the total. Never present a partial translation as complete.

**F4 — Playback workflow**

- Add a reusable player to those description controls, `MatchCard.tsx`, `MatchesPage.tsx`, `OfferHistoryPage.tsx` and relevant DealDetailPage terms. Provide Listen, pause, resume, stop, replay and retry. One active player per session surface. Stop and release object URLs on navigation, supersession or cancellation. Text remains accessible.
- Proposed POST `/ai/speech` takes a typed source reference, locale and version. Derive the script from permitted text, reviewed match facts or the exact authorized negotiation revision. For a displayed explanation use a short-lived, user-bound result reference or regenerate the same verified fact ordering without another model call. Reject arbitrary third-party references. Never send a review token or private budget as speech content.
- Validate speaker and language, reuse a matching translation when appropriate, chunk safely and return validated audio with the correct content type and private no-store policy. Speak quantities, currency, units, grades and dates from deterministic formatting. Invalidate old audio when source terms change. No autoplay, overlapping sound or permanent audio archive.

**Data and configuration.** Default to a session preference with the account locale selected by the user. If cross-device preference is approved, add a nullable preferred-language code to users through the next migration, extend User/UserResponse/UserUpdate and GET/PUT `/users/me`, and handle unset legacy rows. No translations in source description columns. Configure proposed `SARVAM_TTS_MODEL` and `SARVAM_TTS_SPEAKER` server-side alongside AI1 switches.

**Exit checks**

- F1 passes on owner and eligible third-party listings and private requirements. Original text survives language changes, unsupported pairs, missing text, segmentation and failures. Editing or removing a listing while translating cannot reveal stale content. No per-card burst on page load.
- F4 plays a translated description, verified explanation and authorized terms. Verify keyboard and mobile controls, rapid switching, cancellation, bad audio, limited service and expiry. A foreign thread is denied before synthesis. The original transcript, translation, draft and explain routes still work.
- Verify the two controls use the same selected language and current source without duplicate calls. No pagination, image or draft regression.

### AI1 implementation and evidence

- Working tree based on `6d6dd58`. Session preference only, no migration. Added `ReadingContext`, `ReadingControls` and `readingService` through AppShell, Profile, MaterialCard, MatchCard, listing detail, owner listings, requirements, offer history and deal detail. Updated the API client. Added ReadingController, ReadingRequest, ReadingService, ReadingSettings and SpeechAudio. Extended AiService, SarvamClient and application.properties. See architecture §§6, 12 and 15 for contracts, defaults and limits.
- `mvn -o package` in the isolated AI1 build passed with 70 tests, 0 failures/errors and 0 skipped, including ReadingServiceTest. Executable JAR started on isolated PostgreSQL 18. `npm --prefix frontend run typecheck`, `npm --prefix frontend run build` and `node tests/readQueue.mjs` passed. Vite reported the main chunk above 500 kB.
- `node tests/stage1.mjs --ai1` with `tests/ai1.mjs`, run by `--only` group against the packaged candidate. Five groups passed, none failed or skipped on the final scoped runs. All provider responses were local fixtures, including silent WAV audio.

| Group | Fixture ledger | Verified |
|---|---|---|
| api | wt_33b984b6117a4218aa226f8bcf9d4337 | Authorization, stale and concurrent changes, language bridge, numeric preservation, long text and audio, translation reuse, malformed output, throttling, upstream denial, timeout and existing transcription, draft and translation |
| descriptions | wt_17d723e239c94f9c9772b0ea2bea0cbb | Phone, tablet and desktop, keyboard, session preference, lazy reads, owner and outside business, private and empty descriptions, original, cancel, retry, playback, live edits and loss of access |
| trade | wt_2a7f6973beef4a338bce3abe98732622 | Match explanation without a second chat call, foreign and stale revision denial, one player, mobile confirmation, reservations, multilingual deal and live cancellation |
| off | wt_8c5e37940e28445185a00aed6ce639b0 | Per-business cap, JWT expiry, independent switches and manual fallback |
| page | wt_5683740faa444072b8b0178fb6032cf0 | Second page, unsaved search, stable image with no extra download and playback cleanup on navigation |

The focused independent source review identified expired translation recovery, account scoping of preferences and bounded speech response reads. All three fixes passed re-review. Integration runs also corrected optional bridge input, timestamp precision on fresh publications and playback cleanup when listing access changes. Live account access, voice suitability, language accuracy, hosting limits and billable usage remain unverified. Existing release gates remain in force.

## 6. AI2 — Intelligent marketplace search and dashboard insights

**Outcome and dependencies.** Reuse AI1 controls and `sarvam-105b` with separate, typed search and insight responses. Share validation utilities, never the business context between the two operations.

**F2 — Search workflow**

- Add a natural-language option alongside manual search in MarketplacePage and FilterBar. Show interpreted filter chips, uncertainties, edit, apply and reset. Preserve manual filters unless the user explicitly changes them. Do not charge on every keystroke.
- Proposed POST `/ai/marketplace/interpret` takes bounded query text, locale and allowed current filter context. Return proposed filter changes, recognized terms, unsupported constraints and clarification requests. Only accept `MarketplaceQuery` fields supported by `InventoryQuery`. Map material to q, location to city, category, grade or minimum grade, unit, min/max quantity and price, supported date windows and approved sorts. Do not allow private scopes, status overrides, arbitrary SQL or model-selected pages.
- For “at least 500 kg of Grade A copper in Pune, up to ₹450/kg”, preview copper, Pune, KG, minimum 500, quality A and maximum 450. Ask about missing units or ambiguous ranges. Do not promise radius search from city text. Interpret relative dates against the server business day only when calendar evaluation is available.
- Apply through the existing URL query and `services/marketplaceService.ts` GET `/marketplace`. Reset to page zero only for a changed applied query. Keep sorting, Back, paging and the manual search path. MarketplaceService still enforces availability, eligibility, filters and counts. The model returns no listing records.

**F3 — Insights workflow**

- Add Generate AI Insights to `pages/DashboardPage.tsx` for each perspective, using `services/dashboardService.ts` and `types/dashboard.ts`. Keep current metric cards visible. Show a timestamp, short fact-backed explanations, suggested next steps and existing filtered destination links. An empty business gets a deterministic empty state.
- Proposed POST `/ai/dashboard/insights` accepts perspective and locale. DashboardService builds a bounded snapshot for the authenticated business. Use shared ListingAvailability, RequirementDemand, MatchingService, OfferService and repository aggregates for per-unit available and reserved totals, upcoming starts and deadlines, outstanding demand, distinct matches, actionable received negotiations and deal status counts. Count the entire authorized set. Existing recent cards are samples and cannot supply these totals.
- Extend projections only for missing facts. Keep the current GET `/dashboard` compatible. Derive time windows from the same business day and application date rules. Do not invent deadline facts when dates are disabled. Never total incompatible units.
- Send minimized facts with opaque labels. Ask the model to prioritize fact IDs and permitted action codes. Render numeric text and links on the server or frontend from the snapshot using approved explanations. Reject unknown facts, invented values, unsupported predictions and external links. Return as-of time, snapshot version and validated insight items. Mark stale after a relevant committed change or day rollover and let the user regenerate.

**Data and configuration.** No schema change expected. Reuse the chat model binding, separate AI2 switches and per-operation token/result caps. Keep queries read-only. No embeddings, vector store or automatic insight scheduler.

**Exit checks**

- F2 produces the same eligible IDs, order and totals as the equivalent manual filters, including empty, paginated, ambiguous, expired, paused, removed and zero-available cases. Reject hostile filter output. Changing filters while interpreting must win over a late answer.
- F3 matches dashboard, destination and SQL totals for both roles, including more than 50 matches, reservations, mixed units, partial fulfillment and cancellation. Inject fabricated statistics and verify they cannot render. Prove isolation across businesses.
- A live listing change refreshes existing search results and marks affected insights stale without new AI calls. Provider outages leave manual search and dashboards operational.

### AI2 implementation and evidence

- Working tree based on `6d6dd58`. Discovery.tsx integrates through FilterBar and DashboardPage. Updated ReadingContext, readingService, marketplaceService, dashboardService and dashboard types. Added Discovery DTOs, DiscoveryService and DashboardFacts. Extended ReadingController, ReadingService, DashboardService, DashboardResponse, DealRepository and application.properties. No migration. See architecture §§6, 12 and 15 for contracts, limits and switches.
- `mvn -o package` in target/ai2-build passed with 70 tests, 0 failures/errors and 0 skipped. Frontend `npm run typecheck` and `npm run build` passed after correcting the shared capability type. Vite warned about a 596 kB main chunk.
- `node tests/stage1.mjs --ai2` with tests/ai2.mjs exercised the packaged backend, isolated PostgreSQL 18, a controlled business clock, Chrome and a loopback chat fixture. Four groups passed across the initial and focused runs, 0 unresolved failures, 0 skipped. No live provider calls.

| Group | Fixture ledger | Verified |
|---|---|---|
| errors, search | wt_17b87fb387dd4470966a9abfdbe579c0 | Invalid input, hostile output, ambiguity, calendar filters, timeout, empty results, manual parity across 53 eligible IDs in order, unavailable stock exclusions, preview, filter dialog, Back, paging, cancellation, late replies and live changes without another AI call |
| dashboard | wt_ebe0cf1ec08444d38d4d7166dc5964b1 | Supplier and buyer facts, mixed units, SQL reservation totals, filtered destinations, 52 distinct matches, partial demand and cancellation, business isolation, fabricated output rejection, stale requests, live changes, day rollover, mobile and desktop recovery |
| off | wt_9cdcf3efaee44c2bb345c709fdf5e1c5 | Disabled AI2 routes, continued AI1 capability discovery and manual access |

The initial dashboard assertion used the SPA route as an API path. The focused rerun checked GET /matches/eligible and the separate /matches?scope=all link. Independent source review found a missing reservation unit in the deal link and an invalid sort that could bypass rejection during unit clarification. Both passed re-review and regression cases. Live Sarvam quality, account limits, hosted performance and prior rollout gates remain outstanding.

## 7. AI3 — Consistency checking and document-based creation

**Outcome and dependencies.** Reuse AI1 request controls, AI2 typed response validation and the current editors. Implement F6 first, then F5, then exercise their combined workflow. PDF processing must never be required to use the checker.

**F6 — Consistency workflow**

- Add an optional Check consistency action beside the material, category and description fields of `ListingFormPage.tsx` and `RequirementFormPage.tsx`. Include manual entries, existing edits, AI drafts and selected PDF rows. Show the field pair, a plain-language reason and a suggested review action. Dismiss or explicitly apply an allowed change to the local form only.
- Proposed POST `/ai/consistency` takes target type, limited draft fields, optional owned record ID and input fingerprint. If persisted data is referenced, verify ownership and permitted editing. Keep unsaved content in the request. Send Prism named choices for category compatibility and description agreement. Include unknown and insufficient-evidence outcomes. Omitted optional text stays optional.
- Return per-field result codes, valid provider confidence when supplied, suggestion and fingerprint. Discard results if the inputs change. Explain confidence as model judgment. No physical grade certification, mandatory threshold, automatic category reassignment, publication veto or matching change. Respect locked fields after negotiations.

**F5 — PDF workflow**

1. Offer Create from Document at both creation entry points and inside the existing creation experience. Select listing or requirement, disclose provider handling and limits, and request explicit upload. Support a single PDF containing multiple lines. Keep manual creation immediately available.
2. Proposed authenticated multipart POST `/ai/documents` accepts PDF, target type and client request ID. Return 202 with an application job ID and state. Validate length, PDF signature, parseability, pages, password protection and resource ceilings. Use a maintained bounded parser. Reject unsupported or unsafe content before sending. Start with a proposed 5 MiB app limit under the existing 6 MB file and 7 MB request ceilings. Cap pages and rows below approved provider limits. Do not relax image/audio limits or put PDFs in the listing image store.
3. A dedicated document service submits a server-owned array schema to Extract. Restrict fields to material, category, quantity, unit, price or demand range, grade or minimum quality, description, location and relevant start/end dates. Treat document instructions as untrusted data. Keep source page and confidence where available. No inference of missing quantities, dates or prices. Flag ambiguous currency, units and date formats for review. Avoid a second LLM pass when extraction suffices.
4. GET `/ai/documents/{jobId}` returns scoped progress and validated candidate rows when ready. Check the initiating user and business on every read. Use bounded status polling with backoff, pause hidden tabs and resume safely. DELETE on that application job abandons work locally and schedules cleanup. Never promise provider cancellation or immediate provider deletion without a supported contract.
5. Show row-level warnings, source evidence, selection and editable previews. Allow a user-requested consistency check for selected rows with an explicit cost bound. Reuse form and DTO validation for dates, units, decimal precision, required fields and linked constraints. Separate extracted values from normal form defaults. Require confirmation of any default, especially a missing start date. Preserve user corrections if other rows fail.
6. Save only reviewed selected rows as drafts through existing ListingService or RequirementService creation logic. Proposed POST `/ai/documents/{jobId}/drafts` takes selected row keys, edited payloads and a confirmation request ID. Return per-row successes with internal draft IDs and validation failures. Make accepted rows replay-safe and retry only failed rows. Use ordinary creation authorization, per-row transactions and existing after-commit events. No offer, inventory reservation, publication or hidden auto-save. Open saved drafts in the ordinary editors.

**Data and configuration.** F6 needs no table. F5 needs job ownership, recovery and duplicate protection. Prefer one forward migration for short-lived `ai_document_jobs` with UUID, business/user FKs, request ID, target, provider reference, state, version, expiry and timestamps, plus minimal row receipts keyed uniquely by job and row with the created draft reference. Enforce unique submit keys within owner scope. Keep receipts and draft creation atomic. Avoid cascading deletes into trade records or preventing existing draft deletion. Retain only explicit result metadata for the approved retry lifetime. Reuse provider results when available. Do not retain raw PDFs or full extracts by default. An ambiguous submission stays under review instead of repeating a paid job blindly. Establish retention, deletion, orphan handling and a restart policy before enabling uploads.

Configure proposed `SARVAM_PRISM_MODEL`, `AI_DOCUMENT_MAX_BYTES`, `AI_DOCUMENT_MAX_PAGES`, `AI_DOCUMENT_MAX_ROWS` and `AI_DOCUMENT_TTL` on the backend. Confirm Render body, memory, job lifetime and provider privacy limits. Isolate document status polling from D8 market reads.

**Exit checks**

- F6 reports consistent, inconsistent and insufficient evidence across supported categories and languages. Missing descriptions, unavailable Prism and stale checks cannot block ordinary edits. Original terms and deterministic scores remain intact.
- F5 covers clean and populated migration, supported single and multi-row PDFs, invalid and encrypted files, malformed output, missing fields, timeout, cancellation, restart, duplicate confirmation, simultaneous retries, partial success, expired jobs, foreign reads and cleanup. Verify draft counts and zero published imports in SQL.
- Import, check, correct and save one listing and one requirement. Reopen and explicitly publish through the normal forms. Confirm eligibility, matching, dashboard and live behavior without changes to unrelated inventory.

### AI3 implementation and evidence

- Working tree based on `6d6dd58`. Added ConsistencyCheck, DocumentImport and editorAi, integrated both forms, both owner pages and readingService capabilities. Added EditorAiController, EditorSettings, ConsistencyService, PdfReview, DocumentRows and DocumentService. Extended ReadingController, SarvamClient, GlobalExceptionHandler, application.properties and pom.xml. V4__document_review.sql adds scoped jobs and atomic row receipts. Architecture §§6, 7, 12 and 15 record contracts and limits.
- Optional Prism checks cover manual input, ordinary drafts and selected import rows. Extract uses a server-owned schema without a second chat pass. Each selected row requires review, explicit dates when missing and confirmation before ordinary draft creation. Upload, check and publication are separate actions.
- `mvn -o package` in target/ai3-build passed with 74 tests, 0 failures, 0 errors and 0 skipped. PdfReviewTest covered static, encrypted, active and over-page-limit files. Frontend `npm run typecheck` and `npm run build` passed with the 611 kB Vite main-chunk warning. The compiler flagged deprecated API usage in GlobalExceptionHandler.
- `node tests/stage1.mjs --ai3` with tests/ai3.mjs, synthetic PDFs, isolated PostgreSQL, packaged JAR and Chrome. Both acceptance groups passed across scoped runs. No unresolved failures or skipped local groups.

| Arguments | Fixture ledger | Verified |
|---|---|---|
| --only=api --upgrade | wt_d0dc58b4074341c89ae2dc4005c6c8c5 | Populated V3 upgrade preserved the existing listing. Scoped reads, multilingual decision fixtures, missing text, malformed results, restart recovery and concurrent confirmations |
| --only=api | wt_f83d129871524607bd22373e26bb9512 | Clean V4, request and PDF limits, missing inputs, ownership, duplicate prevention, partial retry, SQL draft counts with zero published imports, cancellation, timeout, expiry cleanup and feature-off recovery |
| --only=workflow | wt_272ad593b4ef4a0595c471f39fb1c6e8 | Mobile and desktop single and multi-row review, early cancellation and resume without another upload, preserved corrections, stale checks, both draft editors, separate publication, live marketplace, eligibility, matches, dashboard and unrelated inventory |

Independent source review found manual saves could discard import corrections and early cancellation could lose the recovery ID. Both fixes passed re-review. The browser assertion now waits for draft loading before checking material. All provider responses were simulated. Live accuracy, quotas, costs, retention terms, approval for real documents and representative hosting checks remain outstanding. Default local limits are 5 MiB, 10 pages, 20 rows and one hour. Ending a review does not guarantee upstream cancellation or deletion.

## 8. AI4 — Negotiation assistant

**Outcome and dependencies.** F7 helps a participant understand a thread or prepare an offer or counter. Use AI1 controls and AI2 fact selection. Reuse AI3 only for shared validation utilities. No dependency on document processing at runtime.

**Frontend and workflow**

- Integrate one optional assistant with `ListingDetailPage.tsx`, `OfferHistoryPage.tsx`, `components/OfferTermsForm.tsx`, the offer entry from MatchesPage and `services/offerService.ts`. Offer Summarize and Suggest terms where allowed. Show amount, unit, INR price, estimated total, rationale and constraints beside editable fields. Identify suggestions as optional. Preserve any existing draft and ask before replacing it.
- Show the latest party, revisions and outstanding action from real history. For historical or blocked threads allow authorized summaries without presenting an unavailable binding action. If a smaller counter remains valid, use its current limit. Applying a suggestion can only populate permitted local fields. The user must separately submit and confirm through the ordinary workflow.

**Backend and contracts**

- POST `/ai/negotiation/summary` takes a thread reference and locale. POST `/ai/negotiation/suggest` takes an initial listing and optional own requirement, or a current offer revision, plus optional draft terms. Resolve party, proposer and authority from the principal. Do not let callers select another business's perspective.
- Use OfferService, OfferLimit, ListingAvailability, RequirementDemand, TradeQuery and the existing offer and deal repositories. Verify thread participation, listing status, owner exclusions, current dates, permitted actions, pending pair, maximum quantity, unit conversion and outstanding balance. Only the buyer may supply an authorized private budget. Never relay another buyer's terms, private budgets, contact details or internal identifiers to the counterparty or model.
- Construct a minimal ordered history with anonymous party labels and only the viewer's permitted facts. Use the configured Token Factory model to select or propose bounded terms and explain the sequence. Return validated revision references, decimal strings, deterministic totals, reason codes and a snapshot marker. If no defensible proposal exists, explain the constraint. Never fabricate a market price, guaranteed outcome or unobserved negotiation.
- Re-read authoritative context after the provider call. A changed revision, date, reservation, access or capability invalidates the proposal. Refresh for review on 409. Never let AI mint, replace or consume the existing reviewToken. Original offer and deal endpoints alone perform locking, confirmation, release and completion. Do not hold a trading lock during inference.

**Data and configuration.** No offer, deal or inventory migration. Keep previews ephemeral. `SARVAM_NEGOTIATION_MODEL` and history/token caps are independent of the existing chat model. Before selection, check the allowed model catalogue with permission and evaluate sanitized examples for factual accuracy, constrained output, supported languages and cost. If no model meets the requirements, leave suggestions disabled.

**Exit checks.** Test initial offers, both counter directions, linked and unlinked trades, smaller valid counters, partial demand, pending or terminal threads and competing buyers. Confirm a hidden budget never crosses business scope. Inject stale history, excessive quantities, unsupported prices and invented revisions. Test closure, expiry and reservation changes during inference. Applying a suggestion creates zero writes. Explicit confirmation reserves exactly once. Cancellation restores capacity and completion deducts it once. Compare dashboard, history and SQL, including a concurrent conflict.

### AI4 local verification

Working tree based on `6d6dd58`. The authenticated capability gates the listing, match entry, counter and history controls. `sarvam-105b-conversations` is the configured candidate for Token Factory JSON selection. The server computes prices, quantities, INR totals, explanations and actions. Buyer budget checks stay local to the server. POST `/ai/negotiation/review` checks the original request and snapshot before applying terms and confirming submission. No migration, AI writes, review token access by the model or automatic regeneration.

- Backend changes cover NegotiationController, Negotiation, NegotiationFacts, NegotiationAssistant, SarvamClient, ReadingController, ListingService, ListingResponse, OfferService, OfferHistoryResponse and application.properties. Frontend changes cover NegotiationPanel, OfferTermsForm, ListingDetailPage, OfferHistoryPage, offerService, readingService and trade/negotiation types. Harness changes are in tests/stage1.mjs and tests/ai4.mjs.
- Offline JDK 21 `mvn -o package` in target/ai4-build passed with 74 tests, 0 failures, 0 errors and 0 skipped. Frontend `npm run typecheck` and `npm run build` passed with a Vite chunk size advisory.
- `node tests/stage1.mjs --ai4 --only=api` with the candidate JAR and isolated PostgreSQL passed all four groups on `wt_8e83f50cf88a497886de8b608ce5a456`. Covered privacy and permissions, linked and unlinked trades, both counter directions, smaller limits, historical and blocked actions, partial demand, cancellation, completion, dashboard/history/SQL agreement, concurrent acceptance (201 and 409), malformed results, timeout, stale history, reservation, closure and expiry during inference, disabled AI and manual entry.
- `--only=browser` passed on `wt_5b6e6c79fa2b4c1dae061e4033f4e066`. Chrome at 390 and 1280 px covered match entry, cancellation, retry, budget change, draft replacement and editing, zero writes before confirmation, counter, live acceptance, reservation and completion. Both local suites passed with no failed or skipped groups.
- Independent source review found same-limit linked edits and completion with unchanged availability could leave stale previews visible. Added owner-scoped linked versions, listing revision and deal status to refresh keys. Both targeted browser assertions and independent re-review passed.
- External checks remain open. No live calls, account catalogue access, model comparison, language or cost evaluation, or deployment checks. Keep `AI_NEGOTIATION_ENABLED=false` until separately approved and verified.

## 9. AI5 — Conversational voice assistant

**Outcome and dependencies.** F8 combines multilingual questions, navigation and optional draft preparation across authenticated screens. Reuse AI1 audio ownership, AI2 queries and facts, AI3 reviewed drafts and AI4 participant projections. Support typed/manual alternatives. Do not treat a sequence of dictation and playback requests as verification of a real Voice Agents integration.

**Feasibility gate before enabling the feature.** Verify workspace access, configured agent ID, regional and language support, audio format, session pricing, maximum duration, provider retention, WebSocket protocol, tool callbacks and a trustworthy correlation between session and tool invocation. Confirm Render supports the selected connection and Vercel origin. If identity binding or secure key handling cannot be proven, keep voice access disabled and document the blocker. Other AI stages remain independent.

**Frontend and session lifecycle**

- Place a single compact voice control in `layouts/AppShell.tsx` inside the protected shell. Avoid obscuring calendar notifications, mobile navigation and confirmation buttons. Use an accessible panel with explicit start, microphone consent, language choice, listening, processing, speaking, interrupt, mute and end states, readable transcript and keyboard fallback.
- Maintain one session for the authenticated user. Coordinate with AiAssistPanel recording and AI1 playback so only one device stream plays or records at once. Pause capture on backgrounding, stop tracks on termination, revoke temporary media and require deliberate resumption. End on session expiry, logout, account switch, disablement or idle timeout. Preserve current page state and use React Router plus existing dirty-form guards for navigation.
- Render provider responses as plain text and verified fact cards. Use only allowlisted internal routes built from authorized results. Ask before leaving a dirty view or transferring an editable preview. Never navigate to a model-supplied URL or replace an unsaved draft automatically.

**Backend, tools and trust**

1. Proposed authenticated POST `/ai/voice/sessions` validates role, business, origin, allowed language and budget, then issues a short-lived single-use connection ticket. Establish the browser connection to the Spring voice gateway over WSS using a secure ticket exchange. Keep the application JWT and provider key out of query strings and transcripts. Require exact Origin, short handshake timeout, bounded frames and authenticated session binding before media. Add Spring WebSocket support if required. Existing market SSE has a separate purpose and remains unchanged.
2. The server opens the documented provider connection with server-only credentials. Prefer server-mediated tool calls. Where HTTPS callbacks are required, enforce provider authentication plus an opaque, expiring session binding and replay protection. A shared provider credential alone cannot establish the user's identity. Do not accept principal, owner or role from the transcript. Reauthorize each invocation and stop access when the principal changes.
3. Expose a closed set of typed tools. Validate arguments and result sizes, deduplicate invocation IDs and limit calls per turn. Require current domain facts for personalized statements. If a tool fails or data is ambiguous, ask for clarification or report the limitation. For exact quantities, prices and dates use validated facts and deterministic response templates. Prove the provider can constrain sensitive spoken output before allowing it. Never give the agent unrestricted HTTP, SQL, shell or write tools.
4. Proposed DELETE `/ai/voice/sessions/{id}` closes an owned session, revokes the ticket and releases resources. Disconnects must not replay requests, reinstate stale authorization or repeat paid sessions silently.

| Intent | Permitted tool and result | Forbidden side effects |
|---|---|---|
| Find materials | AI2 interpretation plus marketplace query, real visible listings | No invented stock or private inventory |
| Explain own stock or requirements | Owner listing and requirement projections, availability and outstanding quantities | No edits or restocking |
| Review matches | MatchingService and server-generated factors for owned demand | No new recommendation rules |
| Inspect offers and deals | Participant history, current deal status and AI4 summary | No send, counter, accept, reject, withdraw, cancel or complete |
| Explain dashboard | Authorized AI2 facts, timestamp and existing destination | No hidden business totals or invented predictions |
| Open a view | Route identifier and validated parameters for client review | No bypass of permissions or dirty guards |
| Prepare a listing or requirement | Existing reviewed draft extraction and optional F6 check, return an unsaved preview | No save, publication or overwrite |

**Data and configuration.** No permanent transcript or audio table. Start with bounded ephemeral state for an isolated single instance. For multiple instances, require approved session routing or shared ephemeral state and revocation before rollout. Proposed `SARVAM_VOICE_AGENT_ID`, server-only `SARVAM_VOICE_API_KEY` if required, `AI_VOICE_MAX_SECONDS` and origin/usage controls. Confirm microphone and browser security policies, proxy timeouts and WSS routing separately from D8.

**Exit checks.** With controlled audio and tool fixtures, verify every intent, at least two supported languages, interrupted turns, microphone denial, keyboard operation, network loss, duplicate calls, backgrounding, JWT expiry and cross-business denial. Compare answers to API facts after an inventory change. Verify voice-prepared previews remain unsaved. Check that injected instructions and unknown tools fail closed. Inspect browser requests for accidental credentials and verify no binding calls occur. A live hosted voice session with approved synthetic inputs is a separate external gate.

### AI5 local verification

Working tree based on `6d6dd58`. Implemented a protected-shell assistant with English and Hindi voice turns, keyboard entry, controlled spoken summaries, timestamped cards, reviewed navigation and draft transfer. See the [architecture](WasteTrade-AI-Architecture.md#ai5-conversational-assistant) for session limits and provider configuration. No database migration or trading action. The server binds each microphone turn to a separate signed provider socket, accepts a user transcript and runs one constrained tool locally. Agent audio and provider-initiated tools are ignored. The existing Saaras and Mayura controls remain separate.

- Backend paths include pom.xml, application.properties, SecurityConfig, VoiceWebSocket, ReadingController, VoiceController, VoiceAgent, VoiceGateway and VoiceTools. Frontend paths include AppShell, VoiceShell, AiAssistPanel, ReadingControls, readingService, voiceService, mediaOwner and public/voice-capture.js. Test paths are tests/stage1.mjs and tests/ai5.mjs.
- JDK 21 offline `mvn -o package` in target/ai5-final passed with 74 tests, 0 failures, 0 errors and 0 skipped. Frontend `npm run typecheck` and `npm run build` passed with a Vite chunk size advisory.
- Integrated checks used `node tests/stage1.mjs --ai5 --only=<phase>` with isolated PostgreSQL, the candidate JAR and loopback fixtures. An initial error-frame timeout was fixed by preventing worker self-interruption. The next API run (`wt_022f3cb4965f4825bd0171e915feabf8`) passed authentication, origin, replay, owner isolation, every intent, changed inventory, paused stock, history links, duplicate calls, invalid tools, cancellation and revocation before the simulator failed at voice bootstrap. Corrected the fixture to handle the JDK cleartext HTTP upgrade separately from the WebSocket upgrade.
- Focused transport rerun (`wt_73c8cf7ecb80465a9c4bf61fa1d43767`) passed Hindi audio, duplicate transcripts, ignored bot/tool events, JWT expiry and feature-off checks. Chrome rerun (`wt_2b100822af0d496eb54d2a892a96f848`) passed mobile and desktop keyboard use, simulated microphone denial and capture, English playback and interruption, mute, background pause and resume, retry, navigation, reviewed editor transfer, unsaved inputs, Hindi text, offline shutdown, credential checks and zero trading requests. Deadline checks (`wt_f2185c9d1c0445b895c55faf0c9d6f2c`) passed stalled provider body recovery and browser microphone shutdown without a close frame. All local exit scenarios passed across these runs.
- Independent source review cleared corrected stock eligibility wording, inactive record destinations, cancellation before follow-on provider requests, client and provider deadlines and error delivery. No real provider calls or deployments. No live quality, commercial, privacy or hosted transport sign-off. Keep `AI_VOICE_ENABLED=false` pending the feasibility gate above.

## 10. AI6 — Final integrated application verification

**Scope.** Close remaining defects on one candidate. No new product scope. Use `tests/stage1.mjs`, `tests/isolation.test.mjs`, `tests/readQueue.mjs`, E3 clock fixtures, E6 transport cases, E7 journeys and existing Maven AI tests. Extend the local provider fixture for translations, speech bytes, malformed decisions, asynchronous Extract results and controlled voice tools. Reuse previously verified unaffected behavior. If a correction changes the candidate, rerun affected assertions and rebuild the affected layer.

### Acceptance matrix

| Journey | Required observations |
|---|---|
| 1. Create and understand supply | Supplier uses existing Saaras or typed input, F6 reviews it, F1 translates the saved description and F4 reads it. Confirm original data, authorized image access, cancellation and disabled-provider fallback |
| 2. Import demand and discover stock | F5 produces multiple reviewed drafts with partial retry. Explicitly publish a future requirement, advance the isolated clock and use F2 with manual filter edits, paging, sorting and Back. Compare marketplace IDs and deterministic match ranking |
| 3. Explain the business | F3 explains supplier and buyer perspectives with current reservations, separate units, deadlines and distinct matches. Compare SQL, API, dashboard and navigation destinations before and after changes |
| 4. Negotiate and fulfill | F7 suggests and summarizes, F4 reads terms, a user counters and accepts. Run competing buyers and linked suppliers, partial fulfillment, cancellation, completion, stale review tokens, expiry and closure. Check both participants, stock, coverage, history and no AI-initiated writes |
| 5. Converse and navigate | F8 answers from authorized tools, routes to filters, explains real matches and prepares a draft. Test second member, unrelated user and admin. Preserve unsaved input, restrict private data, then revoke access mid-session |
| 6. Failure and freshness | Test delays, out-of-order responses, provider 401/403/429/5xx, malformed content, offline recovery, hidden tabs, logout and account changes. Trigger stream and fallback updates during inference. No unsolicited charges, duplicate submissions, stale disclosures or reloads |
| 7. Compatibility and operability | Exercise feature switches off and independently unavailable products, old clients, database upgrade, job cleanup and browser accessibility. Check existing AI panel, dashboard history, alerts, imagery, manual CRUD and administrator moderation |

**Testing and exit**

- Build the executable JAR with Maven tests, run frontend typecheck and production build, queue and isolation tests, clean and populated PostgreSQL checks and headless Chrome journeys. Reuse the existing controlled clock and standalone fixtures. Keep test data and files private. Preserve test assertions and classify unexpected failures separately from simulated provider errors.
- Measure incremental requests, duplicate prevention, timeouts, job polling, resource cleanup and AI consumption per action. Use a phone, tablet and desktop with keyboard, visible focus, nonzero scroll and accessible status cues. No control may cover an existing action. Test existing live evaluation both enabled and disabled. Repeat affected D8 load scenarios only if traffic, scheduling or mounted queries change.
- Require focused independent verification of ownership and expiry, stale AI results, document retry idempotency, negotiation races, voice tool binding and feature-off operation. Correct genuine defects before closing. Keep blocked features in progress. Controlled fixtures demonstrate local behavior only.
- Record the complete feature matrix, issue resolutions, remaining risks, provider evidence and final architecture updates in this file's tracker. Local completion requires all applicable local acceptance and independent checks. Production approval needs the separate gates below.

### AI6 verification results

Working tree based on `6d6dd58`, candidate JAR SHA-256 `AAA1C913585B476D00C3C37F2DD1E2F9CDBA547D2E3ECA34F09807CFE793757F`. All seven matrix rows passed locally using the following isolated runs and the unchanged coverage in §§5–9. No real PDFs, hosted services or paid calls.

- JDK 21 `mvn -o package` in target/ai6-final passed with 74 tests, 0 failures, 0 errors, 0 skipped. Rebuilt after the document fix. Frontend `npm run typecheck` and `npm run build` passed with a Vite chunk size advisory. `node --test tests/isolation.test.mjs tests/readQueue.mjs` passed 4/4 with no skips.
- `node tests/stage1.mjs --ai6` uses the packaged candidate, isolated PostgreSQL, the controlled clock, Chrome and a loopback provider. The following rows give the additional arguments and fixture ledgers.

| Matrix | Run and evidence | Verified observations |
|---|---|---|
| 1–4 | Default · wt_80ce5b3df57644de8ef7272e92164c23 | Typed extraction, Prism check, publication and protected image. One Mayura translation and one Bulbul call. One synthetic demand extraction, two status reads, one result read, two drafts after partial retry and concurrent confirmation. Future activation, AI search vs actual stock, stable ranking, calendar alerts, summaries, terms playback, stale token denial, SQL reservations, separate units, deadlines, tablet insights and live invalidation. Cancellation restored coverage, completion deducted once and both histories agreed. |
| 4–5 | `--only=cross` · wt_82350ebf706f4852aad870f277d3ee9c | Competing suppliers on one requirement and buyers on one listing each produced 201/409 and one reservation. The next counter was capped at 30 KG. Phone match explanation, playback, voice match count, filtered navigation, visible keyboard focus and retained nonzero scroll passed. |
| 5–6 | `--only=failure` · wt_e8d01dde099e46f3be34124eb39a5dc9 through revocation | Provider 401, 403, 429 and 503 each made one attempt. Manual reads and Prism stayed usable. Disabling the user or abandoning review during status polling caused zero result fetches. Revoking a second member during voice inference ended access without a downstream draft request. |
| 6 | `--only=recovery` · wt_c3a187824ab24d308a2a776600fe9e61 | Desktop logout during inference, different account login, forced stream loss and fallback. A changed dashboard returned 409. Subsequent polling reconciled with one model call and no page reload. |
| 7 | `--upgrade` · wt_58fe08c9e852467e8ae0ac7864cad3ae | Populated V3 upgraded to V4 with the original listing preserved. Production-mode SPA with expansion and live switches off, manual creation, edit, deletion, old offer workflow and admin removal passed with zero provider calls. Other runs started from empty PostgreSQL. |

Independent source review found a missing authorization check after a delayed provider status read. `ai/DocumentService.java` now revalidates the session, owned job, expiry, abandonment and version before returning status or fetching results. Independent re-review cleared the fix. Test changes are in `tests/stage1.mjs`, `tests/ai3.mjs` and `tests/ai6.mjs`. The initial fixture used listing-only fields in a demand row and an empty dashboard that correctly skipped inference. Corrected both fixtures and reran affected scenarios. The fallback check now waits for an actual stale-response conflict instead of a provider timeout. No unresolved local test failures.

Reused prior evidence for Saaras, editor and image controls, paging and Back, stale input, malformed results, expiry, job cleanup, microphone denial, audio cancellation and disabled-product fallbacks. AI6 changed no live reads, schedules or traffic patterns requiring another D8 load run. Existing local live evaluation evidence remains separate from production transport acceptance.

## 11. Decisions, external verification and release restrictions

| Decision point | Recommended starting position | Must be resolved before |
|---|---|---|
| Language persistence and audio | Session preference, approved supported voices and explicit translation before playback. Add account preference only if requested | AI1 schema and provider enablement |
| Cost and entitlement | Agree ceilings per user/business, permitted models, languages and live test budget. Verify documentation against actual account capabilities with permission | Each affected live test and rollout |
| Documents | Approve allowable data, retention, file/page limits, duplicate handling and cleanup. Keep raw documents out of persistent listing storage | AI3 enablement with real documents |
| Trade model | Select the best supported model only after authorized checks on examples. No private buyer context on supplier-facing calls | AI4 provider sign-off |
| Voice | Approve session cost, data processing, retention and secure callback/stream design. No persistent recording by default | AI5 external access |
| Hosting and release | Validate HTTPS, CORS, WSS, timeouts, usage caps, secrets, data protection and feature rollback on representative non-production infrastructure | Any production enablement |

Keep D8 transport, routing and capacity verification pending. D9 remains contextual notifications only. D10 still requires durable image storage, backup and restore evidence. D11 still requires the qualified security review in architecture §16 and owner release authorization. Preserve the E1 restrictions on production data classification and cleanup. Actual Sarvam performance, language quality, usage charges, quota and model access require separate approval and evidence. No production data, migration execution, deployment or provider spending follows from this plan.

**Local expansion verification is complete.** Live provider testing, real document use, voice rollout and deployment require separate approval.
