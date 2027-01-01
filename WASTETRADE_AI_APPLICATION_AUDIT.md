# WasteTrade AI application audit

**S6 local verification passed. Production release remains unapproved.** See [§14](#14-s6-final-local-verification) for the feature matrix, test results and release gates and [§13](#13-pre-s6-activation-and-integrated-notes) for local activation. Sections 1–7 preserve the original audit findings. Earlier stage reports describe conditions at the time of each run.

## 1. What was actually checked

- **Current workspace** — Working tree based on `6d6dd58`, including uncommitted implementation. Read [architecture](WasteTrade-AI-Architecture.md) and [AI expansion and verification evidence](WASTETRADE_AI_EXPANSION_PLAN.md). The corrective and enhancement plans were already staged for deletion. Their committed versions are historical evidence only. No files were restored.
- **Local setup** — No running WasteTrade Java process or UI on the usual development ports was available at inspection. Local PostgreSQL on 5432 was left untouched. No relevant environment overrides were found in the inspected shell/user/machine settings or project dotenv files. The inspected IntelliJ Maven run configuration in `.idea/workspace.xml` includes database variables, JWT secret, active profile and a populated Sarvam key but none of the eight switches. This cannot prove which profile a previous session used or whether the key is valid.
- **Fresh audit** — Ran the matching packaged Spring Boot application, current Vite frontend, Chrome at 390 × 840, new PostgreSQL 18 clusters with Flyway V1–V4 and synthetic businesses. Checked the database identity, API connection and port ownership. Used an inert test key and a loopback provider. No live Sarvam requests, existing business data changes or destructive tests. Audit processes stopped after the checks.
- **Evidence labels** — **Now** means observed in this audit. **Prior** means matching local test evidence reused from the tracker, architecture and relevant test code. **Source** means code inspection only. **WORKING AND VERIFIED** covers the named local paths, including simulated provider responses where applicable. It never certifies the external account, deployment or every device. **IMPLEMENTED BUT DISABLED** means deliberately gated off. **BLOCKED BY CONFIGURATION** means additional settings are missing. **PARTIALLY WORKING** marks incomplete coverage or behavior. **IMPLEMENTED BUT NOT VERIFIED** means the implementation exists without sufficient runtime evidence for that claim. **MISSING** marks an absent capability, including proposals outside the previous scope.

File names below use [frontend/src](frontend/src), [the Java package](src/main/java/com/example/SARVAM_AI_HACK), [resources](src/main/resources) and [tests](tests) as roots. Page and component names refer to TSX files. Java service and controller names refer to the corresponding classes. API paths are relative to `/api/v1`.

## 2. Core application matrix

| Area | Status | UI → service and persistence evidence | Boundary or issue |
|---|---|---|---|
| Authentication, sessions, profiles | WORKING AND VERIFIED | **Now** registered and logged in two synthetic businesses, accessed authenticated views. **Prior** profile changes, session expiry, account switching, disabled user and logout during inference. `AuthContext`, `ProfilePage`, `services/api.ts`, `AuthController`, `UserService`, `BusinessService`, users/businesses. | 15-minute JWT, client token in local storage. No refresh endpoint in `AuthController`. Do not assume silent renewal or global logout. See U5 and D11. |
| Listing lifecycle | WORKING AND VERIFIED | **Now** saved and published stock, opened creation and detail. **Prior** edits, revision conflicts, pause/resume, closure, removal and history. `ListingFormPage`, `MyListingsPage`, `ListingService`, `ListingAvailability`, listings and V2 revision. | Description currently required. Calendar gates below. |
| Requirement lifecycle | WORKING AND VERIFIED | **Now** created and published demand, saw pending negotiation and 100 KG outstanding. **Prior** edit, closure, partial/full coverage, cancellation and terminal history. `RequirementFormPage`, `MyRequirementsPage`, `RequirementService`, `RequirementDemand`, requirements and linked deals. | No read-only requirement detail page. See U3. |
| Marketplace, filters, sort, pages | WORKING AND VERIFIED | **Now** keyword and assisted filters reached `GET /marketplace` and actual stock. **Prior** 53 eligible records, filters, stable order, paging and Back. `MarketplacePage`, `FilterBar`, `MarketplaceService`, `InventoryQuery`. | Ordinary input is literal. See §3. |
| Matching and eligibility | WORKING AND VERIFIED | **Now** a pending linked pair showed as pending in demand. **Prior** eligible active supply and demand, ownership, exclusions, stable ranking, distinct matches beyond 50 and explanations. `MatchesPage`, `MatchCard`, `MatchingService`. | AI does not determine eligibility. Date enforcement depends on calendar evaluation. |
| Offers and counters | WORKING AND VERIFIED | **Now** linked initial offer and history. **Prior** authorized counters, invalid quantities, stale terms, reject/withdraw and review conflicts. `OfferTermsForm`, `OfferHistoryPage`, `OfferService`, `OfferLimit`, `TradeQuery`, offers. | Suggestions require user action. Unsaved form protection is incomplete. |
| Deal lifecycle | WORKING AND VERIFIED | **Prior** acceptance, confirmation, cancellation, completion, competing terminal actions and history. `DealsPage`, `DealDetailPage`, `OfferService`, `DealService`, deals. | Only the normal transaction endpoints bind parties. |
| Inventory and reservations | WORKING AND VERIFIED | **Now** pending offer did not consume demand. **Prior** API vs SQL, competing buyers and suppliers each returned one 201 and one 409, one reservation. Cancellation restored coverage and completion deducted once. `ListingAvailability`, `RequirementDemand`, offer/deal services. | Available stock excludes reservations. Outstanding demand excludes confirmed and completed linked coverage. Preserve locks and unit separation. |
| Dashboard | WORKING AND VERIFIED | **Now** dashboard loaded. **Prior** 52 distinct matches, actionable threads, mixed units, reservations, linked destinations and stale insight rejection. `DashboardPage`, `DashboardService`, `DashboardFacts`, `TradeQuery`. | Automatic refresh and insights are independently gated. |
| Cross-user live updates | IMPLEMENTED BUT DISABLED | **Prior** authenticated SSE, polling fallback, reconnect, stale read suppression and no reload. `services/live.ts`, `readQueue.ts`, `LiveController`, `LiveUpdates`. | Off by default. D8 and C3 below. |
| Contextual notifications | IMPLEMENTED BUT DISABLED | **Prior** authorized activity, date transitions, three-day warning, tab recovery and session deduplication. `AppShell`, `calendarActivity.ts`, `CalendarActivity`, `/live/calendar`. | Calendar notices need both evaluation paths. Ordinary action feedback still works. Persistent inbox is outside D9. |
| Images | WORKING AND VERIFIED | **Prior** protected display, upload, failed replacement, rollback, post-commit cleanup, races and same-directory restart. `ListingFormPage`, `ListingDetailPage`, `ImageService`, `ImageCleanupService`, listing key and private filesystem. | Local durability only. D10 remains open. |
| Administration | WORKING AND VERIFIED | **Prior** admin screen, stats refresh, user disabling and restoration, restricted access and listing removal. `AdminPage`, `AdminController`, `AdminService`, `/admin/users`, `/admin/listings`, `/admin/stats`. | Moderation evidence includes API actions. No fresh destructive admin clicks. |
| Calendar eligibility across modules | IMPLEMENTED BUT DISABLED | **Prior** controlled dates, upcoming stock, expiry, deadlines, partial demand, matching and preserved confirmed deals. `MarketCalendar`, `BusinessDates`, V3. | Dates can display while the business day for evaluation is null. Do not rely on expiry enforcement in the default profile. |

## 3. Why the eight controls disappear and search feels ordinary

**Now, run `wt_d3a233d06c544b82bbb41d729a5a3c91`** — same frontend and database, two backend launches. With the ordinary key setting alone, authenticated `GET /api/v1/ai/capabilities` returned `{"descriptions":false,"speech":false}`. Other keys were omitted. The editors still showed Record voice, Upload audio, Translate and Fill draft fields. No expansion controls appeared. After enabling the eight flags, the same endpoint returned all eight values true. Chrome showed Search with AI, Read description, Listen, Generate AI Insights, Check consistency, Suggest terms, Summarize and the Voice assistant launcher in context. Inspected pages had zero horizontal document overflow at this width. The database still held one listing, one requirement, one pending offer and zero deals after both passes.

**Now, focused run `wt_2f52a40ce70f428ea28b7c816bfbe256`** — the published listing was Copper, Pune, 100 KG at ₹12/KG with the text “Sorted copper wire”.

| User action | Observed result |
|---|---|
| Typed “Find copper in Pune under 20 rupees” in Search materials | The full phrase went to `GET /marketplace?q=…`. No matching listings, zero provider requests. |
| Searched “Copper” in the same box | One real listing returned, zero provider requests. |
| Enabled run, opened Search with AI, entered “Copper in Pune”, chose Interpret search and Apply suggested filters | `POST /ai/marketplace/interpret` made one simulated `/v2/chat/completions` request. `GET /marketplace?q=Copper&city=Pune&view=active&page=0&size=12` returned the seeded listing. This proves filter integration, not live language understanding. |

**C1 · Visibility** — [application.properties](src/main/resources/application.properties#L28) defaults every expansion switch to false. [ReadingController](src/main/java/com/example/SARVAM_AI_HACK/controller/ReadingController.java#L29) builds a configuration-dependent response. [ReadingContext](frontend/src/context/ReadingContext.tsx#L22) starts disabled, loads it for the signed-in identity, ignores obsolete responses and drops capabilities at expiry. Optional absent values are treated as off. The frontend followed the API in both runs. A failed capability request can look like intentional disablement. Profile offers a reading-specific retry even though several products depend on this call. The README's key setup alone does not enable the expansion.

**C2 · Search** — [FilterBar](frontend/src/components/FilterBar.tsx#L114) submits one `q`. [InventoryQuery](src/main/java/com/example/SARVAM_AI_HACK/service/InventoryQuery.java#L124) performs escaped, case-insensitive substring matching on material or description. [Discovery](frontend/src/components/Discovery.tsx#L56) is a separate collapsed marketplace-only control. `DiscoveryService` validates proposed filters and the ordinary inventory query applies them after review. Unchanged filters carry over. This is an intentional mode distinction with a discoverability problem. Label both modes clearly, show the reason when unavailable, make carried filters obvious and keep paid interpretation explicit.

## 4. AI capability matrix

**Provider boundary for every row** — Both frontend and backend implementations exist. All twelve have local simulation evidence. Actual Sarvam execution for **each of 1–12** is **IMPLEMENTED BUT NOT VERIFIED**. No live key validation, entitlement, language accuracy, latency, cost or quota was tested. Status below answers whether a user can get to the feature with the inspected local defaults. Controls require a signed-in user, appropriate records and normal permissions.

In the table, **K** means backend `SARVAM_API_KEY` via `ai/SarvamProperties` and `ai/SarvamClient`. It is the only provider credential the code sends for features 1–11. The account still needs access to each product/model. **Chat** means `POST /v2/chat/completions` with `sarvam-105b` unless a different model is specified. App calls are POST unless marked otherwise.

| # and capability | Status | Where it appears and current behavior | App endpoint → provider, dependencies and evidence |
|---|---|---|---|
| 1. Saaras speech to text | WORKING AND VERIFIED | Listing and requirement creation or draft edit → `AiAssistPanel` → Record voice or Upload audio. Editable transcript. Microphone permission and supported browser required for recording. | `/ai/transcribe` → `/speech-to-text`, `saaras:v4`, K. **Now** controls visible. **Prior** synthetic WAV upload and transcript in `ai1.mjs`. Physical microphone quality unverified. |
| 2. Mayura input translation | WORKING AND VERIFIED | Same panel → Translate to → Translate. User chooses whether to use translated input. | `/ai/translate` → `/translate`, `mayura:v1`, K. **Now** control visible. **Prior** English to Hindi fixture. Independent of saved-note translation. |
| 3. Drafting | WORKING AND VERIFIED | Same panel → Fill draft fields. Review before saving. Both forms accept suggested fields. See U2 for unsaved text and overwrite risk. | `/ai/draft` → Chat, K. **Prior** typed extraction, validation, failed AI with manual fallback. No publication. |
| 4. Match explanations | WORKING AND VERIFIED | Matches → eligible `MatchCard` → Explain match. No button for excluded or absent recommendations. | `/ai/explain` → Chat, K. **Prior** mobile explanation, ownership checks and deterministic facts. AI selects emphasis only. |
| 5. Multilingual saved notes | IMPLEMENTED BUT DISABLED | `ReadingControls` on marketplace and owner cards, listing detail and requirement cards. Read description, translate, return to original. Profile language preference. | `/ai/descriptions/translate` → `/translate`, `mayura:v1`, K + `AI_DESCRIPTIONS_ENABLED=true`. **Now** enabled card control. **Prior** version, ownership, reuse and intermediate-English consent tests. |
| 6. Text to speech | IMPLEMENTED BUT DISABLED | Listen on descriptions, match explanations and authorized offer/deal terms. Player supports stopping. Translation requires #5 separately. | `/ai/speech` → `/text-to-speech`, K + `AI_SPEECH_ENABLED=true`. **Now** enabled listing and offer controls. **Prior** WAV validation, playback, cancellation. Check voice pair below. |
| 7. Intelligent search | IMPLEMENTED BUT DISABLED | Marketplace → Search with AI → Interpret search → edit or apply. No such control on personal inventory search. | `/ai/marketplace/interpret` → Chat, K + `AI_SEARCH_ENABLED=true`. **Now** full preview to database result in §3. |
| 8. Dashboard insights | IMPLEMENTED BUT DISABLED | Dashboard → buyer/supplier perspective → Generate AI Insights. Empty data may require no inference. | `/ai/dashboard/insights` → Chat, K + `AI_INSIGHTS_ENABLED=true`. **Now** button. **Prior** authorized facts, invalidation and 409 on changed data. |
| 9. Prism consistency check | IMPLEMENTED BUT DISABLED | `ConsistencyCheck` on both editors. Advisory checks on material, category and description. | `/ai/consistency` → `/v2/systemone`, K + `AI_CHECK_ENABLED=true`, `SARVAM_PRISM_MODEL=sarvam-prism`. **Now** both editor buttons. **Prior** controlled verdicts and failure handling. |
| 11. Negotiation assistant | IMPLEMENTED BUT DISABLED | Eligible listing or match → offer, or thread → counter → Suggest terms. Offer history → Summarize. `OfferTermsForm` and `NegotiationPanel`. | `/ai/negotiation/suggest`, `/summary` → Token Factory chat endpoint, K + `AI_NEGOTIATION_ENABLED=true`. `/review` revalidates locally. **Now** Suggest and Summarize visible. **Prior** participant privacy, stale review and inventory conflicts. |
| 12. Conversational assistant | Optional | Authenticated assistant with typed questions, recorded transcripts and spoken answers | AI_CHAT_ENABLED and standard server key. AI_SPEECH_ENABLED controls playback. |

**Integration points** — AiController and AiService handle drafting and transcription. ReadingController, ReadingService, DiscoveryService and Discovery handle reading and discovery. EditorAiController uses ConsistencyService. NegotiationController uses NegotiationAssistant and NegotiationFacts. VoiceShell uses VoiceController, VoiceGateway and VoiceTools.

### Configuration and diagnosis

| Dependency | Required configuration and limits |
|---|---|
| Application | Backend `DB_URL`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET` of at least 32 bytes and `SARVAM_API_KEY`. Keep credentials server-side. `VITE_API_BASE_URL` defaults to `http://localhost:8080` without an API suffix. Match `security.cors.allowed-origins` to the actual UI origin, default `http://localhost:5173`. |
| Standard provider | Default `https://api.sarvam.ai`. The app checks for a nonblank, non-placeholder key locally. It sends `api-subscription-key`. Original controls are independent of expansion capability switches and may still appear when calls fail. The mapped provider authentication and chat contracts are documented by Sarvam. [Authentication](https://docs.sarvam.ai/api-reference/authentication) · [Chat completions](https://docs.sarvam.ai/api/token-factory/chat-completions) |
| Reading and discovery | `SARVAM_TTS_MODEL=bulbul:v4-flash`, `SARVAM_TTS_SPEAKER=shubh_enhi_ads` by default. `ReadingSettings` validates the pair's format, not account availability. Reading and discovery defaults are `AI_READING_CALLS_PER_MINUTE=60` and `AI_DISCOVERY_CALLS_PER_MINUTE=12`. |
| Negotiation | `SARVAM_NEGOTIATION_MODEL=sarvam-105b-conversations` by default, also accepts `sarvam-105b`. `AI_NEGOTIATION_HISTORY_LIMIT=12` and `AI_NEGOTIATION_MAX_TOKENS=256` default within supported ranges 2–30 and 64–1024. Confirm model access before use. |

**Safe local check after approval** — Put switches in the backend configuration that actually launches Spring, restart that process and reopen the authenticated UI. Inspect the capability response in Network without copying tokens. A 401 points to authentication, a 404 warrants checking API base, version and routing, and a blocked request warrants checking origin and connectivity. A 200 with missing keys means check switches and configuration validators. True capabilities plus failing requests require separate provider and service diagnosis. Verify first with simulation. Do not expose credentials in Vite or turn on paid calls as a diagnostic shortcut.

**C3 · Live and calendar** — Backend `LIVE_EVALUATION=true` and `CALENDAR_EVALUATION=true` are separate from frontend `VITE_LIVE_EVALUATION=true` and `VITE_CALENDAR_EVALUATION=true`. `services/live.ts` requires Vite DEV. `services/calendarActivity.ts` requires DEV and both flags. `FilterBar.tsx:10` reads only the calendar flag for date filter visibility. Mixed settings can consequently expose date filters without automatic updates. Align both sides under one documented local profile and distinguish date enforcement from transport. A production bundle cannot enable the existing DEV-only paths by setting environment variables alone. Preserve the rollout gate.

## 5. UI findings, causes and proposed changes

**Confirmed functional defects and gaps** are distinguished from requested changes to the existing design. The last column links each finding to the dependency order in §6.

| ID and classification | Status | Cause and affected files | Correction and dependencies |
|---|---|---|---|
| U1 · Consistent Notes (optional), proposed rule change | PARTIALLY WORKING | **Now** listing shows Description* while requirement shows Notes. `ListingFormPage:188,227,545`, `ListingRequest:41`, `ListingService` and V1 require nonblank input or non-null storage. `RequirementFormPage:202,509` and `RequirementRequest` allow missing text. | S2. Approve optional notes for both. Keep the API field `description` and 4,000-character limit. Normalize missing listing text safely to an empty string for compatibility or approve a forward nullable migration. Never edit V1. Align imports, AI suggestions, Prism, search and empty display. |
| U2 · AI input loss, reproduced defect | PARTIALLY WORKING | **Now** typed only into Voice transcript or description on a new listing. Final description stayed blank. Dashboard navigation gave no confirmation and Back returned an empty AI field. `AiAssistPanel:22,244` owns the text. Both form guards monitor form state and miss this field. | S1. Include typed, transcribed and translated work in the dirty state. Keep it separate from consent to publish. Cover both editors and canceled navigation. |
| U2a · Duplicate entry and stale suggestions | PARTIALLY WORKING | **Source** `AiAssistPanel:188–190` applies a result directly. Both pages merge `draft.description ?? prev.description`. Generated notes can already populate the final field. Raw notes are not reliably transferred, and a returned non-null suggestion can overwrite a manual value. Delayed overwrite is a code risk, not a timed reproduction. | S1–S2. Compare input and field versions, ignore obsolete work, offer a preview for conflicts and fill untouched fields. Offer explicit reuse of the text if no notes were extracted. Never copy a private transcript to a published note silently. |
| U2b · Manual and assisted creation | Implemented | Create with AI beside the normal form. | Preserve user edits when applying suggestions. |
| U3 · Saved notes unavailable on cards, confirmed gap | PARTIALLY WORKING | **Now** requirement with text showed no notes action with AI off. Listing detail showed the original. **Source** `ReadingControls:28–68` returns null on cards if both reader flags are off. When on, Read description expands inline even for an empty value. `MyRequirementsPage:181` also removes Edit on closed rows. | S3. Decouple original text access from provider availability. Show View notes only for nonblank authorized text. Include a summary presence field if necessary to avoid extra requests per card. Keep closed owner records readable and respect removed/private records. |
| U3a · Card consistency, company prominence and details, proposal | PARTIALLY WORKING | `MaterialCard:53` truncates supplier in small text. `MatchCard:106` has supplier and listing links. `MyListingsPage` and `MyRequirementsPage` use different card markup and no common buyer/supplier heading. `ListingDetailPage` already displays full permitted text. | S3 after U1. Reuse heading, identity, dates, quantity, badge and action layout. Show the permitted company prominently with wrapping and full name in detail. Avoid redundant calls for the current business. Preserve supplier links and trading actions. |
| U3b · Requirement detail and custom notes dialog, proposal | MISSING | `routes/AppRoutes:37–45` has listing detail and requirement edit only. `ReadingControls` has an inline reader, no dedicated notes popup. | S3. Add authorized read-only View details for requirements, including closed history. Use complete text on details and a scrollable notes dialog with original, optional translation and playback. Stop audio on close/change, invalidate stale versions and return focus. |
| U4 · Internal leave dialog and three choices, proposal | MISSING | `services/viewLifecycle.ts:18–36` uses router blocking and native confirm with only stay/discard. Both forms and `VoiceShell` use additional native confirmations. `ConfirmDialog` has two actions. | S4 after U1/U2. Use an accessible app dialog for internal transitions. Save draft & leave must await success. Continue editing retains state. Discard & leave discards unsaved edits only. Keep the browser's restricted unload warning for hard exits. |
| U5 · Dirty-state coverage, source gap | PARTIALLY WORKING | Listing and requirement guards exist. `OfferHistoryPage:104` uses whether the counter form is open instead of tracking changes. `ListingDetailPage` initial offers and `ProfilePage` lack equivalent route guards. Profile live conflict handling is separate. | S1/S4. Track meaningful changes against a saved baseline. Never submit a trade, write a profile, or change published stock as a side effect of leaving. Offer save only where a safe draft exists. |
| U6 · Automatic recovery, Resume draft and Start fresh, proposal | MISSING | Form values and AI text live in component state. | S4–S5. Approve storage, retention and supported record types first. Recover a temporary copy separately from a persisted business draft. See safeguards below. |
| U7 · Consistency, states, responsiveness and accessibility | PARTIALLY WORKING | Shared `Button`, `FormField`, `InlineAlert`, `PageHeader`, cards and grids exist. **Now/Prior** narrow layouts, desktop/tablet journeys, loading, retry, empty and successful states sampled. Different card layouts and hidden AI actions remain. `ConfirmDialog` handles initial focus and Escape but lacks explicit Tab containment. `MaterialCard` and `MatchCard` wrap buttons in links. | S2–S5. Standardize spacing, type, actions and accessible names. Use one interactive element per action. Test keyboard containment, focus restoration, status announcements, touch targets, long names, translated text, zoom and reduced viewport height. |
| U8 · Preservation during live reads | WORKING AND VERIFIED | **Prior** `live.ts`, `readQueue.ts`, form pages, `matrix5.mjs`, `e6.mjs` and `ai6.mjs` cover retained editor text, focused controls, filters, dialogs, paging and nonzero scroll with evaluation on. | Retain targeted updates. S5 retests changed screens. Navigating away with unsaved AI text is a separate defect. |
| U9 · Full accessibility and device coverage | IMPLEMENTED BUT NOT VERIFIED | Selected Chrome widths and keyboard flows do not establish assistive technology support, all mobile browsers or formal compliance. | S5. Test screen reader, focus order, contrast, magnification and real target devices before claiming coverage. |

**Recovery safeguards** — Key a recovery copy by authenticated user, business, record type, record ID or stable new-draft ID, and baseline version. Expire and purge it on the approved schedule. Remove it after successful save or explicit discard. Clear visible state and isolate or purge cached content on expiry, logout and account switch. Reauthorize and compare server revisions before resuming. For repeated saves, reuse a stable operation ID and reconcile a lost response before retrying. Save a valid new draft once, update that same draft thereafter. For incomplete or already published records, save only an approved private working copy. Never replay a trading action. Exclude credentials, private negotiation context, images and audio from general browser recovery. Require explicit selection before replacing existing work.

## 6. Recommended implementation sequence

S1–S5 and Pre-S6 are complete locally. S6 local evidence is in §14. Provider, hosting and physical accessibility qualification remain separate.

| Stage and priority | Scope and prerequisites | Acceptance criteria |
|---|---|---|
| **S1 · P0 — Prevent lost edits and diagnose availability** | U2, U2a, U5 and C1. Start here. Use existing router safeguards and simulated provider only. | Scratch-only edits trigger a guard in either editor. Staying preserves all text. Late suggestions cannot overwrite newer edits. Failed, disabled and enabled capabilities are distinguishable with one accessible retry. No secrets or paid calls. |
| **S2 · P1 — Clear search and consistent editors** | C2, U1 and U2a–b. Requires approval of optional listing notes and public text transfer behavior. | Keyword and AI modes are obvious with no silent inference. Preview, edit and apply use validated filters and real results. Blank and long notes behave consistently in manual and assisted flows. Existing records round-trip. No automatic publication. |
| **S3 · P1 — Cards, detail and notes** | U3–U3b and U7. Depends on S2 text semantics and approved owner visibility. | Original notes remain readable without AI. No empty link or per-card fetch storm. Both record types have authorized detail access. Long text, focus, playback, stale updates, errors and closed history work on phone and desktop. No private demand exposure. |
| **S4 · P1 — Safe leave and recovery** | U4–U6. Requires scoped persistence, retention and draft policy approval. | Three choices work for eligible forms. Failed save stays in place. Incomplete edits never mutate published data. Simulate interruption, Resume, Start fresh, two tabs, stale revision, expired session, account switch and repeated submissions. Zero duplicate drafts or unintended trades. |
| **S5 · P1 — Local integration and usability** | C3 and U7–U9 after changed screens stabilize. Keep production gates closed. | Validate aligned and mismatched flags. Two users see targeted updates over SSE and fallback. Filters, notes dialogs, unsaved work and scroll survive. Verify expiry, permissions, disabled-provider fallback, keyboard, mobile/tablet/desktop and builds. Compare dashboard, offers and inventory to SQL. |
| **S6 · Release gate — Provider and hosting qualification** | Separate approval for expense, permitted synthetic inputs, account access and representative staging. Independent of local fixes. | Verify each entitled API, actual responses, limits, languages and failure paths. Confirm chat and revocation, representative transport, image restore, migration rollback, security review and owner sign-off before release. |

## 7. Evidence and outstanding decisions

- **Reused candidate** — `target/ai6-final/target/SARVAM_AI_HACK-0.0.1-SNAPSHOT.jar` SHA-256 `AAA1C913585B476D00C3C37F2DD1E2F9CDBA547D2E3ECA34F09807CFE793757F` matches the recorded candidate. Current backend main files matched the saved build input. The audit served current frontend source. Prior packaging passed 74 Maven tests with zero failures, errors or skips, four Node checks, TypeScript and Vite build with a chunk-size advisory. No new full build or suite was necessary for this read-only review.
- **Traceability** — [AI6 results](WASTETRADE_AI_EXPANSION_PLAN.md#ai6-verification-results) record five isolated runs covering seven scenarios. See [integrated tests](tests/ai6.mjs), [AI1](tests/ai1.mjs), [AI2](tests/ai2.mjs), [AI3](tests/ai3.mjs), [AI4](tests/ai4.mjs), [AI5](tests/ai5.mjs), [profile and live checks](tests/matrix5.mjs), [calendar scenarios](tests/e6.mjs) and [architecture evidence](WasteTrade-AI-Architecture.md#coverage-and-candidate-results). The fresh browser comparison was targeted, not a replay of those suites.
- **Recovery decision** — Approved for 24 hours in PostgreSQL for listing and requirement editor values and private AI drafting input. Only the same user in the same business may resume. Offers and profile receive leave protection only.
- **Approval for external verification** — Confirm budget, model and speaker access and permitted languages before live evaluation.
- **Release remains unverified** — D8 requires staging for routing, SSE buffering, reconnect, capacity and multi-instance behavior. D9 remains contextual only. D10 needs durable private image storage beyond `./storage` on a disposable host, backup and restore proof. D11 requires qualified security review and owner release authorization. E1 restrictions on existing data classification and cleanup remain. No production access, deployment, commit or push was performed.

## 8. S1 — Prevent lost edits and diagnose availability

S1 supersedes the original findings in U2, the stale-response portion of U2a, leave protection in U5 and the C1 error state. The matrices above record the pre-change audit. Rollout defaults are unchanged.

### Local activation and diagnosis

The inspected IntelliJ Maven launch configuration contains the standard key setting but no expansion, live or calendar switches. The inspected shell and frontend dotenv files did not supply them either. A key alone leaves all eight expansion flags off. A missing or invalid response from the capabilities route now produces a single retry in the signed-in shell. **Profile → Optional AI features** distinguishes an unknown state from enabled and disabled products. Enabled means the server advertises a feature, not that a live provider request has passed.

1. For a repeatable no-cost check, use the S1 harness below. For a separate local launch, configure the **actual Spring process** in IntelliJ Run/Debug Configurations or its launching shell. Set `DB_URL`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET` and `SARVAM_API_KEY` privately. Use an isolated database. For simulation point `sarvam.api.base-url` at the loopback fixtures as in `tests/stage1.mjs`. Never send test traffic to provider defaults.
2. Set approved backend flags only. AI_DESCRIPTIONS_ENABLED, AI_SPEECH_ENABLED, AI_SEARCH_ENABLED, AI_INSIGHTS_ENABLED, AI_CHECK_ENABLED, AI_DICTATE_ENABLED, AI_NEGOTIATION_ENABLED and AI_CHAT_ENABLED are available. See the architecture for current defaults. Keep credentials server-side.
3. For live and date evaluation set **both** `LIVE_EVALUATION=true` and `CALENDAR_EVALUATION=true` on Spring. In the Vite development environment set `VITE_LIVE_EVALUATION=true`, `VITE_CALENDAR_EVALUATION=true` and `VITE_API_BASE_URL=http://localhost:8080` or the matching API origin. Match the backend CORS allowlist to the actual UI origin. Restart Spring and Vite after changing environment settings. Use `npm run dev` in `frontend`. The DEV checks still exclude production bundles.
4. Reopen the signed-in app. Check Profile and the authenticated `GET /api/v1/ai/capabilities` result. A legitimate disabled result does not trigger retry. If an expected flag is missing, check the active profile and the validators in §4. Confirm `/api/v1/live` streams, the authenticated response has `X-Market-Clock` and `/api/v1/live/calendar` succeeds. Visible date inputs alone do not establish enforcement. No provider request is needed for these diagnostics.

### Implementation and evidence

**Status — Approved by owner.**

| Area | Files changed | Verified outcome |
|---|---|---|
| Scratch and manual input | `frontend/src/components/AiAssistPanel.tsx`, `pages/ListingFormPage.tsx`, `pages/RequirementFormPage.tsx` under the same source root | Both editors guard typed and translated text, retain it through create-to-edit and keep it out of the saved description. Synthetic audio transcription was also guarded. Form changes invalidate late drafting results. Changed text invalidates translations. Conflicting suggestions require review. Saving and publishing lock inputs during writes. Publication warns when separate scratch text will be discarded. |
| Leaving a page | `services/viewLifecycle.ts`, `layouts/AppShell.tsx`, `components/OfferTermsForm.tsx`, `pages/ListingDetailPage.tsx`, `pages/OfferHistoryPage.tsx`, `pages/ProfilePage.tsx` | Router and unload guards share dirty state. Explicit sign-out can be canceled. Successful saves allow only their immediate destination. Unchanged counters can be left freely. Initial offers, counters, user and business changes warn when edited. Normal submission and navigation succeed without extra writes. |
| Availability | `context/ReadingContext.tsx`, `services/readingService.ts` | Failed or malformed capability reads fail closed with one keyboard-accessible retry. Profile shows each enabled or disabled feature. Existing API, auth, live and calendar contracts were sufficient. No Java, schema, launch settings or provider defaults changed. |
| Regression harness and tracker | `tests/stage1.mjs`, new `tests/s1.mjs`, `WASTETRADE_AI_APPLICATION_AUDIT.md` | Added a focused scenario to the existing isolated runner. No production dependencies. |

**Tests** — With JDK 21, PostgreSQL 18 tools, local Chrome and the existing Playwright setup, set `WT_TEST_JAR=target/ai6-final/target/SARVAM_AI_HACK-0.0.1-SNAPSHOT.jar` and run `node tests/stage1.mjs --ai6 --only=s1`. Leave `S1_CASES` unset for all five groups. The unchanged packaged backend started against fresh isolated databases. All five groups passed across focused runs.

- The first run sampled prompts too early. The harness now awaits the dialog and verifies canceled navigation, unchanged URL and exact text. Run `wt_130645caafa843ed89ecf1ca005716ac` passed the delayed draft, translation, simulated audio and conflict-review group. A listing guard check failed immediately after saving. The redirect exception was narrowed to one destination.
- Run `wt_430c5f8ab6bc463aa157da8f15783c53` passed all four affected groups after the correction. Both editors created, edited and published records with API readback. Profile retry survived simulated 503 and malformed responses, the isolated backend advertised all eight simulated capabilities, and a disabled response showed eight disabled entries. Confirmed the SSE response, clock header and calendar endpoint. Initial offer and counter submission preserved available inventory. No outstanding S1 test failure.
- Frontend `npm run typecheck` and `npm run build -- --outDir ../target/s1-frontend-build` passed. The build reported the existing large-chunk advisory. No full backend rebuild was needed. Provider responses were simulated and no account entitlements were tested.

**Limits** — This protects an open editing session. It does not autosave private text or recover it after a crash, forced expiry or confirmed discard. Browser unload prompts remain browser-controlled. Custom dialogs and recovery remain later-stage work. The external and release gates in §7 still apply.

## 9. S2 — Clear search and consistent editors

**Status — Approved by owner.**

### What changed

- **Marketplace** — Keyword search matches literal material or notes text. Search with AI is a distinct choice when enabled. Only Interpret search (or its retry) requests inference. The preview distinguishes proposed changes from retained filters. Edit filters opens the existing validated filter dialog. Applying either path uses the actual marketplace endpoint and existing eligibility checks. A disabled feature, failed capability check and expired session are distinguished. Switching modes preserves the typed request and cancels obsolete previews.
- **Listings and requirements** — The create and edit pages use the same Notes (optional) field and character counter. Leave it blank or enter up to 4,000 characters. Go to manual entry focuses the material field. Hide AI tools keeps the input and manual form mounted. Use text as notes explicitly transfers reviewed text, with confirmation before replacing existing notes. Generated notes and conflicting suggestions require preview and approval. Draft inference and input translation keep their separate 2,000 and 1,000 character limits. AI actions never publish records.
- **API and storage** — Retained `description` in all existing contracts. Omitted or null listing input becomes an empty string, compatible with the non-null listing column. Blank requirement notes continue to persist as null. Both DTOs enforce the 4,000-character maximum. No new endpoints, schema migration, data backfill or feature activation.

**Changed files** — Under `frontend/src`, `components/FilterBar.tsx`, `Discovery.tsx`, `AiAssistPanel.tsx`, new `NotesField.tsx`, `ConsistencyCheck.tsx`, `ReadingControls.tsx`, `pages/ListingFormPage.tsx`, `pages/RequirementFormPage.tsx` and `types/trade.ts`. Under the Java package, `dto/listing/ListingRequest.java`, `dto/requirement/RequirementRequest.java` and `ai/AiService.java`. Focused checks use `tests/stage1.mjs` and new `tests/s2.mjs`. This audit is the only document updated.

### Verification

- **Build** — Frontend `npm run build` passed TypeScript compilation and Vite production bundling with the existing large-chunk advisory. Offline JDK 21 Maven packaging passed 21 tests, zero failures, errors or skips across listing, requirement, marketplace, AI and reading services. Windows blocked dynamic Mockito attachment on the first attempt. Reusing the installed Byte Buddy agent at JVM startup resolved it without changing dependencies. The packaged input matched the edited backend files.
- **Integration** — `WT_TEST_JAR=target/s2-a1a4e180/target/SARVAM_AI_HACK-0.0.1-SNAPSHOT.jar` with `node tests/stage1.mjs --ai6 --only=s2`. All five groups passed in isolated run `wt_7a392c3d78c245a6b852fd28b3a45c30` using Chrome, Spring, fresh PostgreSQL and synthetic data. The runner now asserts the number of groups executed because an empty environment filter initially selected none. That setup run is excluded.
- **Search** — Literal notes and empty results, mode switching without an inference request, retained category and sort, review before changes, edited location, direct apply, real listing results, simulated provider failure and disabled-mode fallback passed.
- **Editors** — Both record types passed omitted, blank and 4,000-character notes, unchanged existing notes on other edits, expected HTTP 400 on 4,001 characters, Prism without notes, explicit transfer, replacement cancellation and generated-note review.
- **S1 regression** — Run `wt_4cc0d78c80a0455f980205b3ce700067` on the same JAR passed the three affected groups `listings`, `requirements` and `stale`. Save, publish, leave warnings, private text retention, delayed responses and reviewed replacements still work.

**Limits** — No open local S2 blocker. External calls were simulated. The generated-note review test supplemented a loopback response with controlled suggestion text in the browser. No actual provider model quality, live account access or hosting verification is claimed. Existing feature switches and release gates remain unchanged. Full integrated verification remains scheduled for S6.

## 10. S3 — Cards, detail and notes

**Status — Approved.** S3 addresses U3, U3a, U3b and the relevant accessibility and layout work in U7.

### Access and integration

- Marketplace, My Listings, My Requirements and Matches use shared material, company, status, location and date displays. Existing stock, reservation, budget, demand progress and trading actions use server values. **View details** opens the authorized record. Recent dashboard rows link to details and retain access to eligible matches.
- **View notes** appears only for saved nonblank text. The scrollable dialog supports keyboard navigation, Escape, focus return, retry and version changes. Both detail pages display full notes or an empty state. Original text is available with AI disabled. Mayura translation and Bulbul playback use the existing permissions, version checks and feature switches.
- Listing summaries add `hasNotes` from stored text. Marketplace and match cards fetch the authorized listing only when notes are opened. Owner cards reuse notes already returned. The protected `/requirements/:id` page uses the existing business-scoped `GET /api/v1/requirements/{id}`. Closed demand remains readable by the owning business without editing or matching actions. No new API endpoint, database migration, provider setting or lifecycle change.

### Changed files

- Frontend under `frontend/src` — new `components/InventorySummary.tsx` and `pages/RequirementDetailPage.tsx`. Updated `components/Button.tsx`, `MatchCard.tsx`, `MaterialCard.tsx`, `PageHeader.tsx`, `ReadingControls.tsx`, `pages/DashboardPage.tsx`, `ListingDetailPage.tsx`, `MatchesPage.tsx`, `MyListingsPage.tsx`, `MyRequirementsPage.tsx`, `routes/AppRoutes.tsx` and `types/marketplace.ts`.
- Backend and tests — `dto/marketplace/ListingSummary.java`, `ai/AiServiceTest.java`, `tests/stage1.mjs`, new `tests/s3.mjs`, `tests/ai1.mjs` and `tests/ai4.mjs`. The AI4 selector now targets the semantic Express interest link. This audit is the only document updated.

### Targeted verification

The existing S3 JAR in `target/s3-c8b4864e/target` matched the current listing summary change. Reused its successful package and 24 targeted Maven tests with zero failures, errors or skips. The final TypeScript and Vite production build passed with the existing large-chunk advisory.

| Isolated Chrome and PostgreSQL evidence | Result |
|---|---|
| AI1 descriptions · `wt_dd45ae3caafd4791ac52b14580e089a6` | Passed previously. Simulated translation and speech, language preference, retries, cancellation, owner and buyer views, empty notes and live changes. |
| S3 · `wt_9bc5e188f41a4cc590bebe235a63cda2` | Matches, privacy and live groups passed. Verified linked offer navigation, dashboard detail, retry, closed history, live closure and expected 403 responses for foreign requirement reads and translation. The cards group exposed Tab leaving the dialog. |
| S3 cards and live rerun · `wt_b1f4006734f94ee896283b52e7332081` | Passed after wrapping Tab and Shift+Tab and resetting the dialog when notes disappear. Verified 4,000-character text, phone and desktop fit, original-only mode, conditional links, zero detail calls on card load, one marketplace read on open, Escape, focus return, preserved filters, retry, changed text, stale translation and playback cleanup. Restoring cleared notes leaves the popup closed. |
| AI1 paging · `wt_5723390ca38545e6b4920684e48f09bf` | Passed. Search text, page and image survived reading and playback without extra image downloads or page reload. |

**Outcome** — All four S3 groups passed across focused runs. No open local S3 blocker. Actual Sarvam access and quality, physical device and screen-reader coverage, deployment qualification and the comprehensive S6 regression remain unverified. No billable calls or production access.

## 11. S4 — Safe leave and recovery

**Scope** — U4–U6. Navigation and sign-out offer Continue editing and Discard & leave. Eligible editors also offer Save draft & leave. Valid new or draft changes use the existing validated write only on request. Published, partial and scratch-only edits stay private. Failed saves keep the editor open. Hard exits still use the browser warning. Offers and profile edits never submit on leave.

**Recovery** — One private slot per user, business and editor type for new work, plus one per existing record. Reopen the same editor and choose Resume draft or Start fresh. Server reads check ownership, expiry and baseline. Conflicting versions cannot overwrite one another. Content expires 24 hours after the last write, with minute-based cleanup. Successful business saves consume the version atomically and retain a content-free retry receipt for 24 hours. Separate AI text stays private. Discard removes only the selected private version. No attachments, audio, credentials or trade context are stored by recovery.

**Changed files**

- Frontend — `context/DecisionDialog.tsx`, `components/EditorRecovery.tsx`, `OfferTermsForm.tsx`, `VoiceShell.tsx`, `layouts/AppShell.tsx`, both editor form pages, `services/viewLifecycle.ts`, `listingService.ts` and `requirementService.ts`. The profile uses the shared guard.
- Backend — `service/EditorRecovery.java`, `controller/RecoveryController.java`, `ListingController.java`, `RequirementController.java` and Flyway `V5__editor_recovery.sql`. Authenticated GET, PUT and version-specific DELETE under `/api/v1/editor-recovery/{kind}/{slot}`. Existing write APIs accept optional recovery parameters.
- Tests — `tests/s4.mjs`, `stage1.mjs`, `s1.mjs`, `stage6.mjs`, `ai3.mjs` and `ai5.mjs`. Updated existing dialog interactions for the app controls.

**Targeted verification** — All six S4 groups passed across isolated Chrome and PostgreSQL 18 runs with the packaged backend and local provider simulator.

- JAR `target/s4-8e00a6e2` built successfully. Listing and requirement service tests passed 4/4. Flyway applied V1–V5. TypeScript and Vite production build passed with the existing large-chunk advisory.
- `wt_f96e7af47e984b848831c8b412a5c82a` — Two tabs, stale stock, ownership, account switch, simulated 401, sign-out and simulated retention expiry passed. Fixed an unnecessary write on resume that could invalidate another tab. A stale tab could neither overwrite nor discard the newer copy. Published stock stayed unchanged on exit.
- `wt_e641411f22b542248563dab03fe89093` — Interruption, 375px recovery, private AI input, Resume, Start fresh, keyboard actions, failed save, lost response, single draft creation and same-record update passed. Four affected S1 groups passed for profile/availability, listings, requirements and offers/counters.

**Limits** — Recovery covers the last server-confirmed copy. An abrupt exit can lose pending keystrokes during the 450 ms delay or a failed request. Expiry was simulated in isolated data. Physical devices, screen readers, live provider access and broader regression remain outside this check. S4 approved.

## 12. S5 — Local integration and usability

**Status — Implemented. All nine targeted local groups passed across focused runs. U9 remains partially verified.** See §14 for final local verification.

**C3 integration** — Successful login and current-user reads now return the CORS-exposed `X-Market-Evaluation` header. The client checks Spring and Vite settings together. A disabled live endpoint no longer triggers repeated reconnects. A temporary stream failure still activates polling. Calendar filters, sorting and alerts require effective live and calendar support. Date enforcement remains a server decision. Unsupported bookmarked dates are disclosed and excluded from requests. Unsupported AI date suggestions require review.

**Access** — Use the local development configuration in §8 step 3. Set `LIVE_EVALUATION=true` and `CALENDAR_EVALUATION=true` on Spring, and `VITE_LIVE_EVALUATION=true` and `VITE_CALENDAR_EVALUATION=true` on Vite. Match API and CORS origins, restart and sign in. Check **Profile → Local update settings**, then **Marketplace**, **My Listings** or **Requirements → Filters**. No new credentials or schema changes. The production gate remains closed.

**Changed files**

- Backend — `controller/SessionSettings.java`, `AuthController.java`, `UserController.java` and `config/CorsConfig.java`. Existing authorization, business services, inventory transactions and Flyway V1–V5 retained.
- Frontend — `services/evaluation.ts`, `authService.ts`, `userService.ts`, `live.ts`, `calendarActivity.ts`, `context/AuthContext.tsx`, `ReadingContext.tsx`, `layouts/AppShell.tsx`, `index.css` and components `keyboard.ts`, `ConfirmDialog.tsx`, `FilterBar.tsx`, `Discovery.tsx`, `FormField.tsx`, `Pagination.tsx`, `ReadingControls.tsx`.
- Pages — Profile, Home, Admin, Dashboard, My Listings, My Requirements, both editor forms, Matches, Business Detail, Offers, Offer History, Deals and Deal Detail. Navigation now uses single links. Keyboard controls, dialog focus, touch sizing and narrow layouts were corrected.
- Tests — `tests/stage1.mjs`, `tests/s5.mjs`, `tests/e5.mjs` and this audit. The E5 selectors now address navigation links. The full E5 suite was not rerun.

**Verification** — Backend `target/s5-b3cdf68d` packaged successfully. Auth, user/business, dashboard and marketplace tests passed 11/11. Fresh isolated PostgreSQL 18 applied five migrations. TypeScript and Vite production build passed with the existing large-chunk advisory. Chrome used synthetic accounts and a loopback provider via `node tests/stage1.mjs --ai6 --only=s5`. Use separate `S5_CASES` values `off`, `mixed` and `client` for the configuration variants.

| Evidence | Result |
|---|---|
| `wt_943e33dac12d41559b469bac15583bb8`, `wt_c6348b9f986d4bf78dc0cba6d8983750`, `wt_7687c5bf537c40e48f7a8e2612b86c78` | Backend off, calendar off with live on, and client live off. Unsupported dates stayed out of requests. Original notes and manual requirement creation worked with optional AI disabled. Short-lived JWT expiry cleared the session. |
| `wt_f6b4902e6a0545769d34610e3e19f1a1` | Forced SSE interruption with real REST polling retained notes, filters, focused edits and nonzero scroll. Calendar start and expiry on clock advance and focus updated discovery without changing stored ACTIVE status or losing private AI input. A 200% zoom failure exposed a pagination overflow. |
| `wt_497e351fa5ee4301a2f7848923ffd8af` | After fixing wrapping, access, SSE, trade and paging passed. Keyboard login/navigation, dialogs, focus return, accessibility tree, sample contrast, touch controls, translated notes at 200% CSS zoom, page two and unsent filters checked. Unauthorized listing edits, recovery and offer reads returned 403. Supplier dashboard and actionable offers agreed with SQL. Accepting 30 of 100 kg reserved 30 and displayed 70 available. Cancellation restored 100. Admin removal dialog cancelled without changing data. |

**Limits** — Browser viewport checks covered 360–1280 px, including tablet and reduced height. Actual screen-reader speech, physical target devices and formal accessibility compliance remain unverified. No paid calls, external provider verification or hosting qualification. The §7 release restrictions, including D8–D11, remain in effect.

## 13. Pre-S6 activation and integrated Notes

**Approved and implemented locally with simulated provider responses.** This section supersedes the local switch defaults, Profile instructions and editor labels in §§8–12. The deployment restrictions in §7 still apply.

**Activation.** Run Spring with the `local` profile (`SPRING_PROFILES_ACTIVE=local`), an isolated database, the existing JWT configuration and server-only `SARVAM_API_KEY`. Start Vite in development mode with `VITE_API_BASE_URL` pointing at that API and matching CORS origins. Restart both and sign in. The inspected IntelliJ launch has a standard key setting. Its validity, credits and product entitlements were not tested.

- The local profile requests live and calendar evaluation and enables the eight AI switches above unless overridden. Other profiles require explicit activation.

| Area | Implementation and access |
|---|---|
| Create and edit | `ListingFormPage`, `RequirementFormPage`, `NotesField`, `TextAssist`, `AiAssistPanel`, `ConsistencyCheck` and `EditorRecovery` share recording, upload, editable previews, replacement confirmation, language selection and private recovery. Create with AI keeps the separate scratchpad when collapsed. Generating and reviewing suggestions does not publish. |
| Reading | `ReadingControls`, `InventorySummary`, `readingService.ts`, `ReadingController` and `ReadingService` use authenticated `POST /api/v1/ai/notes/translate` and `/api/v1/ai/notes/speech` for unsaved text. Saved notes retain ID, version and access checks. View notes shows company, material and complete original with optional translation and playback. |
| Discovery and trading | `MarketplaceController`, `MarketplaceService`, `InventoryQuery`, `VoiceTools`, `MarketplacePage` and `MaterialCard` exclude the whole caller business before counts and pagination. AI suggestions still use the canonical filtered query. Matches, dashboard, offer history, deal details and the global assistant reuse their authorized services. |
| Configuration and persistence | `ProfilePage`, `ReadingContext`, `evaluation.ts` and the local Spring profile control visibility. `EditorRecovery.java` accepts optional pending text previews in the existing user/business-scoped recovery JSON for 24 hours. No new table, migration or audio storage. The last confirmed copy remains the recovery boundary. |

**Focused evidence.** `MarketplaceServiceTest`, `MatchingServiceTest`, `OfferServiceTest`, `ReadingServiceTest` and `AiServiceTest` passed 22/22 with zero skips. The packaged JAR in `target/pres6-1f33d722` started on isolated PostgreSQL 18. TypeScript and the production Vite build passed with the existing bundle size advisory. `node tests/stage1.mjs --ai6 --only=pres6` runs `tests/pres6.mjs` with Chrome, synthetic accounts, a fake microphone and loopback Sarvam HTTP/WebSocket fixtures. Updated affected selectors in AI1, AI3, E7, S1–S3 and S5 scripts. Eleven targeted browser groups passed across focused runs, including four live checks. An isolated database initialization timeout was resolved on rerun.

- Both create and edit forms exercised recording, WAV upload, reviewed append and replacement, unchanged structured inputs, translation and playback controls, save and readback. Reload restored private previews. Denied microphone access, invalid audio, a 503, cancellation, late results and navigation preserved manual input. Fixed a create-to-edit refresh that could replace immediate input, a false conflict on equivalent decimal quantities and layout movement from recovery status.
- Verified saved notes in Marketplace, My Listings, My Requirements, Matches and both details. Checked normal and AI filters, counts, another member of the same business, self-offer rejection, requirement privacy, match explanations and keyboard focus return. Profile, dashboard insights, chat stock queries and consistency review passed.
- Initial suggestions, counteroffers, summary, explicit acceptance, deal audio, automatic cross-user changes, release, requirement restoration and exactly-once completion passed against API and SQL. Reused the S5 stream, polling, trade and calendar groups with the local profile. They passed, including live note refresh, stale editing protection, focus/scroll, date boundaries and dashboard reservations. Retained prior calendar alert and workflow evidence. Browser layout checks used phone, tablet and desktop widths.
- **Open** — No live provider calls. Approval, a spending cap and provider access are required. Physical devices, real microphone and language quality, assistive technology, production transport and hosting remain pending.

## 14. S6 final local verification

**Local verification complete. Release qualification remains open.** Pre-S6 was approved. S6 used isolated PostgreSQL 18 clusters, synthetic accounts, Chrome and the local provider simulator. Test records never touched a shared database. No live Sarvam calls, production access, deployment or repository publication. Google OAuth was excluded.

### Results and traceability

All CLI options below follow `node tests/stage1.mjs` with `WT_TEST_JAR` pointing to the fresh JAR. The S6 browser groups use the local profile. The production-mode test uses the default profile with optional services off.

| Check | Result |
|---|---|
| Maven offline package on JDK 21 | 74 passed, 0 failed, 0 errors, 0 skipped. Repackaged executable JAR in `target/s6-65eb82d7/target`, SHA-256 `2F8E4FAE372723C1526E08F039D4EEDB7B0491F0345275E92E354F4DAD56ABF4`. |
| Frontend | `npm run typecheck` and production build passed. One bundle exceeds the Vite advisory threshold (659 kB before gzip). Three isolation tests and one request-queue check passed. No separate npm test script. |
| Integrated Chrome, API and SQL | `node tests/stage1.mjs --ai6 --only=s6` with selected groups. 15 distinct scenarios passed across focused runs. Initial combined run passed 11 and failed 3 test assumptions. Corrected and retested all three with their preconditions, plus publication. |
| Concurrency | `--e7 --races` passed. A second incompatible approval returned 409. Each complete/cancel race yielded one success. Concurrent closure blocked both stale approvals. |
| Recovery and moderation | `--e7 --recovery` passed provider failure, manual editing, listing loading and retry, live moderation, denied access and real short-lived JWT expiry. |
| Migration and disabled services | `--ai6 --upgrade` passed the populated upgrade, production browser and zero-call checks. Fresh cluster startup also verified V1–V5. |
| Calendar and recovery | `--e6 --push` passed five groups including three-day warnings, hidden tab recovery, deduplication, privacy, unchanged image downloads, rollback and paging. The forced HTTP 500 was the intended rollback case. |

**Corrections.** Added `tests/s6.mjs`, connected the local profile in `tests/stage1.mjs`, extended migration checks in `tests/ai6.mjs` and updated `tests/s5.mjs` for developer-only diagnostics. The account check now expects Home after default login. `tests/pres6.mjs` scopes the My Listings fixture to Copper when other pages have seeded stock. These failures were in the harness. No application source, transaction logic or schema correction was required.

### Business workflows and integration

| Workflow | Local evidence | Status |
|---|---|---|
| Identity | Registration, password login, protected routes, dirty sign-out guard, logout, session expiry and persistence of account and business names. Diagnostics scoped to development. OAuth excluded. | Passed locally |
| Supply | Draft create and update, persisted Notes, date window, publication, pause and visibility, quantities and owner controls. Prior image replacement, rollback and restart evidence remains applicable. | Passed locally |
| Demand | Draft create and update, publication, dates, outstanding quantity after acceptance, cancellation, completion and closed record removal. | Passed locally |
| Discovery | Keyword query, AI proposal review, city/category filters, ordering, pagination and counts. Another user from the publishing business sees its stock under My Listings. Marketplace and Matches exclude it and self-offers return 403. | Passed locally |
| Matching | Deterministic eligibility and ranking service tests, own-business exclusion, linked negotiation suppression and restoration of eligible matches. | Passed locally |
| Negotiation | Initial offer, rejection, withdrawal, counter, participant action changes and explicit acceptance. Pending terms created zero deals. | Passed locally |
| Inventory and coverage | Compared API quantities and SQL confirmed reservations before and after acceptance, release and completion. Second completion returned 409. Concurrent acceptance, linked suppliers, cancellation versus completion and closure while blocked passed. | Passed locally |
| Dashboard | KPI destination and incoming-offer changes, stock, confirmed deals, linked demand and grounded insight values. | Passed locally |
| Recovery | Private server copy restored the reviewed preview. Navigation and conflicting remote edits kept the local text. Unauthorized recovery access returned 403. Prior S4 replay and expiry checks apply. | Passed locally |
| Calendar | Date filtering, activation, expiry and notifications. The live clock run checked the three-day rule, session deduplication and hidden tab recovery. | Passed locally |
| Interface | Checked phone, tablet, desktop, keyboard focus and dialog operation, zoom, horizontal overflow, error, retry, loading, empty and success paths. | Partial — Chrome layouts and controls only. Physical devices, screen readers and formal compliance remain unverified. |
| Deployment build | Production-mode SPA with disabled optional services, manual listing and offer, moderation and zero provider requests. Upgraded a populated V3 fixture through V5 without changing the baseline listing. | Passed locally |

### AI availability and integration

All results below use synthetic data with loopback provider responses. They verify application behavior, request paths and validation. The four form and six saved-view checks ran in S6. Prior evidence is identified below. These tests do not establish provider entitlement, output quality or production availability.

| Feature | Module and verified behavior | Configured integration |
|---|---|---|
| 1. Speech input | Record, stop, cancel, upload and review a transcript in Notes or drafting. Denied microphone, invalid audio and failed transcription retain manual text. | Saaras `saaras:v4` |
| 2. Input translation | Translate the drafting transcript, preview and explicitly replace private input. | `mayura:v1` |
| 3. Draft generation | Collapse and reopen without losing text, review suggestions, apply or keep manual entries. | `sarvam-105b` |
| 4. Match explanation | Explain an actual eligible match using calculated factors. | `sarvam-105b` |
| 5. Multilingual Notes | Editable previews in the four editors. Read-only original and translation in Marketplace, My Listings, My Requirements, Matches and both detail views. | `mayura:v1` |
| 6. Speech playback | Original and translated Notes and deal details with pause, resume and stop. | `bulbul:v4-flash` |
| 7. Marketplace interpretation | Apply suggested filters through the canonical marketplace query. | `sarvam-105b` |
| 8. Dashboard insights | Results use authorized business quantities. | `sarvam-105b` |
| 9. Consistency | Optional check and dismissal in an existing listing. Prior AI3 evidence covers requirements. | `sarvam-prism` |
| 11. Negotiation | Suggest initial and counter terms, review and summarize. Only explicit user actions submit or accept. | Token Factory `sarvam-105b-conversations` |
| 12. Conversational assistant | Authenticated simulated session and stock query, navigation, draft transfer and cancellation. | Scoped tools, Saaras, 105B and optional Bulbul |

### Synchronization and release boundary

- **SSE and fallback** — A supplier edit refreshed Marketplace and its open Notes dialog, invalidated an old translation and warned a second editor. Search text, applied filters, focused field, scroll and unsaved edits survived. The stream and forced polling cases passed. A forced connection failure followed by reconnection restored the stream and the next stock change was visible. Page two and an open filter dialog retained unapplied input.
- **Cross-user actions** — My Listings and My Requirements reflected reservation and release, Matches removed and restored a negotiating pair, the other side saw offer actions change after rejection, withdrawal and counteroffer, and the deal view reflected remote cancellation. Dashboard counts tracked an incoming bid and acceptance. Checked navigation entries and targeted refreshes on the exercised pages. This is local functional evidence only.
- **Before live use** — Follow §13 for the local profile, database, JWT, CORS and feature settings. The ordinary server key was configured in the inspected IDE launch. Entitlements, credits, language quality and live API responses are unverified. Obtain explicit approval and a spending limit before external tests.
- **Before release** — Retain E1 data review and migration rollback requirements. D8 needs representative staging for proxy behavior, capacity, reconnect and multiple instances. D9 remains contextual notifications only. D10 requires durable private images with restore evidence. D11 needs security review and owner authorization. Complete physical-device and assistive-technology checks. Production readiness is unconfirmed.
