# WasteTrade AI — Implementation master plan

## Purpose and boundaries

This is a plan for correcting the existing application. It does not authorize implementation by itself. The approved WasteTrade-AI-Architecture.md remains the source of truth. Keep React/TypeScript, Spring Boot, PostgreSQL, Flyway, the six core tables and the existing deployment model. Prefer targeted changes to the existing layers. No security testing is in scope.

The earlier audit was a source review. Code-confirmed means a behavior or missing condition is visible in source. It does not mean the reported production symptom was reproduced. WT-05 and the failure/deployment impact of WT-10 remain suspected. WT-07, WT-08 and WT-09 also need product decisions. All issues remain open.

## Baseline and constraints

- Frontend `npm.cmd run typecheck` and `npm.cmd run build` passed.
- With the direct JDK selected, `mvn.cmd -o -DskipTests package` passed with incremental compilation and tests skipped. Maven 3.9.14 ran on Java 25.0.2. The project targets Java 21.
- Default Java launcher checks timed out. Selecting the direct JDK restored startup. The original wrapper's internal wait was not traced.
- Functional Maven tests failed before execution. Surefire's JUnit provider was cached under a different repository ID, offline resolution failed, and an online attempt could not write a tracking file in the user Maven cache. A temporary mirror settings retry also failed to resolve cached import POMs. No backend tests passed in this audit.
- PostgreSQL migrations, concurrent transactions, browser journeys, actual API responses, deployed settings, image durability and Sarvam calls remain unverified. No production data was used.

## Reported problems and coverage

| Reported problem | Planned stages |
|---|---|
| Closed or removed listings remain visible | 2, 5, 6 |
| Zero-quantity listings remain visible | 2, 4, 7 |
| Other users' actions do not update the UI automatically | 5 |
| Offers and recommendations show stale information | 3, 4, 5 |
| Changes appear only after navigating away and returning | 5, 6 |
| Affected pages update without full-page reloads | 5, 6 |

## Issue coverage

| Issue | Evidence and planned resolution | Stages |
|---|---|---|
| WT-01 | Code-confirmed status-only discovery and zero-stock status retention. Filter available stock before pagination. | 2 |
| WT-02 | Code-confirmed missing cross-session refresh. Add scoped automatic refresh. | 5 |
| WT-03 | Code-confirmed pending offers can survive closure/removal. Define lifecycle and active views. | 4 |
| WT-04 | Code-confirmed offer action checks status but not available quantity. | 2, 4 |
| WT-05 | Possible stale response ordering; reproduce before declaring fixed. | 6 |
| WT-06 | Code-confirmed dashboard counts only first 50 matches per requirement. Count distinct across all. | 7 |
| WT-07 | Code-confirmed missing requirement status checks; policy needs agreement. | 3, 4 |
| WT-08 | Status counts and available quantities differ by definition; UI impact unverified. | 2, 7 |
| WT-09 | No dedicated notification inbox or transaction-history page found. Clarify scope. | 7 |
| WT-10 | File deletion precedes commit; failure outcome and deployment durability untested. | 8 |

| WT-11 | ListingService.update writes submitted quantity after locking. An older editor can restore sold stock. Require a precondition on edits. | 2, 4 |
| WT-12 | MyListingsPage sends remainingQuantity and other old fields on pause/resume. Change only the intended state. | 2 |
| WT-13 | OfferService and DealService read detailed entities before locking. Stale managed state and concurrent transition failures need PostgreSQL reproduction. | 1, 4 |
| WT-14 | MatchingService has no negotiation or acceptance suppression rule. Agree when the same pair can be recommended again. | 3, 4, 7 |
| WT-15 | Matching compares original demand. Define partial and full coverage, compatible units, unlinked trades and competing suppliers. | 3, 4, 7 |
| WT-16 | Cancellation releases supply in source. Demand recovery and cross-view restoration need a policy and runtime proof. | 2, 3, 4, 5 |
| WT-17 | RequirementService allows active edits. Offer linking checks ownership without full lifecycle or compatibility validation. | 3, 4 |
| WT-18 | MatchesPage fetches requirements page 0, size 50 and may substitute another selection. | 3, 5 |
| WT-19 | AiService.explain searches only the first 50 matches. MatchCard can retain an explanation after inputs change. | 3, 5, 6 |
| WT-20 | OffersPage and OfferHistoryPage infer actions from proposer and status. Separate latest actionable threads from revisions and restrict each action. | 4, 7 |
| WT-21 | DashboardPage links pending and active metrics to broad lists and a distinct union to one requirement. | 7 |
| WT-22 | ListingService.deleteDraft removes the image before commit. Concurrent replacement also lacks the same locking path. Actual loss unverified. | 8 |
| WT-23 | Automatic invalidation is missing across modules, including same-business editors, admin, profiles, images and explanations. | 5, 6 |
| WT-24 | OfferHistoryPage navigates and explicitly reloads after a counter. Conditional loading can unmount results. Measure duplicate reads, flicker and image churn. | 5, 6 |
| WT-25 | ListingDetailPage retains previous data on errors. A newly forbidden detail can leave stale actions rendered. | 2, 5, 6 |
| WT-26 | DashboardService calculates ranked matches per requirement. Refresh cost at scale is unknown. | 1, 5, 7 |

**Evidence convention.** The register lists 26 open issues. Source observations identify code paths, risks describe possible outcomes, and proposed rules require decisions. No production failure, deployed setting, explicit document reload or concurrency result is inferred from source. Fresh discovery already checks ACTIVE. A stale open screen, a new API response and a history entry must be diagnosed separately. The previous baseline above is historical only.

## Execution and ownership

This file is the sole corrective work plan and evidence tracker for Antigravity. [The architecture](WasteTrade-AI-Architecture.md) governs the design. Its original development roadmap is not being restarted. Stage 2 was authorized by the owner after the baseline rerun. Stage 3 was authorized after a passing Stage 2 rerun. Stage 4 passed independent review. The owner authorized local D8 evaluation. Stages 5–7 passed independent local verification. The owner authorized Stage 8; deployment-specific storage acceptance remains deferred because no staging environment is available.

1. The owner authorizes one stage and resolves its decisions. Antigravity records the revision, scope, fixtures, intended contracts and expected observations here before work. Ensure the working checkout contains this plan.
2. Antigravity coordinates service, repository, DTO, TypeScript, UI and test changes in the same stage. Validate the integrated journey with the real API. Keep JWT sessions, business ownership, immutable history, decimal strings, explicit publication, deterministic Java scoring and optional AI assistance. Preserve unrelated working code.
3. Antigravity submits evidence for each issue. Codex independently inspects the diff, repeats critical checks against that revision and compares UI, API and persisted state. Record discrepancies, rerun after corrections and retain unresolved blockers. An implementation report alone cannot establish verification.
4. The owner explicitly approves progression after Codex verifies the exit criteria. No automatic advancement, production writes, penetration testing, deployment or release authorization follows from this plan. Keep evidence in this file without credentials, tokens, personal data or raw AI inputs.

### Business definitions and pending owner decisions

All defaults below are proposals. Record the selected option, exceptions, approver and date before the indicated stage. A decision changing the original architecture needs separate design approval.

| Gate | Recommended default for approval | Required before |
|---|---|---|
| D1 | Use Java 21, isolated PostgreSQL, independent browser profiles and a minimal agreed frontend test runner. Establish load fixtures and inspect storage prerequisites early. | 1 |
| D2 | Published means ACTIVE. Discovery requires positive available stock. Allow zero in drafts, reject zero on publish, hide exhausted stock, allow intentional restocking of nonterminal records only. Sort quantity by available stock with ID ties. | 2 |
| D3 | Prefer a narrow pause/resume command and a server-checked revision for edits. Agree compatibility, conflict response and any forward migration. | 2 |
| D4 | Active requirements only. One current pending thread per linked buyer, requirement and listing. Show negotiating pairs separately. Suppress accepted pairs while confirmed or completed, even with excess supply. For partial coverage allow other suppliers by default. Decide whether repeat purchases from the same supplier need an explicit action. | 3 |
| D5 | Confirmed quantities cover demand provisionally, completed quantities fulfill it permanently. Cancelled deals contribute zero. Cap new linked acceptance at outstanding demand. Unlinked trades never consume demand. Confirm whether overbuying or independent recurring demand is required. | 3 |
| D6 | Freeze material, category and unit after linked negotiations. Block quantity below covered demand. Revalidate other edits. Keep price a scoring factor unless explicitly made binding. No automatic reopening of CLOSED requirements. | 3 |
| D7 | Preserve pending history on closure. Prevent new binding actions on invalid or closed records. Permit authorized dismissal by reject or withdraw. Allow a valid smaller counter on partial stock. Preserve either participant's ability to complete or cancel confirmed deals. | 4 |
| D8 | Prefer authenticated SSE if the measurements below pass. Approve latency, load, fallback and deployment topology before enabling automatic updates. | 5 |
| D9 | Count actionable incoming negotiations, published listings and distinct eligible supply separately. Use existing history and a pending activity shortcut. Defer a persistent inbox. | 2 for labels, 4 for actions, 7 for final destinations |
| D10 | Verify durable mounted storage, recovery, backup ownership and safe orphan retention before enabling cleanup. | 8 |
| D11 | Require all functional gates and separate operational and qualified release review. | 9 exit |

A recommendation is computed eligibility, a negotiation is a chain of proposals, and a deal records accepted terms. Keep closed, removed, invalid, exhausted and superseded records out of applicable active views. Keep owner, participant and administrative history available within existing permissions. Label temporarily fully reserved stock separately from zero remaining stock. A confirmed reservation and a completed trade must never count twice.

## Delivery rules

Each feature is delivered across its relevant backend, API, database and frontend layers. Agree on response fields and error behavior before parallel work, then integrate against the real API. Keep `/api/v1` contracts compatible where possible. Use existing error envelopes and 400 for invalid input, 404 for missing records and 409 for conflicting state. Preserve user input on failure. Never use full-page reload for synchronization.

For each stage record implementation, automated test success, integration verification and runtime verification separately. A written change alone does not complete a stage. Use isolated test data and PostgreSQL for transaction tests. No production data changes. Record blockers and evidence in the tracker at the end of this document.

Stages are sequential. Advance only after the preceding exit gate passes and its evidence is recorded. A blocker pauses dependent work. The owner may authorize independent planning work, but a recorded failure does not satisfy an exit gate. Coordinate backend and frontend work against the existing contracts below and the stage-specific decisions before parallel implementation. Keep migrations forward-only and use isolated databases for verification.

### Contract handoff

The following is the existing API baseline checked against the controllers and DTOs. Paths are relative to `/api/v1`. At each feature handoff, record the exact request/response fields, transitions, errors, UI behavior, compatibility and integration evidence in the tracker. Any proposed field or endpoint change requires explicit review; do not assume it already exists.

| Endpoint | Request and response | Behavior and UI |
|---|---|---|
| GET /marketplace | q, category, minPrice, maxPrice, minQuantity, minQuality, city, sort, page, size as query parameters; PageResponse of ListingSummary | Filter before paging; summary includes availableQuantity, pricePerUnit, unit. Refresh current query and show empty/retry states. |
| POST /listings; PUT /listings/{id} | Existing listing fields plus numeric revision required on PUT | POST creates DRAFT. ListingResponse includes revision. Missing or stale revision, status change via PUT or quantity below confirmed stock returns 409. |
| POST /listings/{id}/pause or /resume | No request body, returns ListingResponse | Owner only, ACTIVE to PAUSED or reverse. No inventory fields submitted. |
| GET /listings/{id}; GET /listings/mine | ID or page, size and optional scope (all, published, available); ListingResponse or PageResponse of ListingResponse | Preserve owner history. Detail actions depend on current status and stock. |
| POST /listings/{id}/publish; POST /listings/{id}/close | ConfirmRequest with confirmed for publish, no body for close; ListingResponse | Publish DRAFT to ACTIVE, close according to lifecycle rules. Refetch affected views. |
| GET /requirements; GET /requirements/{id}; POST /requirements; PUT /requirements/{id} | Pagination with optional status filter or RequirementRequest with category, material, unit, quantity, minimumQuality, minPrice, maxPrice, location, latitude, longitude, description; RequirementResponse or page | Responses include confirmedQuantity, completedQuantity, outstandingQuantity, reviewRequired, termsLocked and pendingOfferIds. Keep input on validation errors. |
| POST /requirements/{id}/publish; POST /requirements/{id}/close | ConfirmRequest with confirmed for publish, no body for close; RequirementResponse | DRAFT to ACTIVE, or close per service rules. Refresh selector and matches. |
| GET /matches | requirementId, page, size; PageResponse of MatchResponse | listing, score, distanceKm, distanceKnown, factors. Only ACTIVE. Inactive returns 409. Fulfilled or review-required demand returns no actionable results. |
| POST /offers; POST /offers/{id}/counter | OfferRequest with listingId, optional requirementId, quantity, pricePerUnit; CounterRequest with quantity, pricePerUnit; OfferResponse | Create PENDING or supersede the prior revision and create PENDING. Disable duplicate submission. |
| GET /offers; GET /offers/{id} | direction, page, size, optional actionable=true, role=all/supplier/buyer, listingId or ID | OfferResponse adds threadId, availableQuantity, maxQuantity, reason, actionable, canAccept, canCounter, canReject and canWithdraw. History returns currentOfferId and revisions with permissions. Without actionable=true the API preserves history. |
| POST /offers/{id}/accept; /reject; /withdraw | No body; DealResponse for accept, OfferResponse otherwise | Accept creates CONFIRMED deal; reject/withdraw change pending state. On 409 refresh state and retain entered terms. |
| GET /deals; GET /deals/{id}; POST /deals/{id}/complete; /cancel | Pagination or ID, no action body; page or DealResponse | CONFIRMED to COMPLETED or CANCELLED. Show stock and status from response. |
| GET /dashboard | No body; DashboardResponse with supplier and buyer summaries | Use existing counts and recent lists; agree metric definitions before changing interpretation. |
| POST /listings/{id}/image; GET /listings/{id}/image | Multipart file part named file; ImageResponse with listingId, imageUrl, contentType, sizeBytes; GET returns image bytes | Replace image reference on commit; retain previous usable image on failure. |

PageResponse contains items, page, size and totalElements. ErrorResponse contains timestamp, status, code, message, path and optional fieldErrors. Record observed status codes and response examples in integration tests. A 400 validation error preserves form fields, a 404 explains missing data and a 409 prompts a state refresh. Any additional action-eligibility data is a proposed contract change, subject to approval, not an existing response field.

## Stage 1 — Reproducible verification baseline

### A. Objective
Establish a reliable build and functional test environment before changing inventory behavior.

### B. Problems addressed
Enables verification of all WT issues, especially transaction consistency and the reported multi-user failures.

### C. Features
1. Select a working JDK and resolve Maven cache/provider access.
2. Establish isolated PostgreSQL integration fixtures and a two-session browser journey.
3. Record baseline frontend and backend results.

### D. Backend implementation
Use the existing Maven project and service tests. Verify ListingService, OfferService and DealService transitions with separate PostgreSQL transactions. Check Flyway on an empty test database and JPA validation. Add functional integration tests where missing, without changing business behavior in this stage.

### E. Frontend implementation
Use existing TypeScript and Vite scripts. Establish repeatable local journeys for marketplace, listing details, offers and deals. Add focused component tests only with an agreed test setup if no suitable infrastructure exists. Keep the app unchanged for baseline measurement.

### F. Database and API integration
Use an isolated database and documented environment values. Apply migrations only to that database. Capture actual response envelopes for representative read and mutation flows. Avoid changing the schema or public API merely for testing.

### G. Implementation sequence
1. Verify Java 21 against the architecture and pom.xml target. Record java and Maven versions and JAVA_HOME. Java 25 packaging is historical evidence only. Reproduce launcher and Surefire failures with bounded commands.
2. Resolve the cache permission and repository-ID mismatch using an approved writable Maven cache and normal repository configuration. Run functional unit tests and record executed counts and failures.
3. Prepare an isolated PostgreSQL database, apply Flyway migrations, validate JPA mappings and run separate-transaction tests for reservations, completion and cancellation.
4. Run frontend typecheck/build and available functional tests. Record baseline two-session browser results and API response examples.

### H. Edge cases
Unavailable dependencies, failed migration, duplicate acceptance, concurrent buyers, interrupted requests and failed commits. Record failures and do not treat skipped tests as passed.

### I. Testing
Run Maven compilation, relevant unit and PostgreSQL integration tests, frontend typecheck/build and baseline two-session journeys. Verify reservations after competing acceptance, completion and cancellation.

### J. Acceptance criteria
Java 21 and Maven start reliably, both builds and mandatory controls pass, Flyway and mappings succeed on isolated PostgreSQL and browser journeys are reproducible. Record commands, versions, counts and evidence. Block Stage 2 if stock or transaction verification cannot run. Apply the known-defect classification below. Skipped and failing checks never count as passes.

### Stage 1 implementation and verification requirements

**Associated issues** — WT-01 through WT-26, especially WT-05, WT-10, WT-13 and WT-26.

**Prerequisites and functionality to preserve** — Owner authorization and D1. Preserve all existing application behavior, V1, test fixtures and public contracts.

**Business rules and integration** — Separate four outcomes in the baseline. Infrastructure failures include missing dependencies, unusable Java, unavailable isolated PostgreSQL or browser access, failed migrations and unexecuted tests. These block the gate. Required green controls include successful builds, mappings, constraints, ordinary reserve/complete/cancel arithmetic, rollback and reliable execution of separate transactions. Unexpected failures block pending diagnosis. A deterministic failure specifically reproducing a registered defect may remain open only with fixture, expected and observed result, owning stage and explicit Codex and owner classification. Keep it visible and require it to pass in the owning stage. Never waive an unexplained stock invariant failure.

**UI, environment and blockers** — Use a supplier, two buyers, an admin and a second supplier member in separate profiles. Capture fresh versus already-open reads, actual 403/409 examples, document navigation, request counts, dashboard latency and query counts at 0, 51 and overlapping 100+ records. Check available Java 21 and database tooling, Docker service if used, storage mount and staging access without assuming they work.

**Regression and independent verification** — Repeat a clean migration, one independent transaction race and both a passing control and a known reproduction if available. Verify no business changes and reconcile all test counts.

### K. Completion checklist
- [x] JDK and Maven startup verified
- [x] Functional tests executed and results recorded
- [x] Isolated PostgreSQL migration and concurrency checks recorded
- [x] Frontend build and two-session baseline recorded

### L. Next-stage dependency
Proceed to Stage 2 only after the exit gate passes. Record blockers and pause dependent implementation if it does not. Do not infer database correctness from the package build.

**Stage 1 approval gate.** Antigravity must complete the checklist and attach results here. Codex must independently verify the regression checks and acceptance criteria on the submitted revision. Stop until the owner explicitly authorizes Stage 2.

## Stage 2 — Listing availability and inventory visibility

### A. Objective
Show only currently available supply in discovery and prevent offers against exhausted listings while retaining historical records.

### B. Problems addressed
WT-01, WT-04 and the availability definition in WT-08. Covers closed/removed and zero-quantity visibility.

### C. Features
1. Centralize available quantity as remaining stock minus confirmed reservations.
2. Filter discovery by positive availability before pagination.
3. Align listing details, owner inventory and dashboard labels with the same definition.

### D. Backend implementation
Inspect MarketplaceController, ListingController and DashboardController. Update MarketplaceService specification and ListingRepository queries to require ACTIVE and positive available quantity. Reuse DealRepository reservation aggregation. Keep ListingService create/edit/publish/pause/close and AdminService removal consistent. DealService completion subtracts agreed stock; cancellation releases reservations. Retain the listing lock across inventory-changing transactions. Validate edits against confirmed reservations and reject conflicting transitions with 409. ListingResponse and ListingSummary must expose consistent quantities.

### E. Frontend implementation
Update MarketplacePage, MaterialCard, ListingDetailPage, MyListingsPage and dashboard inventory display. Use listingService and marketplaceService responses for quantity and state. Hide or disable Express interest when unavailable, with an explanation. Preserve owner history and filters. Show loading, no results, retry and successful lifecycle feedback. Refetch affected data after actions without page reload.

### F. Database and API integration
Reuse listings, offers and deals. No new inventory table. Available quantity = remaining quantity − sum of quantities on CONFIRMED deals for the listing. Remaining quantity includes reserved unsold stock. Use exact decimal arithmetic in the listing unit and validate nonnegative values and reservation bounds. ListingResponse exposes remainingQuantity, reservedQuantity and availableQuantity; ListingSummary exposes availableQuantity.

Temporary full reservation gives zero available quantity while remaining stock is positive. Cancellation changes the deal to CANCELLED and releases the reservation without subtracting stock. Completion subtracts agreed quantity from remaining stock and changes the deal to COMPLETED in the same transaction, removing its reservation. Permanent exhaustion means remaining stock is zero. CLOSED and REMOVED are explicit lifecycle states and remain excluded even if stock is positive. Preserve history for all cases.

Prefer treating ACTIVE as published and deriving availability for temporary reservations. The owner must approve the permanent-exhaustion transition and whether restocking can reactivate it before status changes. Filter ACTIVE and positive availability before pagination and use the same predicate for totals. Define quantity_desc against available quantity if approved, with a stable ID tie-breaker. Keep units separate for aggregate stock.

### G. Implementation sequence
1. Obtain owner approval for published, temporary reservation and permanent exhaustion semantics.
2. Implement query, sorting and transactional rules with tests against PostgreSQL.
3. Align DTO values and published/available dashboard labels and destinations.
4. Integrate UI actions and feedback, then verify pagination, cancellation and completion.

### H. Edge cases
Full and partial reservations, cancellation restoring stock, completion to zero, manual pause, close/remove during viewing, concurrent edits and reservations, and empty last page after removal.

### I. Testing
Test repository filters with PostgreSQL, service transitions and concurrent reservations. Test cards and action eligibility for zero stock. Run a supplier-to-buyer journey comparing marketplace, detail, inventory and dashboard values.

### J. Acceptance criteria
Fresh discovery excludes closed, removed and zero-available listings with correct totals. History remains accessible. No positive offer can be submitted against zero stock.

### Stage 2 implementation and verification requirements

**Associated issues** — WT-01, WT-04, WT-08, WT-11, WT-12, WT-16, WT-25.

**Prerequisites and functionality to preserve** — Verified Stage 1 and D2–D3 plus metric labels. Preserve active status filtering, business ownership, immutable material/unit after offers, admin history and existing deal access.

**Business rules and integration** — Require a server-checked edit precondition under the listing lock. A lock alone permits an old payload to restore sold units. Agree how old clients are handled without an unconditional overwrite path. A status-only request must never rewrite stock, price, image or description. If using a revision column, migrate forward and verify every relevant writer advances it. Validate publication independently of draft validation. Check consistent reads between page membership, totals and reservation summaries during concurrent commits.

**UI, environment and blockers** — On stale save return the agreed conflict, show current stock and retain draft values for deliberate reconciliation. Treat 403 for newly unavailable non-owner detail and 404 for missing data as unavailable. Remove stale actions immediately. Block verification without PostgreSQL and two independent clients.

**Regression and independent verification** — Start with 100 kg in an open editor. Complete 40 elsewhere. Pause and resume from the old list and attempt an old save. Database stock stays 60 until intentional restocking. Verify full reservation hides supply, cancellation restores it only if active, and mixed-stock sorting, no filter, minQuantity=0 and last-page totals agree.

### K. Completion checklist
- [x] Availability calculation and query verified
- [x] Lifecycle and quantity responses aligned
- [x] Marketplace, detail and inventory states integrated
- [x] Concurrent and cancellation journeys verified

### L. Next-stage dependency
Matching and negotiation must use the same availability definition established here.

**Stage 2 approval gate.** Antigravity must complete the checklist and attach results here. Codex must independently verify the regression checks and acceptance criteria on the submitted revision. Stop until the owner explicitly authorizes Stage 3.

## Stage 3 — Requirement and matching lifecycle

### A. Objective
Return current, eligible matches for usable buyer requirements and retain historical requirements.

### B. Problems addressed
WT-07 and the matching aspect of stale recommendations. Match freshness also depends on Stage 5.

### C. Features
1. Define which requirement states support matching and new offer links.
2. Apply consistent eligibility and score calculations to current available supply.
3. Present current match results and clear empty or unavailable states.

### D. Backend implementation
Inspect RequirementController, MatchController, RequirementService, MatchingService and RequirementRepository. Keep deterministic material, category, unit, quality and quantity gates and stable score ordering. Validate the requirement state before matching. Coordinate the linked-requirement checks with OfferService in Stage 4. Preserve MatchResponse score factors and unknown-distance handling. Return a clear conflict for a closed requirement if the agreed policy disallows matching.

### E. Frontend implementation
Update MyRequirementsPage, RequirementFormPage, MatchesPage, MatchCard and requirementService/matchingService as needed. Offer active requirements for new matching, preserve history access and reset pagination on selection. Explain no matches and retry failures. Retain unsaved edits. Refetch after publish/close and use Stage 5 refresh for changes by others.

### F. Database and API integration
Reuse requirements and listings. Keep `GET /api/v1/matches?requirementId=...` and existing requirement endpoints. No match table is needed.

Proposed lifecycle matrix for owner approval before Stage 3 implementation

| State | View and edit | Match | Create linked offer |
|---|---|---|---|
| DRAFT | View and edit; publish to ACTIVE | No actionable matches; draft preview only if approved | No |
| ACTIVE | View and edit under existing rules; close | Yes, with current eligible stock | Yes, subject to Stage 4 checks |
| CLOSED | View history; no edit | No new actionable matches | No |

The current code does not enforce all these restrictions. The owner must approve whether draft previews are needed and the treatment of existing offers after closure. Record the decision before changing validation or selectors. Stage 4 applies it to counter and acceptance as well. Compare quantities in compatible units without rounding across eligibility boundaries.

### G. Implementation sequence
Agree lifecycle policy, update service validation and tests, integrate selector and error states, then verify results against known supply.

### H. Edge cases
Requirement closes while selected, zero stock, incompatible units, equivalent mass units, missing coordinates and no eligible listings.

### I. Testing
Test lifecycle states, exact conversions, eligibility, deterministic ties and paging. Test selector changes and stale selection in React. Compare API and UI against a controlled requirement/listing pair.

### J. Acceptance criteria
Only permitted requirement states produce new actionable matches. Results reflect available quantity and retain explainable scores. Closed records remain readable where appropriate.

### Stage 3 implementation and verification requirements

**Associated issues** — WT-07, WT-14, WT-15, WT-16, WT-17, WT-18, WT-19.

**Prerequisites and functionality to preserve** — Verified Stage 2 and D4–D6. Preserve original deterministic factors, unknown distance, price ranking, unit conversions, history and optional AI.

**Business rules and integration** — Under approved rules derive outstanding = max(0, requested − confirmed linked quantity − completed linked quantity) in the requirement unit. Convert KG and TONNE exactly and never mix PIECE with mass. Flag existing overcoverage for review. A pending thread reserves no demand. Filter eligible supply against outstanding demand before ranking and paging. Apply the approved pair rules and exclude zero outstanding demand. Completion moves coverage once. Cancellation restores only still-valid supply and demand. Reject or withdrawal permits reconsideration when eligible.

**UI, environment and blockers** — Use a paginated active selector and resolve a linked ID independently of page zero. Never silently replace a closed, missing or unauthorized selection. Update Find matches and dashboard links. Share a single-pair evaluator with AI explanation and dashboard eligibility. Validate ownership and current compatibility before contacting the provider. Key explanations by requirement, listing and relevant factors. Block live-provider claims without credentials and controlled staging access.

**Regression and independent verification** — For 100 kg requested, confirm 40, confirm another 60, cancel the latter and complete the first. Assert outstanding 60, 0, 60, 60 and correct pair visibility. Check an unlinked deal, a blocked incompatible edit, the 51st requirement and a rank-51 explanation with a stub. Verify manual use after provider failure.

### K. Completion checklist
- [x] Requirement lifecycle policy recorded
- [x] Match eligibility and score tests pass
- [x] Selector, empty and error states integrated
- [x] Known-data journey verified

### L. Next-stage dependency
Offer linking in Stage 4 uses the agreed requirement and availability rules.

**Stage 3 approval gate.** Antigravity must complete the checklist and attach results here. Codex must independently verify the regression checks and acceptance criteria on the submitted revision. Stop until the owner explicitly authorizes Stage 4.

## Stage 4 — Offers, deals and reservation lifecycle

### A. Objective
Make negotiation actions, stock reservations and historical deal views consistent through acceptance, completion and cancellation.

### B. Problems addressed
WT-03, WT-04 and WT-07. Addresses stale pending recommendations and zero-stock offer forms, with cross-user delivery completed in Stage 5.

### C. Features
1. Define pending-offer handling when listings close, are removed or become unavailable.
2. Validate and serialize offer actions and stock reservations.
3. Show latest actionable revisions and deal history consistently.

### D. Backend implementation
Inspect OfferController, DealController, OfferService, DealService, OfferRepository and DealRepository. In `OfferService.lockListingForOffer()` and `DealService.lockListingForDeal()`, the current paths load a detailed offer/deal before obtaining the listing lock. `findDetailedOrThrow()` may return an already managed entity from the JPA persistence context. A second query alone does not guarantee fresh fields. This is a source-based concurrency concern, not a reproduced production failure.

Prefer resolving only the listing ID before locking, then acquiring the listing lock and loading fresh listing, offer and deal state. If an entity was already managed, explicitly refresh it under the lock or use another verified approach. Recheck pending/latest revision, deal status, listing status, current reservations and linked requirement state inside the transaction. Use the listing-first lock order for all inventory changes; agree a consistent order for any additional requirement locks needed to coordinate closure. Verify actual PostgreSQL behavior. Preserve unique deal links and immutable terms. Return 409 for conflicting state or stock.

Before implementation, obtain the owner's pending-offer policy. Recommended option for approval is to retain PENDING history while deriving whether an action is currently possible. Closure/removal makes the offer non-actionable; temporary reservation may make it actionable again if stock returns. If the owner selects a terminal transition instead, specify the existing status or approve a forward migration. Never silently reject on a participant's behalf. Apply the chosen policy consistently to actions, pending lists and dashboard counts.

### E. Frontend implementation
Update OffersPage, OfferHistoryPage, OfferTermsForm, ListingDetailPage, DealsPage, DealDetailPage and offerService/dealService. Separate actionable pending items from history using agreed response state. Disable duplicate submissions, show stock conflicts and refresh affected details. Keep counteroffer input on failure. Navigate to the created deal on acceptance and show completion/cancellation feedback.

If availability changes while an offer form is open, retain the entered quantity and price, show the current availability and disable invalid submission. On 409 refetch authoritative state and explain the conflict. Allow revision or dismissal when appropriate. After an ambiguous network failure, check current state before retrying a mutation.

### F. Database and API integration
Reuse offers and deals, including predecessor and unique offer links. Keep existing create, counter, accept, reject, withdraw, complete and cancel endpoints. Agree any additional availability fields before implementation. A new terminal status would require an approved forward migration and compatible DTO changes.

The existing OfferResponse has status, listingStatus and dealId, but no complete action-eligibility or unavailable-reason field. OfferHistoryResponse has currentOfferId and revisions. For the proposed non-actionable policy, agree how the client obtains current eligibility and the reason before implementing. Reuse existing fields only if sufficient; otherwise approve an additive contract and document its exact fields and compatibility. Re-evaluate linked requirement state at create, counter and accept. For a requirement closed after offer creation, the owner must decide whether existing pending offers can proceed. Existing confirmed deals retain their history.

### G. Implementation sequence
Agree pending-offer policy; implement transaction and query behavior; update response types and UI actions; verify both participant journeys.

### H. Edge cases
Two buyers accept limited supply, repeated submission, listing closes during negotiation, counter races, cancellation restoring stock, network failure after commit and retry with uncertain outcome. Check current state before retrying mutations.

### I. Testing
Test state transitions, stock conflicts and duplicate acceptance with PostgreSQL transactions. Test UI action states, conflict recovery and history. Run offer → counter → accept → complete, plus cancellation and closure cases.

Use separate transactions synchronized to exercise the pre-lock read window. Test two acceptances, duplicate completion, completion versus cancellation, requirement closure versus acceptance, and rollback after a failed write. Assert final offer/deal status, one stock subtraction at most, and the reservation sum. Reproduce or rule out stale managed entities before claiming a defect or fix.

### J. Acceptance criteria
No over-allocation or duplicate deals; only valid actions succeed. Pending views reflect the agreed unavailable policy, and historical terms remain accessible.

### Stage 4 implementation and verification requirements

**Associated issues** — WT-03, WT-04, WT-07, WT-11, WT-13, WT-14, WT-15, WT-16, WT-17, WT-20.

**Prerequisites and functionality to preserve** — Verified Stage 3, D7 and approved concurrency and DTO contracts. Preserve immutable revisions, participant checks, stock checks, unique deal links and existing confirmed deals.

**Business rules and integration** — For linked actions serialize both supply and demand. Resolve IDs without loading managed entities, lock listing then requirement where applicable, re-read current revision, status, terms, coverage and reservations. Coordinate requirement edits and closure with the same requirement lock without reversing order. Enforce the approved duplicate-thread policy inside the transaction. Test different listings competing for one requirement. Preserve independent unlinked offers under their own policy.

**UI, environment and blockers** — Agree additive canAccept, canCounter, canReject, canWithdraw, reason, current availability and thread identity fields or equivalent. Accept requires the opposite participant, latest pending revision and sufficient eligible supply and demand. Counter checks proposed terms. Reject and withdraw follow D7 and proposer role. Filter actionable threads before pagination and use the same logic for pending metrics. Pin confirmation to the reviewed revision. Dismiss stale confirmation without submitting changed terms. Block sign-off without real separate PostgreSQL transactions.

**Regression and independent verification** — Race acceptance against closure, another supplier, a stock edit and duplicate submission. Verify no excess coverage or stock loss. Repeat complete versus cancel and reject versus counter. Confirm history persists, temporary restrictions recover, stale actions conflict and uncertain network outcomes never trigger blind retries.

### K. Completion checklist
- [x] Lifecycle policy and API contract agreed
- [x] Transaction and concurrency tests pass
- [x] Offer and deal screens integrated
- [x] Two-participant trade and conflict journeys verified

### L. Next-stage dependency
Live updates must carry the finalized listing, requirement, offer and deal state changes.

**Stage 4 approval gate.** Antigravity must complete the checklist and attach results here. Codex must independently verify the regression checks and acceptance criteria on the submitted revision. Stop until the owner explicitly authorizes Stage 5.

## Stage 5 — Cross-user live updates

### A. Objective
Keep relevant screens current across sessions without navigation or full-page reloads.

### B. Problems addressed
WT-02, plus stale listings, offers, recommendations, quantities, deals and dashboard counts reported by users.

### C. Features
1. Select a freshness target and delivery mechanism.
2. Refresh affected data after committed changes.
3. Recover from disconnection and preserve local interaction state.

### D. Backend implementation
Evaluate these options against the actual Render backend and Vercel SPA before selecting a transport. Use the configured API origin and existing JWT lifecycle. Verify effective cross-origin settings, network path, instance count, idle timeouts, buffering and restart behavior in staging. These deployment characteristics are unverified.

| Option | Fit and required experiment |
|---|---|
| SSE, preferred candidate | One-way invalidation fits the existing REST writes. Prototype an authenticated Spring stream directly from React to the API. Native EventSource cannot reuse the Axios bearer interceptor. Evaluate fetch streaming with Authorization, cancellation and explicit reconnect. Never put bearer tokens in URLs. Test heartbeat, proxy flushing, expiry, reconnect and emitter cleanup. |
| WebSockets | Evaluate only if duplex interaction or measured SSE limitations justify a second protocol. Verify authenticated handshake, session renewal, scoped subscriptions, reconnect, proxy upgrades and per-instance fan-out. Keep existing REST mutations. |
| Controlled polling, fallback | Use authorized reads for visible affected queries only. Coalesce, add jitter and bounded backoff, pause hidden tabs, refetch on focus and reconnect. Stop fallback on healthy stream recovery. For N visible sessions, Q active queries and interval T seconds, estimate N × Q / T reads per second before retries. Select T from measured capacity and latency. |

Publish scoped invalidation only after successful commit. Include listing, admin, requirement, offer, deal, profile and image mutations. A market-wide hint must exclude private offer, deal, buyer and requirement identifiers. Send participant detail only to authorized businesses. Treat the sample below as participant-only. Verify cross-instance propagation or use approved fallback. Reconcile after stream gaps, browser suspension, startup and reconnect. Avoid replaying mutations. Stop on logout or 401 and discard obsolete session data.

**D8 budget approved by owner for local evaluation on 2026-12-27 IST. Technical acceptance pending.** No default 30-second delay is accepted. Measure server commit to correct visible DOM using correlated timestamps with clock offset accounted for. Include the follow-up read and render. Report p50, p95, worst case, losses and sample counts separately for local, remote, reconnect and fallback runs.

- Start with 20 visible authenticated sessions for 15 minutes and at least 100 committed changes per transport on representative data. Include bursts and 100+ eligible listings. Agree a deployment-scale run before rollout.
- Healthy push target is p95 ≤ 2 seconds and maximum ≤ 5 seconds. Proposed degraded polling target is p95 ≤ 6 seconds and maximum ≤ 10 seconds. Visible reconnect reconciliation target is ≤ 5 seconds after connectivity returns. Flag disconnection explicitly and record suspended-tab duration separately.
- Require zero missed final states, wrong-scope disclosures, duplicate mutation retries, overlapping reads for one query, unrelated data refetches and document reloads. One coalesced trailing read is allowed if a mutation arrived during a read. No idle business polling on a healthy stream and no unchanged image downloads.
- Proposed p95 read latency regression ≤ 20% versus Stage 1 under equivalent load. Proposed fallback cap of 0.5 scheduled reads per second per visible session averaged over the run. Measure total requests, database query counts, connections, CPU, memory and component renders. No accumulating subscriptions after 20 route changes. If either freshness or load fails, revise transport or queries and repeat before rollout.

Choose the measured transport and record the approved thresholds here. If polling is primary, obtain explicit approval of its healthy-service budget before rollout.

### E. Frontend implementation
Provide a reusable refresh mechanism for MarketplacePage, MyListingsPage, ListingDetailPage, MatchesPage, OffersPage, OfferHistoryPage, DealsPage, DealDetailPage and DashboardPage. Use existing feature services and current query parameters. Coalesce changes, avoid overlapping requests, pause polling in hidden tabs and refetch on focus/reconnect. Update displayed server data without replacing unsaved form state, resetting filters or moving scroll. Do not call location.reload. Show a small stale/reconnecting indication after failures.

Before enabling any background refresh, implement request cancellation or identity checks so obsolete responses cannot commit state. Deduplicate by view and query, allow one in-flight request per query, coalesce hints and discard superseded results. Separate initial loading from background refresh. If an open listing is closed or removed, show an unavailable state and disable actions without discarding entered terms. Preserve the route and offer a link back to discovery.

### F. Database and API integration
Polling uses current read endpoints. For push, define a versioned hint with event type, affected record IDs and minimal scope, without embedding full business records. Treat the hint as a request to refetch, not authoritative state. Reconnect with backoff and refresh relevant views to recover missed events. No event table is assumed. If reliable delivery across instances is required, evaluate a transactional outbox and forward migration separately.

Proposed internal push hint contract, subject to the transport decision. These are proposed event fields, not existing REST response properties.

```json
{"version":1,"type":"OFFER_ACCEPTED","listingId":"<uuid>","offerId":"<uuid>","dealId":"<uuid>","occurredAt":"<UTC instant>"}
```

| Trigger | Hint type and required identifiers | Scope and queries to refresh |
|---|---|---|
| Listing create, publish, edit, pause, close or removal | LISTING_CHANGED, listing ID | Marketplace-wide discovery and matches, owner My Listings/detail/dashboard |
| Requirement publish, edit or close | REQUIREMENT_CHANGED, requirement ID | Owning business My Requirements, matches and dashboard |
| Offer create, counter, reject or withdraw | OFFER_CHANGED, offer ID and listing ID | Participating businesses' sent/received offers, history and pending dashboard counts |
| Offer acceptance | OFFER_ACCEPTED, offer ID, listing ID and deal ID | Participants' offers/deals; marketplace-wide availability, affected matches, owner inventory and dashboards |
| Deal completion or cancellation | DEAL_CHANGED, deal ID and listing ID | Participants' deals and linked demand, marketplace-wide availability, affected matches, owner inventory and dashboards |
| Stock, listing or requirement eligibility changes | Scoped eligibility hints | Also refresh affected pending threads, individual action permissions, open confirmations, linked demand, all relevant dashboards and admin counts. Reevaluate other buyers on the same supply without sharing private details. |
| Requirement creation, edits, closure or coverage | Owning business scope | My Requirements, active selector, linked listing detail, open editor conflict indicator, recommendations, explanations, offers and dashboard |
| Listing image replacement or draft deletion | Listing ID within visibility scope | Cards, images, details, owner editor, supplier lists, dashboard, matches and admin. Remove deleted drafts from owner views. |
| Profile, location or membership session changes | Business or authorized session scope | Supplier details, profile, session header, affected marketplace and distance factors, explanation, dashboard and administration. Clear unauthorized data on expiry. |
| Any affected editor or action dialog | Corresponding scoped ID | Detect changes by another business member, keep local input, invalidate stale confirmation and offer deliberate reconciliation. |


All push hints require version, type and UTC occurrence time plus the identifiers in the table. Determine participant scopes on the server; only deliver relevant hints. For polling, the same mapping identifies which views own which reads, without a push channel. Refresh the current filter, sort and page rather than inserting a single changed row into an arbitrary page. Recalculate totals and move to the last valid page if the current page disappears. Refetch after reconnect or focus even if no hint arrived. Retry with bounded backoff and show stale state while disconnected.

### G. Implementation sequence
1. Measure expected load and compare the proposed D8 thresholds with the Stage 1 baseline.
2. Record the approved latency and capacity limits, primary transport and fallback before rollout.
3. Add request identity/cancellation and deduplication before enabling refresh. Implement post-commit publication if push is selected.
4. Integrate pages, mutation invalidation, reconnect and background-state handling.
5. Verify two independent sessions and measure requests.

### H. Edge cases
Commit failure, duplicate or out-of-order hints, lost connection, hidden tab, rapid changes, navigation during refresh, server restart and an open unsaved form.

### I. Testing
Test event scope and after-commit behavior if push is used. Test refresh coalescing, cancellation, backoff and form preservation. In two sessions close a listing, accept an offer and complete or cancel a deal. Verify relevant pages update without navigation and recover after disconnect.

### J. Acceptance criteria
All relevant views update within the agreed freshness target. No full-page reload, duplicate fetch loops or loss of unsaved input. Reconnection restores authoritative data.

### Stage 5 implementation and verification requirements

**Associated issues** — WT-02, WT-03, WT-05, WT-14, WT-16, WT-18, WT-19, WT-23, WT-24, WT-25, WT-26.

**Prerequisites and functionality to preserve** — Verified Stage 4 and D8. Preserve Axios bearer sessions, scoped REST reads, SPA routes, filters and local drafts.

**Business rules and integration** — Implement the transport comparison, performance budget and invalidation matrix below. Start with cancellation, request identity, in-flight coalescing, mutation invalidation and separate background state. Verify those protections before enabling any automatic delivery. Immediately reconcile the initiating session on success. Stop subscriptions, timers and cached reads on logout or account change.

**UI, environment and blockers** — Block transport acceptance without representative Render and Vercel settings, authenticated browser profiles, latency measurements and reconnect evidence. A slow dashboard must be optimized or refresh approval deferred before rollout. Do not wait for Stage 7 to address a failed load budget.

**Regression and independent verification** — Repeat every trigger family below in independent sessions. Check scoped hints, lost updates, rollback silence, reconnect, hidden-tab recovery, unrelated views, stale 403 and local mutation during an older read. Compare measured latency and load with D8.

### K. Completion checklist
- [x] Freshness target and transport decision recorded (local)
- [x] Relevant page refresh integrated (local)
- [x] Disconnect and recovery verified (local)
- [x] Two-session journeys and request load verified (local)

### L. Next-stage dependency
Stage 6 hardens asynchronous rendering under the refresh patterns selected here.

**Stage 5 approval gate.** Antigravity must complete the checklist and attach results here. Codex must independently verify the regression checks and acceptance criteria on the submitted revision. Stop until the owner explicitly authorizes Stage 6.

## Stage 6 — Rendering and navigation stability

### A. Objective
Prevent obsolete responses from replacing current data and keep navigation and forms stable during refresh.

### B. Problems addressed
WT-05 and the full-page reload concern in WT-02. The response-order race is suspected and needs reproduction.

### C. Features
1. Guard request completion against changed route or query.
2. Separate initial loading from background refresh.
3. Preserve interaction state and recover locally from errors.

### D. Backend implementation
Keep existing read endpoints. Investigate response latency and contract consistency if a reproduced case points to the server. No backend change is assumed for a client response-order problem.

### E. Frontend implementation
Start with ListingDetailPage and MyListingsPage. Review other loaders and the Stage 5 refresh helper. Use AbortSignal where supported and guard state updates by request identity. Do not clear forms or reset scroll on background refresh. Keep errors and retry local; retain the last valid response when appropriate.

Stage 5 must already provide cancellation or stale-result suppression and in-flight deduplication before background refresh is enabled. Stage 6 extends those protections to route changes, unmounting, retries and all affected loaders. Prevent state updates after unmount even when a request cannot be cancelled. Keep form drafts separate from fetched server state.

### F. Database and API integration
No schema change. Pass cancellation through existing feature service methods where applicable. Keep the current route and response contracts.

### G. Implementation sequence
Reproduce delayed responses, add request guards, integrate background states, then verify rapid navigation and active edits.

### H. Edge cases
Slow response arrives after navigation, unmount during request, repeated retry, background error and changing filters while a refresh is running.

### I. Testing
Use controlled delayed responses in frontend tests. Verify only current results render, abort does not show an error, forms retain entries and navigation stays on the selected route.

### J. Acceptance criteria
Current route and query always control the displayed data. Refresh does not reload the document or discard unsaved edits. If the suspected race cannot be reproduced, record that result and any justified preventive changes.

### Stage 6 implementation and verification requirements

**Associated issues** — WT-02, WT-05, WT-19, WT-23, WT-24, WT-25.

**Prerequisites and functionality to preserve** — Verified Stage 5. Preserve existing AbortController support, keyed cards, image versions, form validation and accessible dialogs.

**Business rules and integration** — Guard success, failure and finally handlers by session, route, query and request generation. Distinguish obsolete results from transient failure for the same query. Never display a previous record under a new ID. Give the counteroffer route effect or explicit refresh sole ownership of the new history read. Invalidate late AI explanations. Keep stable component keys and unchanged image URLs mounted.

**UI, environment and blockers** — Retain valid content during background refetch. Disable stale actions on loss of access. Keep unsaved entries isolated and confirm intentional navigation away. Test delayed, aborted and reordered responses with controlled browser timing. Block rendering claims without browser network traces and render measurements.

**Regression and independent verification** — Compare navigation entries, React commits and image GET counts before and after unchanged refreshes. Check rapid filters, retry, keyboard focus, dialog cancellation, history navigation and a stale counter response. Confirm no duplicate history GET and no old data or explanation appears.

### K. Completion checklist
- [ ] Reproduction result recorded
- [ ] Obsolete responses ignored or cancelled
- [ ] Background refresh preserves interaction state
- [ ] Navigation and error recovery verified

### L. Next-stage dependency
Stable refresh and navigation support accurate dashboard and history views.

**Stage 6 approval gate.** Antigravity must complete the checklist and attach results here. Codex must independently verify the regression checks and acceptance criteria on the submitted revision. Stop until the owner explicitly authorizes Stage 7.

## Stage 7 — Dashboard metrics and history coverage

### A. Objective
Make dashboard counts agree with their definitions and clarify the required notification and history experience.

### B. Problems addressed
WT-06, WT-08 and WT-09. Dashboard counting is code-confirmed. Notification scope and user impact of count differences need product decisions.

### C. Features
1. Count distinct eligible listings across all active requirements.
2. Label published and available inventory consistently.
3. Use offer revisions and deals for history, and decide whether a separate notification experience is required.

### D. Backend implementation
Inspect DashboardController, DashboardService, MatchingService, OfferRepository and DealRepository. Replace the first-page match count with a complete distinct count using the same eligibility rules as matching. Keep quantities grouped by unit. Align pending counts with Stage 4. Reuse deal and offer history endpoints. Only design durable notifications if explicitly approved.

Use a count-oriented operation that counts distinct eligible listing IDs across active requirements without building or transferring full MatchResponse objects. Share eligibility rules with MatchingService and compare results with the union of eligible IDs in tests. Measure query cost on representative data.

Proposed metric definitions for approval

| Existing response field | Meaning and destination |
|---|---|
| supplier.totalListings | All owned listing records; link to My Listings history |
| supplier.activeListings | Owned ACTIVE status records, including fully reserved; label as published unless the owner approves a different contract |
| supplier.availableQuantityByUnit | Sum of available quantities for ACTIVE owned listings, grouped by unit; link to available inventory |
| supplier.receivedPendingOffers | Pending incoming offers under the Stage 4 actionable policy; link to received offers |
| buyer.activeRequirements | ACTIVE owned requirements; link to requirements |
| buyer.distinctEligibleMatches | Distinct eligible listing IDs across all active owned requirements; link to matches |
| buyer.receivedPendingOffers | Pending incoming offers under the Stage 4 actionable policy; link to received offers |
| supplier and buyer confirmedDeals / completedDeals | Respective participant's deals in the named state; link to matching deal view |

The existing response has no separate available-listing count. Do not relabel activeListings as available. If an additional count or destination filter is needed, agree an additive contract first. Confirm whether pending metrics mean all pending or actionable pending before changing their meaning.

### E. Frontend implementation
Update DashboardPage, dashboard types/service, OffersPage and DealsPage links as needed. Label published versus available counts clearly. Link summaries to matching filtered views. Provide real zero, loading, error and retry states. Add notification UI only when its scope and data contract are agreed.

### F. Database and API integration
Reuse existing records for aggregates and history. Preserve DashboardResponse compatibility or agree changed fields before integration. A durable inbox would require a separate schema and retention decision.

Existing offer revisions, deal history and live feedback may satisfy the requested experience. Require the owner to record reuse or explicit deferral of a persistent notification inbox. Live refresh does not create durable notifications. A persistent inbox is deferred unless separately approved with scope, read/unread behavior, retention, API and migration design.

### G. Implementation sequence
Obtain metric definitions and notification scope approval, implement count-oriented aggregation, integrate labels and links, then verify existing history meets the approved experience. Record any deferred inbox separately.

### H. Edge cases
More than 50 matches, overlapping requirements, zero stock, cancelled reservations, no activity and historical deals on removed listings.

### I. Testing
Compare counts against known datasets with more than 50 candidates and overlapping matches. Verify dashboard links, empty states and history after closure. Test any approved notification flow end to end.

### J. Acceptance criteria
Counts match agreed definitions across all records. Links lead to corresponding views. Historical trades remain accessible. Notification scope is explicitly accepted or recorded as deferred.

### Stage 7 implementation and verification requirements

**Associated issues** — WT-06, WT-08, WT-09, WT-14, WT-15, WT-20, WT-21, WT-26.

**Recorded Stage 7 decisions** — Apply the approved D9 definitions: count actionable incoming negotiations, published listings and distinct eligible supply separately; use current offers/deals history and an actionable activity shortcut; defer a persistent notification inbox. The all-requirements match destination lists each eligible listing once and ties its score/actions to the best matching active requirement. Role-filter supplier and buyer deal totals independently.

**Prerequisites and functionality to preserve** — Verified Stage 6 and D9. Preserve supplier/buyer switching, genuine zeros, unit grouping, chronological revisions and transaction history.

**Business rules and integration** — Use the same business, participant role, status, eligibility and distinct-ID scope for each count, recent list and destination. Agree additive server filters and URL parameters before wiring links. A received-pending link cannot open all offers. A confirmed-deals link cannot include terminal deals. Provide a distinct all-active-requirements destination or explicitly revise the metric and label with approval.

**UI, environment and blockers** — Include the pending activity shortcut, prevent closed requirements opening actionable matches and maintain back-navigation filters. Benchmark query counts and latency against D8. Missing representative scale data or unapproved aggregate navigation blocks sign-off.

**Regression and independent verification** — Compare every card with destination totals using dual-role businesses, inactive records, fully reserved supply and 100+ overlapping candidates. Check cancellation, history, empty business, distinct union and no cross-unit sums.

### K. Completion checklist
- [x] Metric definitions and notification scope recorded (D9; durable inbox deferred)
- [x] Complete distinct counts verified across 101 overlapping candidates
- [x] Dashboard labels and role/status-filtered links integrated
- [x] History and empty states verified

### L. Next-stage dependency
Image work is independent of metric logic but follows core workflow stabilization. Stage 8 can proceed once listing lifecycle and transaction conventions are stable.

**Stage 7 approval gate.** Antigravity must complete the checklist and attach results here. Codex must independently verify the regression checks and acceptance criteria on the submitted revision. Stop until the owner explicitly authorizes Stage 8.

## Stage 8 — Image durability and transaction cleanup

### A. Objective
Keep committed listing images usable through replacement, failed transactions and deployment restarts.

### B. Problems addressed
WT-10, WT-22 and WT-23. Before correction, source deleted an old image before database commit. Stage 1 reproduced both replacement and draft-delete rollback losses. Deployment persistence remains unverified.

### C. Features
1. Coordinate file cleanup with database commit and rollback.
2. Verify persistent storage and backup requirements.
3. Keep image loading and replacement feedback consistent.

### D. Backend implementation
Inspect ListingController, ListingService and ImageService. Store a replacement under a new key, update the database reference and delete the old file after commit. Clean up the new file on rollback where possible. Handle cleanup failures without losing the committed reference. Preserve existing file size and type validation and return clear upload errors.

Coordinate simultaneous replacements using the listing lock or another verified serialization approach. Read the current image key after acquiring the lock. Each replacement uses a unique key. Cleanup may remove only files no longer referenced by a committed listing; an older replacement must never delete a newer committed image. Record failed cleanup for a bounded retry or reconciliation process. Define how to identify and safely remove orphan files after a crash, including files written before a failed commit.

### E. Frontend implementation
Update ListingFormPage, ListingImage and listingService as needed. Show upload progress or pending state, prevent duplicate submissions and retain the previous image on failure. Refresh the image reference after success and show a fallback on load failure.

### F. Database and API integration
Reuse image_key and existing image endpoints. Verify the configured storage directory is persistent in the target deployment and backed up. Avoid schema changes unless a demonstrated storage requirement warrants one.

### G. Implementation sequence
Verify deployment storage, implement commit-aware cleanup, integrate upload feedback, then test failure and restart scenarios in isolation.

### H. Edge cases
Failed database commit, failed file write, cleanup failure, simultaneous replacement, restart between file write and commit, restart after commit before cleanup, and restart without persistent storage. On failed commit retain the previous reference. On failed cleanup retain the committed new reference and reconcile the orphan later.

### I. Testing
Exercise successful replacement, rollback, missing file, upload failure, simultaneous replacements and cleanup failure. Simulate interruption at file-write and commit boundaries. Verify every committed reference remains readable and orphan cleanup never removes a referenced image. Confirm a staging restart retains images and backups can be restored.

### J. Acceptance criteria
Successful replacements remain readable, failed replacements preserve the prior image, and storage durability is demonstrated in staging.

### Stage 8 implementation and verification requirements

**Associated issues** — WT-10, WT-22, WT-23.

**Prerequisites and functionality to preserve** — Stages 1–7 are locally verified. The owner explicitly deferred D10 deployment acceptance because no staging environment exists. Preserve file validation, authenticated reads, unique keys, fallback UI and referenced history; do not claim persistent mount or restore proof.

**Business rules and integration** — Apply the same lock and commit-aware cleanup to replacement and unused draft deletion. On draft rollback the row and file must both survive. Ensure concurrent upload cannot rewrite stale inventory or resurrect a deleted draft. Avoid deleting in-flight files during reconciliation. Record recovery windows, cleanup ownership and backup restore steps here.

**UI, environment and blockers** — Invalidate image versions only after successful commit across cards, editors and details. The isolated local run verified restart using the same temporary storage root. The configured default remains `./storage`; no staging mount, serving-instance configuration or backup restore was available to verify. Orphan reconciliation is disabled by default until D10 establishes its safe deployment owner and persistent volume.

**Regression and independent verification** — Independent Stage 8 review passed locally for rollback, races, restart, retries and orphan handling. Deployment restore remains open.

### K. Completion checklist
- [x] Commit and rollback cleanup verified locally; unknown transaction outcomes retain candidates; bounded retries and conservative reconciliation tested
- [x] Upload progress, previous-image preservation and fallback confirmed in source; frontend build passed
- [ ] Persistent deployment storage and backup approach confirmed (owner-deferred D10; no staging environment)
- [x] Local restart check recorded; restore check remains unverified

### L. Next-stage dependency
Final verification needs the storage behavior and operational prerequisites recorded.

**Stage 8 approval gate.** Antigravity must complete the checklist and attach results here. Codex must independently verify the regression checks and acceptance criteria on the submitted revision. Stop until the owner explicitly authorizes Stage 9.

## Stage 9 — Complete journey verification

### A. Objective
Verify the integrated application and record release readiness and remaining blockers.

### B. Problems addressed
All WT issues and all six reported symptoms receive final evidence. Open issues remain open until their acceptance criteria pass.

### C. Features
1. Run full functional journeys against isolated PostgreSQL.
2. Verify two-session freshness, responsive UI and failure recovery.
3. Record stage evidence and unresolved work.

### D. Backend implementation
Run existing functional tests and integration tests for listings, requirements, matching, offers, deals, dashboard, images and administration. Verify actual API envelopes and transaction results. Recheck AI manual fallback with controlled provider failures. Correct only verified functional defects in a separately authorized implementation step.

### E. Frontend implementation
Run typecheck, production build and available component tests. Exercise registration, profile, listings, requirements, matching, negotiation, deals, dashboard, administration and AI review at desktop and mobile sizes. Verify loading, empty, error and retry states.

### F. Database and API integration
Verify fresh and upgrade migrations on isolated databases, mapping validation and durable image storage. Compare live staging configuration with expected API base URL and SPA routing. Never use production data for destructive test scenarios.

### G. Implementation sequence
Run automated checks, execute integrated journeys, inspect staging configuration, reconcile issue evidence and record any release blockers.

### H. Edge cases
Concurrent acceptance, partial failure, reconnect, duplicate submission, closed listing during viewing, empty business and AI provider timeout.

### I. Testing
Run Maven functional and PostgreSQL integration suites, frontend typecheck/build and component tests where configured. Verify two independent sessions and compare stock and history with database records.

### J. Acceptance criteria
Record end-to-end evidence for each scenario below using independent sessions and the approved Stage 5 freshness target. Check browser document navigation as well as displayed values.

| Original complaint | Acceptance scenario |
|---|---|
| Closed or removed listings remain visible | A opens marketplace, B closes or removes a listing. Without navigation A sees it disappear within the target. Owner history remains accessible where permitted. |
| Zero-quantity listings remain visible | B accepts the final available quantity. A sees the listing leave discovery and cannot submit an offer. Cancel the deal and verify availability returns; complete a separate deal and verify remaining stock decreases. |
| Other users' changes do not appear automatically | B edits quantity or a requirement. A's relevant list, detail, matches and dashboard update within the target without navigation. |
| Offers and recommendations are stale | A and B view a negotiation. Counter, reject and accept in separate threads. Both sessions show the latest revision, actionable pending state and resulting deal. Recheck matching after supply changes. |
| Navigation is needed to see updates | Keep each affected view open while the other session changes data. Verify updates arrive without leaving and returning. Disconnect, change data, reconnect and verify recovery. |
| Updates must avoid full-page reloads | Repeat the preceding journeys with filters, scroll position and an unsaved form. Verify no document reload, preserved input and no obsolete response overwriting the current view. |

### Multi-user regression matrix

Use isolated resettable fixtures. S and S2 share a supplier business, B and C are separate buyers, T is another supplier, A is an administrator. Use a second independent B session for shared buyer activity. For every row record actors, starting IDs, action, expected and observed API/DOM/database state, timing, negative control and evidence. Repeat applicable cases with healthy push or approved primary transport and forced fallback. Never mark a simulated provider response as a live call.

| Issues | Independent journey and expected result |
|---|---|
| WT-01, WT-04, WT-08, WT-25 | S publishes, pauses, resumes and closes while B watches filtered pages and an open form. A removes a separate listing. Compare fresh and already-open results, 403 detail, exhausted and reserved stock, page totals, disabled actions and retained history. |
| WT-02, WT-23, WT-26 | Exercise every synchronization trigger with relevant and unrelated observers. Record D8 timings and load including dashboard, hidden tabs, session expiry, restart, reconnect and rollback. No manual navigation. |
| WT-03, WT-20 | B proposes, S counters, each tries old revisions. In separate threads accept, withdraw, reject and close supply. Verify actor-specific actions, latest-only active threads, immutable history and preserved deals. |
| WT-05, WT-24 | Delay old route reads and retry while editing. Counter once. Check one new history read, no stale writes, flicker, scroll loss, lost focus, image churn or document reload. |
| WT-06, WT-09, WT-21 | Compare 100+ overlapping matches, actionable counts, pending shortcut, filtered links and historical outcomes for a dual-role business. Verify approved inbox scope or recorded deferral. |
| WT-07, WT-17, WT-18 | B opens the 51st requirement by ID. A second B session edits or closes it. Verify a draft, incompatible edit and closed selection cannot silently produce new linked trades. |
| WT-10, WT-22 | S and S2 replace images and delete an unused draft under forced rollback, interruption and restart. Compare stored keys, readable bytes, cleanup retries and restored backup. |
| WT-11, WT-12 | S holds a stale 100 kg snapshot. B completes 40. S pauses, resumes and submits the old form. Verify 60 remains, conflict feedback and deliberate reconciliation. |
| WT-13 | B and C compete for limited stock. Repeat duplicate acceptance, counter races, completion versus cancellation and stale pre-lock reads with transaction barriers. Verify unique conversion and at most one subtraction. |
| WT-14, WT-15, WT-16 | S and T compete for one demand. Exercise 40 and 60 against 100, full and partial coverage, cancellation, completion, excess supplier stock and unlinked offers. Compare recommendations and counts after each commit under approved D4–D6. |
| WT-19 | B explains rank 51, then S changes factors while a response is delayed. Verify the selected pair, discard obsolete explanation, reject ineligible pairs and preserve manual flows on timeout. |

All agreed feature criteria and required tests must pass for verification to be complete. Record blocked checks separately from passed checks. Release readiness requires an explicit owner decision and no unresolved critical inventory or transaction blocker. A recorded blocker is not a pass.

### Stage 9 implementation and verification requirements

**Associated issues** — WT-01 through WT-26, with every ID exercised in the matrix below.

**Prerequisites and functionality to preserve** — Verified Stages 1–8 and all approved decisions. Preserve all working architecture journeys and prior stage regressions.

**Business rules and integration** — Use the same candidate revision across real API, browser and PostgreSQL tests. Compare migration upgrade and clean installation, API envelopes, decimal strings and persisted invariants. No release-only schema or endpoint changes. Reopen the owning stage for a verified defect and repeat affected gates after separately approved corrections.

**UI, environment and blockers** — Run independent supplier, two-buyer, admin and same-business sessions. Include desktop, tablet, mobile, keyboard, account expiry, deployment routing and manual AI fallback. Missing staging, provider, storage, browser, migration or load evidence remains explicitly blocked.

**Regression and independent verification** — Codex reruns all critical inventory and cross-session scenarios, checks every issue against evidence and records remaining limitations. Require D11 including the architecture section 16 review as a separate release prerequisite. No deployment is part of verification.

### K. Completion checklist
- [x] Builds and functional tests recorded
- [x] PostgreSQL and independent local session journeys verified
- [x] Staging, storage and provider limitations recorded below. External checks remain open.
- [x] Remaining issues and release decisions recorded

### L. Next-stage dependency
No further stage is planned. A failed or unavailable required check blocks verification and release. Record independent verification and the owner's separate release decision. Keep the issue open until verified.

**Stage 9 approval gate.** Antigravity must complete the checklist and attach results here. Codex must independently verify the regression checks and acceptance criteria on the submitted revision. Stop for the owner's separate release decision. No deployment is authorized.

## Progress tracker

Maintain this tracker after every authorized task. Track implementation, unit, integration, runtime, independent review and approval separately. Use Not Started, In Progress, Implemented, Passed, Failed, Known Reproduction, Blocked or Not Applicable with a reason. Reserve Verified for Codex after sufficient evidence. The Stage 1 evidence below supersedes historical environment results.

For each issue append a row here per verification attempt. Include revision, actual changed files, actor roles, environment, commands, counts including skipped cases, expected versus actual outcome, timing, evidence reference, remaining risks and next action. Keep previous failures visible. Only the Stage 1 classification permits a baseline gate with registered reproductions. Stage 9 requires all applicable gates green.

| Stage / issue | Revision / date / environment | Antigravity implementation and test evidence | Codex independent result and blockers | Owner decision / date / authorized next scope |
|---|---|---|---|---|
| 1.1 / WT-01–26 | 530947c + local test harness, 2026-12-27 IST | Owner authorized Stage 1 only. Codex ran the checks directly. See evidence below. | Independent review pending. WT-13 deferred to Stage 4 by owner | Stage 2 exception recorded below |
| 2.1 / WT-01, 04, 08, 11, 12, 16, 25 | 530947c + working tree, 2026-12-27 IST | Stage 2 evidence below | Awaiting independent Codex verification | Owner approved Stage 3 after rerun |
| 3.1 / WT-07, 14–19 | 530947c + working tree, 2026-12-27 IST | See Stage 3 evidence below | Independent review pending | Stage 4 approved following rerun |
| 4.1 / WT-03, 04, 07, 11, 13–17, 20 | 530947c + working tree, 2026-12-27 IST | See Stage 4 results below | Verified by separate Codex agent, zK4fzx | Stage 5 local evaluation authorized |
| 5.1 / WT-02, 03, 05, 14, 16, 18, 19, 23-26 | 530947c + working tree, 2026-12-27 IST | Local evaluation passed | Verified locally. Deployment acceptance deferred | Owner authorized Stage 6 after local verification |
| 6.1 / WT-02, 05, 19, 23, 24, 25 | Same working tree | Implemented; scoped local checks passed | Independently Verified, SQ3jv4 | Stage 7 authorized and completed |
| 7.1 / WT-06, 08, 14–16, 20–21, 26 | Same working tree | Implemented; local PostgreSQL, API and browser checks passed | Independently Verified | Stage 8 authorized |
| 8.1 / WT-10, 22–23 | Same working tree, 2026-12-27 IST | Implemented, Maven 62/62, isolated PostgreSQL image scenarios and frontend build passed | Separate Codex review passed local image scenarios and current source | Stage 9 authorized with D10 outstanding |
| 9.1 / WT-01–26 | Working tree, 2026-12-27 IST | Local verification and targeted fixes below | Independent seven-group matrix passed | D8, D9 and D10 deferrals retained. D11 and release decision open |

For each task below record actual changed files, test commands and counts, dates, evidence, remaining issues and blockers. Planned files and checks are listed here. Replace them with actual evidence as work proceeds.

| Task | Planned backend / frontend files | Database and API work | Required verification |
|---|---|---|---|
| 1.1 Baseline | Maven project / frontend package scripts | Isolated Flyway and existing contracts | Java 21, Maven unit and PostgreSQL tests, typecheck/build |
| 2.1 Availability | MarketplaceService, ListingService, DealService / MarketplacePage, ListingDetailPage, MyListingsPage | Listing and deal queries, existing quantity DTOs | Filter, sort, pagination, reserve, cancel, complete |
| 3.1 Matching | MatchingService, RequirementService / MatchesPage, MyRequirementsPage | Existing requirement and match contracts | Lifecycle matrix, unit conversions, selector and known data |
| 4.1 Negotiation | OfferService, DealService / OffersPage, OfferHistoryPage, DealDetailPage, OfferTermsForm | Existing offer/deal links and agreed action contract | Concurrent transactions, stale state, conflict UI and history |
| 5.1 Refresh | Selected service publishers only if push is approved / affected pages and shared refresh helper | Existing reads or approved post-commit hints | Two sessions, request load, reconnect, pagination and forms |
| 6.1 Rendering | Existing read services as needed / ListingDetailPage, MyListingsPage and other loaders | Cancellation through existing API services | Delayed responses, unmount, retries and navigation |
| 7.1 Metrics and history | DashboardService, MatchingService / DashboardPage, OffersPage, DealsPage | Count-oriented queries and existing history contracts | More than 50 matches, overlap, labels and links |
| 8.1 Images | ListingService, ImageService / ListingFormPage, ListingImage | Commit-aware image references and storage | Concurrent replacement, rollback, cleanup and restart |
| 9.1 Journeys | Existing functional services / all affected views | Isolated migration and staging contracts | Six complaint scenarios, full journeys and release decision |

| Task | Implementation | Unit testing | Integration testing | Runtime verification | Evidence / blockers |
|---|---|---|---|---|---|
| 1.1 | Implemented baseline | Passed 58/58 | Blocked WT-13 | Known Reproduction | Five browser profiles exercised. See results below. Independent verification pending. |
| 2.1 | Implemented | Passed 29/29 | Passed | Passed scoped local journeys | Independent verification pending. Cross-session delivery remains Stage 5. |
| 3.1 | Implemented | Passed 18/18 | Passed | Passed local journeys | Independent verification pending. Local provider stub only. |
| 4.1 | Implemented | Passed 16/16 | Passed | Passed local two-participant journeys | Verified independently, zK4fzx. |
| 5.1 | Implemented locally | Passed 28/28 and queue | Passed | Passed local D8 | Independently Verified locally. Deployment acceptance deferred |
| 6.1 | Implemented | Passed typecheck, production build and readQueue | Passed focused live Chrome scenarios | Passed local live SSE and render checks | Independently verified, SQ3jv4; no blocker |
| 7.1 | Implemented | Passed focused backend 9/9, including 101-ID overlap | Passed isolated PostgreSQL, real API and Chrome | Passed local D9 metrics, union pages, live refresh and history checks | Independently verified; D8 deployment acceptance remains deferred |
| 8.1 | Implemented | Passed 62/62 | Passed isolated PostgreSQL/API cases | Passed local storage-root restart; deployment restart/restore pending | `node tests/stage1.mjs --stage8`; independently verified locally; D10 deferred |
| 9.1 | Local checks executed | Maven 62/62, queue, TypeScript and build passed | Fresh JAR, clean and upgraded PostgreSQL passed | Local Chrome journeys passed | External acceptance blocked. See Stage 9 evidence |

### Stage 1 evidence — 2026-12-27 IST, local revision 530947c plus working-tree tests

**Historical Stage 1 result before the owner's Stage 2 exception.** Codex performed this run, so independent sign-off is still required. This is evidence for review, not a waiver of the registered failures. No Stage 2 work. Files changed for this task are this tracker and `tests/stage1.mjs`. No production source, migration or architecture change. The previously staged README deletion is unrelated.

**Reproduction environment.** Windows, Microsoft JDK 21.0.12.1, Maven 3.9.14, Node 24.18.0, Vite 6.4.6, PostgreSQL 18.3 with pg_stat_statements, local Chrome and Playwright Core 1.56.1. Docker engine unavailable. Native PostgreSQL made Docker unnecessary. The default Oracle Java launcher hung and was stopped. Use the session-only JDK selection below. The original offline Maven cache reproduced the Surefire 3.6.1 repository ID mismatch. Used an isolated writable cache of locally available JARs, POMs and XML, leaving the user cache intact. Local process communication needed an unrestricted loopback environment. A sandbox Maven attempt stalled before its first result and was stopped. The successful run used the same isolated cache outside that sandbox.

From the repository root in PowerShell with the existing frontend dependencies installed, run each command separately and stop on unexpected failure. Use free loopback ports 55487, 18087 and 5173. The cache copy assumes the dependencies are already available locally. Otherwise populate the isolated repository from the approved Maven repository before offline execution.

```powershell
$env:JAVA_HOME = "$HOME\.jdks\ms-21.0.12.1"
$env:Path = "$env:JAVA_HOME\bin;C:\Program Files\PostgreSQL\18\bin;$env:Path"
java -version
mvn.cmd -v
robocopy "$HOME\.m2\repository" target/stage1-m2 *.jar *.pom *.xml /S /R:0 /W:0 /NFL /NDL /NJH /NJS /NP
mvn.cmd "-Dmaven.repo.local=$PWD\target\stage1-m2" -B -o package
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run build
npm.cmd install --prefix target/stage1-browser --no-audit --no-fund playwright-core@1.56.1
node --check tests/stage1.mjs
node tests/stage1.mjs
```

The runner creates a new random database in a new password-protected loopback cluster under ignored target output. It verifies the data directory, overrides DB_URL, DB_USER, DB_PASSWORD, JWT_SECRET, API base, CORS, provider and storage with local test values, and stops the services. Do not point at a shared database. Deferred test triggers simulate failed commits only in the isolated cluster. Collect console results and the run-specific api.log, pg.log and vite.log locally. Keep raw logs private. Browser observations include React development remounts. Exit 2 flags transaction gate failure after the remaining probes, exit 1 indicates an unexpected assertion or runner error. Logged defect observations always require review regardless of exit code.

**Controls.** Maven package succeeded with 58 tests passed, 0 failures, 0 errors, 0 skipped. Typecheck and production build passed (1,755 modules). No existing frontend unit script. Used external browser checks without changing client dependencies. Repeated blank-cluster Flyway V1 and Hibernate validation succeeded. A negative stock write was rejected. A 40 kg reservation on 100 returned 100/40/60 remaining/reserved/available. Completion produced 60/0/60. A new full reservation produced 60/60/0 and cancellation restored 60/0/60. A deferred deal commit failure returned 500, retained PENDING and preserved 100/80/20. No stock edits outside fixtures.

**API evidence.** Marketplace GET 200 returned items, page, size and totalElements. Accept POST 201 returned CONFIRMED with decimal strings 100.000, 40.000, 60.000. Closed detail GET 403 FORBIDDEN returned “This listing is not publicly available.” Repeat acceptance POST 409 CONFLICT returned “Only pending offers can be updated. Current status: ACCEPTED.” Repeat completion also returned 409. Error keys were timestamp, status, code, message and path.

**Harness history.** A pg_ctl pipe timeout, a login assertion expecting /dashboard instead of / and premature cleanup of the fault-injection function were runner errors. Corrected and reran them. These attempts do not count as passed suites. The first complete browser run dRn13H reproduced the stale view and pagination issues. Barrier run ZaPl8T confirmed two distinct waiting PostgreSQL sessions before release. The final run below repeats this check. None of these are independent reviews.

**Final integrated run GIXi5Z.** Harness SHA-256 `AAB4007651042F910DD4E5FCED77807C7B1EFF5E6C63683967DED51854320503`. One end-to-end script, no skipped steps on this run. Nonzero outcome intentionally retained for WT-13. The Node gate sets exitCode 2, the enclosing PowerShell command reported failure (1). PostgreSQL shutdown confirmed in pg.log. Observations below are baseline measurements, not corrective passes.

| Issues and owning stage | Reproduction / evidence | Result |
|---|---|---|
| WT-13, Stage 4 | Two buyers requesting 80 of 100 yielded 201 and 409, 80 reserved. Two concurrent accepts on a single 30 kg offer yielded 201 and 409, one reservation. Completion versus cancellation of that deal must yield one 200 and one conflict. Both returned 200 in ZaPl8T and GIXi5Z, final COMPLETED and 70 kg in each. | **Blocked**. Confirmed conflicting success, no proof of double subtraction. Independently reproduce and classify before progression. |
| WT-01, WT-11, WT-12, Stage 2 | Fully reserved 60 kg still returned in discovery. After a 40 kg sale from 100 and release of remaining reservations, a second member's simulated old pause PUT restored 100 instead of 60. | Reproduced through API. Treat stale overwrite as critical. |
| WT-02, WT-23, Stages 5–6 | Buyer sent 25 kg through listing detail, supplier accepted through history, database reserved 25 and buyer opened deal. Old buyer offer still showed PENDING. After separate supplier closure and admin removal, fresh reads excluded both, open marketplace retained both and open detail still offered Express interest after 5 s. No marketplace reads or document navigation in that window. Reopening cleared rows. | Reproduced. Offer submission used SPA navigation. No general document reload established. |
| WT-05, Stage 6 | Delay first My Listings page-zero read by 2.5 s in development StrictMode. After Next showed page 2 the delayed result restored page 1. | Reproduced under controlled delay, production frequency unknown. |
| WT-06, WT-26, Stages 5 and 7 | Eligible listings / active requirements / dashboard count / elapsed ms / SELECTs from pg_stat_statements after reset: 0 / 1 / 0 / 95 / 22, 51 / 1 / 50 / 86 / 22, 101 / 2 overlapping / 50 / 142 / 25. | Undercount reproduced. Single local observations, no capacity guarantee. |
| WT-07, WT-18, WT-19, Stage 3 | Closed requirement returned 101 matches. With 51 newer drafts the selector redirected away from the requested older ACTIVE ID. Rank 51 explanation returned 404 NOT_FOUND before provider invocation. | Reproduced. No live AI call. |
| WT-14, WT-15, WT-16, Stages 3–4 | Linked 10 kg demand against 100 kg. Match counts pending / confirmed / cancelled were 1 / 1 / 1. Cancellation restored 100 available. | Current behavior measured. Suppression and partial demand rules await D4–D6. |
| WT-10, WT-22, Stage 8 | Image GET 200 before forced commit failure. Both replacement and draft deletion returned 500, original image key survived in PostgreSQL but GET returned 404 instead of 200. | Both rollback losses reproduced locally. |
| Browser controls | Five separate Chrome contexts. API request events for supplier / second member / buyer / other buyer / admin were 9 / 6 / 27 / 5 / 5 including development remounts. One simulated marketplace connection reset produced error feedback and Retry restored Nickel. | Passed. Counts exclude external fixture calls. |

**Historical outstanding items before Stage 2.** WT-03/04/08/09/17/20/21/24/25 and remaining permutations of the other issues have no full Stage 1 runtime certification. Retain all downstream tests. No approved staging access or persistent mount was established by this local test. The Dockerfile and ./storage setting alone do not prove durability. No staging restart, production inspection, provider, production-scale performance or release claim. Keep all 26 issues open. Re-run on a clean isolated cluster, compare controls and known reproductions, and record independent reviewer and owner decisions here before any next stage.

### Stage 2 evidence — 2026-12-27 IST

**Owner clearance.** The owner authorized proceeding after a fresh local baseline rerun in lieu of prior independent sign-off. Run atJj2I used the original baseline revision and harness. Controls passed and known failures remained visible, including two HTTP 200 results for competing deal completion and cancellation (COMPLETED, 70 kg). The owner classified WT-11/12 for Stage 2 and WT-13 as a Stage 4 blocker. Neither the rerun nor this exception establishes independent verification.

**Decisions.** D2, D3 and Stage 2 labels under D9 approved by the owner. ACTIVE means published. Require positive available stock for discovery, order quantity_desc by that stock then ascending ID. Permit zero drafts but reject zero publication. Exhaustion retains status, deliberate nonterminal restocking is allowed. Confirmed reservations remain derived. Published includes fully reserved and exhausted records. Available inventory excludes both. Existing history remains accessible. D9 negotiation and history decisions remain with later stages.

**Implementation.** V2__listing_revision.sql adds listings.revision with default 0. WasteListing uses JPA versioning. Changes to a listing advance the revision on flush, including deal completion. Reservation-only changes do not rewrite the listing. Recheck confirmed reservations under the lock. Old clients must reload current data and send revision before editing. ListingSummary adds status. ListingAvailability shares the reservation expression and batches reads. Marketplace, inventory and dashboard use repeatable read snapshots. The Stage 2 API handoff above supersedes the old full-record pause flow.

- Backend files changed under controller, dto, entity and service: ListingController, ListingRequest, ListingResponse, ListingSummary, DealResponse, WasteListing, ListingAvailability, ListingService, MarketplaceService, DashboardService, AdminService and OfferService. V1 untouched.
- Frontend files: FilterBar, MaterialCard, DashboardPage, MarketplacePage, ListingDetailPage, ListingFormPage, MyListingsPage, listingService and types/trade and types/marketplace. Editors keep input on conflict and require explicit reconciliation with current stock.
- Tests: ListingServiceTest, MarketplaceServiceTest, DashboardServiceTest, AiServiceTest and tests/stage1.mjs plus tests/stage2.mjs. Use the Stage 1 local environment above. The unflagged baseline expects the original V1 behavior. Use the following for Stage 2.

```powershell
mvn.cmd "-Dmaven.repo.local=$PWD\target\stage1-m2" -B -o "-Dtest=MarketplaceServiceTest,ListingServiceTest,OfferServiceTest,DealServiceTest,DashboardServiceTest,AdminServiceTest,EntityFoundationTest,AiServiceTest" package
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run build
node tests/stage1.mjs --stage2
```

**Results.** Maven 29 passed, 0 failed, 0 errors, 0 skipped. Typecheck and production build passed. Isolated PostgreSQL 18.3 and two Chrome profiles passed the scoped runner (2yMu93, then expanded final run 8KtNtd, exit 0). Flyway V1 and V2, Hibernate validation and shutdown confirmed.

| Scope | Expected and observed |
|---|---|
| WT-11/12 | Sell 40 of 100. Stale and missing revisions returned 409. Editor retained description, review restored 60. Pause/resume kept 60. Two competing edits produced 200 and 409. |
| WT-01/04/08 | Reject zero publication, below-reservation edits and offers on fully reserved stock with 409. Two listings with 60 available sorted by ID ahead of 100 with 95 reserved. No filter and minQuantity=0 both excluded zero. Last page emptied with total 2. Overlapping reservation and page reads showed consistent totals and positive rows. Three published, two available and 120 kg on dashboard. |
| WT-16/25 listing scope | Active cancellation restored discovery, closed cancellation did not. Completion to zero hid supply, deliberate restock restored it. Owner retained closed/removed records. Buyer saw unavailable detail after closure and no offer action on unavailable stock. Competing 8 kg requests on 10 returned 201 and 409, with 8 reserved. |

**Limits.** No deployment or populated staging upgrade tested. Demand restoration, automatic changes to already-open screens and general rendering remain downstream. WT-13 is unresolved. Independent review must repeat the scoped tests before closing issues. See Stage 3 owner authorization below.

### Stage 3 evidence — 2026-12-27 IST

**Gate.** Owner approved Stage 3 only after a passing rerun of Stage 2 in lieu of prior independent clearance. Run 77pd5b passed (node tests/stage1.mjs --stage2, exit 0). Independent reviews remain pending. Owner approved D4–D6. No draft preview, no recurring demand or excess linked buying. Pending pairs appear separately. Confirmed and completed pairs are suppressed. Other eligible listings may fill the balance. Closure preserves history and blocks new binding activity. Freeze linked material, category and unit, recheck quantity and compatibility, and retain price scoring.

**Changes.** RequirementController, RequirementRepository, RequirementResponse, RequirementService and new RequirementDemand derive coverage from existing offers and deals. MatchingService shares the pair evaluation with AiService and the dashboard match path. DashboardService includes progress on recent requirements. OfferService checks linked demand under the requirement lock after the listing lock. No schema change. Frontend changes cover MatchesPage, MyRequirementsPage, RequirementFormPage, DashboardPage, MatchCard, RequirementProgress, requirementService and types/trade. Tests changed in MatchingServiceTest, RequirementServiceTest, OfferServiceTest, AiServiceTest, tests/stage1.mjs and new tests/stage3.mjs.

**Reproduction.** Use Stage 1 environment and offline cache. Run these commands from the repository root.

```powershell
node tests/stage1.mjs --stage2
mvn.cmd "-Dmaven.repo.local=$PWD\target\stage1-m2" -B -o "-Dtest=MatchingServiceTest,RequirementServiceTest,OfferServiceTest,DashboardServiceTest,AiServiceTest" package
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run build
node tests/stage1.mjs --stage3
```

The Stage 2 clearance run preceded the Stage 3 build. Maven passed 18 tests with zero failures, errors or skips. Typecheck and production build passed. Stage 3 run Q3uMPd passed on isolated PostgreSQL and headless Chrome, exit 0. Database shutdown confirmed.

| Issue | Expected and observed |
|---|---|
| WT-07, WT-17 | Draft and closed matches and linked submissions conflicted. Closed records were readable, stale selection remained explicit on refresh, and counter and acceptance were blocked after closure. Material, unit, category and below-coverage edits returned 409. |
| WT-14–16 | 100 kg requested, 40 confirmed, another 60 confirmed, 60 cancelled, 40 completed. Outstanding was 100, 60, 0, 60, 60. Checked visible pair IDs, full coverage UI, unlinked exclusion, duplicate thread conflicts, rejection and withdrawal recovery, caps, exact 0.001 kg conversion and incompatible PIECE. |
| WT-18 | With 50 newer active requirements, the older direct link retained the correct match. Browser paging and selection changed the displayed demand correctly. |
| WT-19 | 51 tied listings produced stable pages. Rank 51 explained at the returned score via localhost stub. Wrong ownership and ineligible pair returned 403 and 404 before provider contact. Simulated provider failure returned 502 and manual offer creation succeeded. |

**Limits.** No live Sarvam or staging claim. Existing overcoverage or incompatible linked units flag review and suppress recommendations. Stage 4 concurrency verification including WT-13, Stage 5 automatic refresh and Stage 7 complete distinct dashboard aggregation remain open. Stop for independent review and owner approval.

### Stage 4 evidence — 2026-12-27 IST

**Clearance and decisions.** Owner approved proceeding on a passing Stage 3 rerun instead of prior independent sign-off. Stage 3 run pTJ23a passed before implementation. Independent review still pending. Owner approved D7, the pending metrics portion of D9, listing then requirement lock order, independent unlinked offers and additive eligibility fields. Keep blocked PENDING revisions in history with authorized dismissal. Permit smaller eligible counters. Count incoming negotiations with a possible binding action. Either participant can complete or cancel confirmed deals even after listing closure.

**Contracts and files.** TradeRef projects only immutable foreign keys before locks. OfferRepository and DealRepository supply IDs, OfferService and DealService lock and re-read inside one transaction. OfferLimit computes decimal caps in listing units. DashboardService reuses actionable paging and counts. ListingController, ListingService and ListingResponse support optional requirementId on listing detail with maxOfferQuantity and offerRestriction. OfferController and OfferResponse implement the filters and fields above. No migration or new status. Active view filters latest eligible revisions before end-user pagination, with pending candidates evaluated in batches of 100. Large-volume cost remains to be measured before automatic refresh.

Frontend changes cover OfferTermsForm, OffersPage, OfferHistoryPage, ListingDetailPage, DealsPage, DealDetailPage, DashboardPage, services/api, listingService, offerService and types/trade. Preserve terms, pin reviewed revision, show history and refresh authoritative state on conflicts or uncertain outcomes. Updated OfferServiceTest, DealServiceTest, DashboardServiceTest, ListingServiceTest and tests/stage1.mjs. Added tests/stage4.mjs.

**Commands.** Use the Stage 1 environment. The first command used the incoming Stage 3 package. The initial Stage 4 compile caught duplicate projection method declarations, removed before the successful build.

```powershell
node tests/stage1.mjs --stage3
mvn.cmd "-Dmaven.repo.local=$PWD\target\stage1-m2" -B -o "-Dtest=OfferServiceTest,DealServiceTest,DashboardServiceTest,ListingServiceTest,RequirementServiceTest,MatchingServiceTest" package
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run build
node tests/stage1.mjs --stage4
```

**Results.** Targeted Maven package passed 16 tests with zero failures, errors or skips. Frontend typecheck and production build passed with a 500.09 kB chunk warning. khAIu9 completed with exit 0 on isolated PostgreSQL and two Chrome contexts. Test cluster shutdown confirmed.

| Issues | Expected and observed |
|---|---|
| WT-13 | Held the relevant row until two independent transactions were waiting. Duplicate acceptance gave one 201, one 409 and one deal. Duplicate completion gave 409/200. Completion versus cancellation gave 200/409 instead of the baseline 200/200. Both terminal fixtures ended COMPLETED with 70 of 100 remaining and zero reserved for 30 agreed. Reject versus counter allowed one successor or rejection. A forced deferred commit failure returned 500 and preserved pending terms, stock and zero reservations. |
| WT-03, WT-04, WT-11, WT-20 | Competing 80-unit offers on 100 gave 201/409. Remaining 20 allowed counter only for binding actions. Full reservation excluded the thread from active counts and pages, cancellation restored it. Closure preserved rejection and deal completion. Stock edit and closure races respected the winning order. |
| WT-07, WT-14–17 | Two suppliers competed for one requirement. One 70-unit acceptance succeeded, the other conflicted. Maximum became 30 and cancellation restored demand to 100. Requirement closure versus acceptance serialized without over-allocation. |
| Participant UI | Counter to 30, accept and complete reduced 100 to 70. Withdrawal during confirmation refreshed history. A stale 50-unit counter retained input and disabled submission after stock fell to 30. Simulated response loss after acceptance showed ACCEPTED after reconciliation with one POST and correct reservations. |

**Next gate.** WT-13 is corrected in local tests. Require independent review before formal closure. No live cross-session delivery, deployment or production-scale performance certification. Stop before Stage 5.

### Independent Stage 4 verification and Stage 5 scope - 2026-12-27 IST

The owner requested independent review. Separate Codex reviewer confirmed scalar lookup, lock order and fresh reads against the packaged sources (16 prior tests passed). Isolated PostgreSQL and two Chrome sessions, `node tests/stage1.mjs --stage4`, zK4fzx exit 0. Both terminal races gave 200/409 with one completion, 70 remaining and zero reserved. Duplicate acceptance produced one deal. Competing buyers, closure, linked demand, rollback (expected 500), cancellation, stale UI, history and lost responses passed. Stage 4 Verified.

Owner approved local authenticated SSE and controlled polling evaluation with the stated D8 thresholds. No staging available. Use isolated Stage 1 fixtures and scoped post-commit hints, guard reads before local automation, expect cross-session DOM reconciliation. At 20 visible sessions a single query every 4 seconds averages 5 reads/s aggregate against a cap of 10. Two queries consume the full cap. Stage 1 dashboard 142 ms at 101 listings was a single observation, insufficient for equivalent-load p95. No transport selection or rollout. Stage 6 remains blocked.

### Local D8 continuation - 2026-12-27 IST

The owner explicitly deferred deployment-specific D8 acceptance only. No representative staging is available. Render/Vercel CORS, proxies, buffering, timeouts, topology, multi-instance propagation, restart and capacity remain unverified. No production enablement. The owner authorized separate Codex review for each stage and progression to Stage 6 only after local Stage 5 acceptance and independent verification. All local thresholds still apply.

#### Stage 5 local evidence (530947c plus working tree)

- D8 trial only, behind `live.evaluation` and development-only `VITE_LIVE_EVALUATION`. JWT bearer fetch stream with heartbeat, bounded queues, participant hints after commit, visibility-aware polling and reconnection. No migration. Owner deferred deployment checks only.
- Files changed in the backend include LiveUpdates, LiveController, JwtService, OfferRepository, ListingSummary, ListingResponse, Admin/Auth/Business/Deal/Listing/Offer/Requirement/User services and corresponding test constructors. Frontend work covers services/live, readQueue, api, user/listing/business services, AuthContext, listing types and images, match cards, marketplace, dashboard, listings, requirements, matches, offers, deals, administration, profile and business views. Tests use tests/stage1.mjs, stage5.mjs, readQueue.mjs, load5.mjs and matrix5.mjs.
- Isolated PostgreSQL 18, Spring Boot Java 21 and headless Chrome. Earlier MsDQHm run, `node tests/stage1.mjs --stage5`, passed close, retained terms and filters, rollback silence (expected deferred HTTP 500), public scope, accept, cancellation, reconnect and fallback (4026 ms from request). `node tests/readQueue.mjs` passed burst, stale, disposal and single-flight checks. Offline Maven package passed 28 tests, zero skipped or failed.
- `node tests/stage1.mjs --load=baseline` H2C43Q rebuilt the original backend from 530947c in target/d8-baseline. `--load=candidate` f5YY2g used the Stage 5 prototype. Identical 101 eligible listings and one active demand, 8 warm-up then 40 rounds of 20 concurrent authenticated reads. Dashboard n=160 p50/p95/max 102/223/264 vs 78/188/262 ms. Marketplace n=640 50/98/143 vs 44/106/144 ms. Combined n=800 57/151/264 vs 47/121/262 ms. Both p95 changes within 20%. This comparison measures read latency, separate from browser freshness.
- Early attempts qOBh3q, Qji2nt, 1ZTF4T and I5mYBx flagged overlaps during initial mount, initiating user refresh or bursts. Stopped early. Changed lifecycle scheduling, merged local responses with hints, guarded stale state and delayed the trailing read past XHR completion. Kept independent browser and network overlap counters. Earlier harness-only errors (Maven option quoting and wrong PID binding) corrected before measurement.
- `node tests/stage1.mjs --stage5 --matrix` n0iV9n passed stock, demand, trade, profile and recovery groups. Supplier, second member, buyer, unrelated observer and administrator. Draft scope/deletion, publish/edit, image change and unchanged GET count, removal, requirement conflict, acceptance, completion, pending supplier dialog invalidation, counter/reject/withdraw, profile change and account disable. Simulated hidden for 4871 ms, no reads, recovered in 283 ms. Local API process restart reconciled in 1200 ms after readiness. Real short JWT expiry returned to login. These are local samples only.

- eVCgoc passed 20 SPA navigations with one subscription and one subsequent read, pending eligibility recovery and unrelated Offers observer silence. The admin check initially used an exact text locator on a cell containing a grade. Corrected the locator. hHENmj passed admin removal, disabled stale detail with retained input, suspension, restart and expiry. Server logs revealed async dispatch and expiry cleanup errors. Preserved request-local authentication and closed the stream at JWT expiry before servlet timeout. YS6SaV passed with zero API errors. Three restart runs from API readiness to correct DOM n=3 p50/p95/max 1962/2524/2524 ms with no losses. Simulated hidden durations 4871, 4916, 4875 ms, observed resume 283, 287, 294 ms.
- Separate Codex reviewer bF2HCo ran `node tests/stage1.mjs --stage5 --candidate --matrix --case=races,eligibility,admin,demand` exit 0. Verified stale 403 handling, local mutation during an older read with one trailing GET, linked demand, unrelated observers and admin. Review found draft close scope, profile and confirmation reconciliation, session catch and scheduled read accounting issues. YS6SaV passed private draft close then removal, image GET counts, preserved profile inputs on remote update, session invalidation and restart after corrections. cLL3NC passed admin profile changes via X-Profile-Revision on fallback and no polling after reconnect. Added targeted request revision metadata in JwtAuthenticationFilter and CorsConfig, async disconnect handling in GlobalExceptionHandler and session refresh in userService. Both packaged candidate and original test API stayed local. No database migration or deployment.

**Timed load evaluation.** `node tests/stage1.mjs --load=push` MDpkno, isolated PostgreSQL track_commit_timestamp and 20 visible authenticated headless Chrome contexts, all on one Windows clock. 101 eligible Brass listings plus a Copper target, 100 measured pause/resume mutations plus 10 burst commits. Supplier My Listings, three member dashboards and 16 buyer marketplaces. The archived baseline read comparison above uses 4 dashboard and 16 marketplace readers. Timings include follow-up REST and DOM rendering. Measurements count final states for bursts. Evidence saved under the respective ignored target/stage1-<run>/observations.json.

| Local evaluation | Seconds | Initiator n, p50/p95/max ms | Remote n, p50/p95/max ms | Read n, p50/p95/max ms | Losses / overlap / extra documents |
|---|---:|---|---|---|---|
| SSE MDpkno | 900.009 | 100, 316/540/742 | 1900, 334/560/755 | 2080, 5/18/1150 | 0 / 0 / 0 |
| Fallback xcm5e0 | 900.003 | 100, 370/507/591 | 1900, 2183/4084/4407 | 4489, 23/66/454 | 0 / 0 / 0 |

SSE used 2220 browser API attempts, 20 initial streams, 104 view reads per session including initial load, 13,315 SELECTs, 10 sampled connections, 116.20 JVM CPU seconds, 365207552 to 316366848 bytes working set, 504 initiator and 207-209 remote React commits. No image GETs on this fixture. Image replacement was tested separately. No idle business polling. The push run used the pre-review package. Scoped follow-up tests cover review changes.

Fallback `--load=fallback` xcm5e0 exit 0. Same cohort mix, bursts and clock. 10,230 API attempts including 1230 intentionally interrupted stream attempts. No images, 40,326 SELECTs, 10 sampled connections, 158.81 CPU seconds, JVM working set 441688064 to 274128896 bytes. React commits 841 local, 430-452 remote. During the measurement window, remote session/view counts matched at 212-214 each. Initiator had 212 session and 310 view reads including immediate mutation refresh. Scheduled session plus view cap observed 428/900.003 = 0.476 per second. 20 initial documents only. Read latency samples exclude session bootstrap/profile. Both timed runs used the code at launch. Later corrections were covered by targeted checks, not a repeat of the full load.

Independent follow-up D0zCUz passed stock/profile but fixture disabled the member before the next scenario. Restored the member in fixture cleanup. XvMsHX isolated confirmation test passed. IkVI8J latest package, 28 targeted backend tests green, `--stage5 --candidate --review --matrix --case=stock,closed` passed privacy for drafts and history refresh for previously traded closed listings. Deployment testing remains explicitly deferred.

### Stage 8 local verification — 2026-12-27 IST

`ListingService` now stores each image under a unique key and updates image references while holding the listing lock. It deletes the previous file only after commit; a newly uploaded file is removed after a known rollback. Draft deletion uses the same commit boundary. Unknown transaction outcomes retain candidate files. Cleanup confirms that no listing still references a key, retries transient deletion failures three times, and leaves exhausted failures for later reconciliation. Reconciliation is off by default pending D10, restricts candidates to generated UUID image names and stale temporary uploads, and skips active uploads. Image reads hold a shared listing lock while loading the bytes, so a replacement cannot delete the selected file mid-read.

`ListingFormPage` advances the image version after a successful upload even if its follow-up listing read fails. `ListingImage` keeps its prior blob while a new version loads and falls back on request or decode failure. Existing image versions and Stage 5 live listing events refresh affected views without document reloads or unchanged image GETs.

Verification: `mvn.cmd test` passed 62 tests (0 failures/errors/skips); `npm.cmd run build` passed with the existing ~567.5 kB chunk warning; `node tests/stage1.mjs --stage8` passed against isolated PostgreSQL 18 and a local API. It checked successful replacement and old-file removal, forced replacement rollback retaining old bytes and cleaning the new file, two concurrent replacements plus concurrent image reads with readable results, forced draft-delete rollback, concurrent replacement versus deletion, and image availability after API restart with the same temporary root. Unit checks cover failed file write, missing file, cleanup interruption and retry, referenced orphan retention, and exclusion of nested files from reconciliation. A separate Codex reviewer independently reran the local scenarios and cleared the current implementation. The integrated run used freshly compiled classes directly, not a newly packaged fat JAR; backend JAR packaging verification is reserved for Stage 9. It used disposable local fixtures only.

Independent local Stage 8 review passed. No staging mount, multi-instance persistence or backup restore could be verified. D10 remains open.

Stage 5 independent local clearance, 2026-12-27 IST. Reviewer recalculated timed raw results. IkVI8J had a cleanup exception after client disconnect. LiveUpdates now removes the subscriber before guarded completion and leaves failed writes to Tomcat. Rebuilt default package, 28/28 passing. agFcuM `node tests/stage1.mjs --stage5 --matrix --case=disconnect` passed three closures, heartbeat and subsequent writes. Zero logged API errors or thread exceptions. Separate Codex reviewer confirmed correction and local clearance. Selected authenticated SSE with controlled fallback for local evaluation. No production enablement.

### Stage 6 local verification - 2026-12-27 IST

Authorized after independent Stage 5 clearance. Frontend `viewLifecycle.ts` guards mounted session and route identity, adds route and before-unload draft prompts for listing and requirement forms, and protects listing, requirement and business writes plus deal, offer and counter continuations. Switched BrowserRouter to React Router data router because useBlocker requires it. Existing AbortController, readQueue, live freshness and form conflict state stay active.

Focused final run 9hdcKy passed with live stream enabled. The actual marketplace REST response for an older slow filter completed 500 ms after the fast current query and did not replace its listing. The leave prompt retained entered quantity and restored focus to the selected navigation link. An injected 503 showed retry and recovered after the same query retried. Counter navigation had exactly one history GET. A delayed counter response after confirmed navigation did not redirect from dashboard. Every check recorded one browser document navigation. Typecheck and production build passed. readQueue burst, cancellation, ordering and disposal test passed. Build retains a 564.36 kB chunk warning.

A prior focused run GA48lz had identical mocked result payloads and live disabled. It is superseded by 9hdcKy. Independent Stage 6 review SQ3jv4 passed on the current implementation. It confirmed a distinct counter ID, exactly one history GET, both draft guards, response reordering and retry recovery. On an unchanged editor refresh, instrumentation observed one React commit (14 to 15), image GETs unchanged (2 to 2), the same blob URL, one document load, preserved quantity and input focus, and scroll unchanged at zero. Delayed acceptance continuation was source-reviewed. No nonzero-scroll claim is made.

### Stage 7 implementation and local verification — 2026-12-27 IST

Dashboard match counts now use shared matching eligibility across all active requirements and count each eligible listing ID once, without the 50-row page cap. `GET /api/v1/matches/eligible` returns the paginated distinct union with each listing's best matching active requirement. The dashboard's all-requirements destination renders those unique rows, keeps pagination independent from the requirement selector and returns to the last valid page when eligibility shrinks. Dashboard view is URL-backed so browser Back preserves supplier/buyer selection. Owned listings, published listings, available inventory, actionable incoming offers and confirmed/completed deals have separate labels and matching destinations. Deal lists accept role and status filters so buyer and supplier counts remain distinct for dual-role businesses. Existing SSE refreshes dashboard counts and aggregate matches. D9's durable inbox deferral remains in force.

`node tests/stage1.mjs --stage7` passed in an isolated PostgreSQL 18 + API + Chrome run on local test data. The fixture used two overlapping active requirements, 101 eligible listings, one paused and one closed listing, a fully reserved listing, and an empty business. The API and browser verified 101 unique listing IDs across pages, dashboard-to-union navigation, Next/Previous and recovery from page 9 to page 8 after closing the five last-page listings, then availability restoration from cancellation. It verified a live count change without a document reload, dual-role deal totals and status filters, completed/cancelled history after closure, active-requirement navigation and the actionable received-offer destination. Empty-business counts were all zero. Existing focused unit checks retain per-unit stock grouping and no cross-unit sum. Independent Codex review confirmed the latest source and final passing run; no Stage 7 code blockers remain.

Focused backend suites `MatchingServiceTest`, `DashboardServiceTest` and `DealServiceTest` passed 9/9. The frontend typecheck and production build passed. The local 101-listing measurement used 12 serial dashboard reads: p50/p95/max 52/91/91 ms and 252 SELECTs total (21 per request). This is a scoped local latency and query-count check, not a 20-session D8 capacity rerun. The production bundle reports a 567.46 kB chunk-size warning. A fresh fat-JAR repackage was blocked because the existing local Java test processes held the current target JAR; the integrated run launched the just-compiled application classes directly. No staging or deployment-specific D8 acceptance was attempted, per owner deferral.

### Stage 9 evidence — 2026-12-27 IST

Owner authorized final local checks and in-scope fixes. Java 21, isolated PostgreSQL 18 and Chrome with Vite. Fresh copies of pom.xml and src under target avoided locked artifacts without touching existing processes. Offline Maven package with the Stage 1 cache passed twice, 62 tests each, zero errors, failures or skips. Final executable under `target/stage9-candidate/target` has SHA-256 `5325C8DA8C6657A217FA96DFBE0FB26002C5BCE4092A91B48A62A2A20EEF5854`. Started via java -jar. OMkabX upgraded populated Flyway V1 to V2 with Hibernate validation, revision 0 and quantity 10.125 preserved. Other runs started empty. No migration or API change. Frontend typecheck, build (567.74 kB chunk warning) and node tests/readQueue.mjs passed. No configured component test script.

Run IDs refer to target/stage1-* directories. Temporary Stage 9 harness and check logs under target/stage9-final used separate ports and the existing test modules. Initial trade, matching, live and independent matrix runs used the first package. The only Java change afterwards was SarvamClient error wording. Targeted checks used the rebuilt package. Earlier evidence remains applicable outside changed paths.

| Issues | Local observations |
|---|---|
| WT-01, 04, 08, 11, 12, 25 | womgpq supplier, two buyers and admin. Stale 100 after 40 sold gave 409 and retained input. Pause/resume kept 60. Reserved, exhausted, restocked, closed and removed supply agreed with discovery totals, owner history and action controls. Initial test expected an obsolete dashboard label. tests/stage2.mjs now asserts the exact published count and destination and takes the isolated API URL from tests/stage1.mjs. |
| WT-02, 23, 26 | oH8O55 remote close, reservation, cancellation, rollback silence, private hint exclusion, reconnect and retained documents passed. Fallback close took 3922 ms. Independent 1GasGo passed stock, demand, trade, admin, eligibility, session and recovery including JWT expiry, 287 ms resume and 1568 ms restart. yJDW43 repeated demand, trade and admin under forced polling. Retain Stage 5 MDpkno and xcm5e0 transport benchmarks, no new deployment or capacity claim. |
| WT-03, 13, 20 | f9thrU competing buyers, counter, reject, linked suppliers, closure, stale actions, lost response and commit failure passed. Duplicate acceptance returned 201/409 with one deal. Both terminal races returned 200/409, 70 remaining and zero reserved. Independent trade matrix included withdrawal. |
| WT-05, 24 | jbmfIB delayed filters, keyboard focus and unsaved draft, 503 retry, one history read after counter, delayed navigation and document counts passed. |
| WT-06, 09, 21 | DSBfMB checked 101 distinct overlapping matches, page recovery, live counts, dual-role destinations, empty business and closed history. Twelve serial dashboard reads took 168/273/273 ms p50/p95/max with 21 SELECTs each during parallel verification. D9 durable inbox remains deferred. |
| WT-07, 14–18 | nxT8A4 and f9thrU verified requirement 51, draft and closed restrictions, compatibility, linked coverage 100 → 60 → 0 → 60 → 60, cancellation, completion, pair suppression and competing suppliers. Same-buyer editor retained unsaved quantity. |
| WT-10, 22, 23, 24 | Pw3GU6 validated authenticated bytes, forced update/delete rollback, concurrent readers and writers, deletion race and same-root restart. Reused Stage 8 interruption and retry fixtures. PolFZG found two GETs on first upload. ListingFormPage now uses a local refresh only on metadata failure, and listingService requests revalidation of the stable image URL. ITZyRS mobile editor showed different image widths, one GET per upload, no spurious conflict, retained text and previous preview after invalid upload. |
| WT-19 | nxT8A4 rank 51, 403/404 before provider and manual offer after 502 passed. EGFZHC and TgrMfO expected 83 kg to remain eligible for 100 kg, correctly observed empty matches. LpRdPX kept sufficient stock and changed price while delaying the explanation for requirement 9af45c10-739a-40a1-a7fb-448e291b8b8e and listing 4c61209d-c548-475f-9660-a09c9c5e76ac. Obsolete response discarded, scroll 100 and one document retained. Request-to-DOM 325 ms SSE and 6005 ms polling are individual samples within maxima. |

29wnUx passed mobile registration, keyboard login, logout, translation review and editable draft. Simulated 503, 429 and timeout yielded 502, 429 and 504 with manual text preserved and no listing created. SarvamClient.java removed duplicated “AI AI” from error messages. Transcription and malformed output used fixtures. Ten routes checked for horizontal overflow at 390, 768 and 1366 pixels across marketplace, listing editor/detail, requirement form, profile, dashboard, admin, matches, offers and deals. These were sampled layout checks, without exhaustive device or keyboard coverage.

**Release blocked.** No staging or real provider verification. D8 evaluation uses Vite DEV and an opt-in server flag. Production live updates remain disabled. Verify VITE_API_BASE_URL, Vercel SPA rewrite, CORS, streaming and load in staging. D10 needs persistent storage for every instance and a named backup owner. Restore matching database and volume snapshots in isolation, compare referenced bytes through the API and repeat after restart. Keep orphan scanning disabled until approved (24-hour minimum age, three cleanup retries). D11 requires the separate architecture §16 review of authentication, authorization, uploads, origins and secrets, then owner release approval.

Independent follow-up GcUEbC passed against the final JAR and updated frontend. Two uploads caused two observer image reads total, with none added on focus. Cross-business visibility, same-business conflict and removal passed. The reviewer checked the corrected editor, service, API wording, test assertions and ITZyRS results. No remaining local blocker found. The local runs sampled the matrix across both transports. They did not capture every fixture ID or individual commit timestamp or repeat every permutation under polling.

### Decision and approval gates

| Decision | Why it matters | Required by | Can dependent work proceed? | Approver |
|---|---|---|---|---|
| Supported Java 21 and writable Maven cache | Reproducible verification | 1 | No stock changes until baseline passes | Project maintainer |
| ACTIVE, permanent exhaustion and restocking semantics | Avoid permanent closure during temporary reservation | 2 | No lifecycle transition changes | Project owner |
| Quantity sorting and metric definitions | Keep pages and totals consistent | 2 | No affected query or label changes | Project owner |
| Draft matching and linked offers; closed requirements | Define valid actions and history | 3 | No lifecycle validation changes | Project owner |
| Pending offers on unavailable supply and requirements closed before acceptance | Avoid silent rejection or invalid deals | 4 | No offer transition changes | Project owner |
| Fresh state and lock ordering | Prevent duplicate or inconsistent inventory changes | 4 | No transaction rollout without verified PostgreSQL tests | Backend maintainer |
| Maximum freshness delay, request budget and transport | Balance responsiveness and load | 5 | No background rollout before approval | Project owner and technical maintainer |
| Dashboard definitions and notification scope | Distinguish live feedback from durable history | 7 | Existing history reuse can proceed after approval; inbox deferred | Project owner |
| Persistent storage, backup and orphan cleanup | Keep committed images recoverable | 8 | No storage rollout before verification | Deployment maintainer and project owner |
| Release readiness | Separate passed verification from deferred work | 9 | No release-ready declaration with unresolved critical blockers | Project owner |

For each gate record the decision, approver, date and evidence. Independent investigation may be prepared while blocked, but no later stage starts until the preceding exit criteria pass. New statuses or a durable inbox require separate approval and a forward migration. Preserve historical data and the approved architecture.
