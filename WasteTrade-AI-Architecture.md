# WasteTrade AI — Application architecture

This is the implementation reference for the local E7 application with [AI1 reading, AI2 discovery, AI3 editor assistance, AI4 negotiation, AI5 voice and AI6 integrated verification](WASTETRADE_AI_EXPANSION_PLAN.md). Where an earlier proposal differs from the current code, use the contracts below. Calendar and live behavior described here requires the evaluation configuration in §15. Production approval is outstanding.

## 1. Purpose and boundaries

WasteTrade connects businesses that have industrial waste with businesses that can reuse it. One account can supply and buy. A supplier publishes stock in a defined unit and a buyer describes demand. The marketplace shows discoverable stock. Matching ranks compatible listings. Participants negotiate quantity and price, then confirm, cancel or complete a trade. Confirmed deals reserve stock and completed deals consume it. The application records those agreements without processing money or arranging shipping.

| Actor | Scope |
|---|---|
| Visitor | Register a business/account or sign in |
| Active USER | Manage own business resources, discover stock, review matches, negotiate as buyer or supplier and view participant history |
| Second member | Shares the same business inventory and negotiation rights. Authorship remains attributable to individual users |
| ADMIN | Also inspect platform statistics, users and listings, change account status and remove listings. Ordinary trade and requirement reads retain their own authorization checks |

Business ownership and offer participation determine data access. Supplier and buyer tabs select a perspective. They do not change authority. AI assists transcription, translation, drafting and explanation. Users review proposals and the API validates every write.

## 2. System and trust boundaries

```mermaid
flowchart LR
    U[Phone, tablet or desktop] --> SPA[React SPA]
    SPA -->|Bearer REST, JSON and multipart| API[Spring Boot MVC]
    SPA -->|Authenticated fetch stream| Live[LiveUpdates]
    API --> Sec[Spring Security and validation]
    Sec --> S[Transactional services]
    S --> R[JPA and Criteria queries]
    R --> DB[(PostgreSQL)]
    F[Flyway] --> DB
    S -->|Image keys| FS[Private storage root]
    S -->|After commit| Live
    Live -->|Scoped invalidation| SPA
    Sec --> AI[AiService, ReadingService, DiscoveryService, ConsistencyService, DocumentService and SarvamClient]
    AI -->|Server key only| P[Sarvam APIs]
    AI -->|Validate pair| S
```

The Vite SPA exchanges typed payloads with one Spring Boot service. PostgreSQL owns persistent trade state. Image bytes live outside the database. The API streams lightweight change hints from process memory. Clients query authorized data again, including after gaps. The design has no durable event broker, recommendation store, notification inbox or separate reservation service.

The backend uses Java 21, Maven, Spring Boot 4.2.1, Web MVC, Spring Security, Bean Validation, JPA/Hibernate, Flyway, PostgreSQL, JJWT and Lombok. The frontend uses React 19, TypeScript, Vite 6, React Router 7, Axios, Tailwind CSS 4 and Lucide. See `pom.xml`, `frontend/package.json` and `frontend/package-lock.json` for dependency resolution.

## 3. Project structure

```text
/
  pom.xml  mvnw  mvnw.cmd  .mvn/       Maven project and wrapper
  Dockerfile                            Maven build and Java 21 runtime
  src/main/java/com/example/SARVAM_AI_HACK/
    SarvamAiHackApplication.java         Boot entry, Clock and scheduling
    HomeController.java                  root service response
    config/                              SecurityConfig, CorsConfig
    security/                            JWT filter, signing, principal, REST security errors
    controller/                          HTTP endpoints in §6
    dto/                                 wire requests, responses and common projections
    validation/                          CoordinateValidator
    entity/                              six mapped entities and lifecycle enums
    repository/                          six repositories and TradeRef
    service/                             domain, queries, storage and synchronization
    ai/                                  AiService, SarvamClient, SarvamProperties,
                                         ReadingService, ReadingSettings, SpeechAudio,
                                         ConsistencyService, EditorSettings, DocumentService,
                                         DocumentRows, PdfReview
    exception/                           domain errors and GlobalExceptionHandler
  src/main/resources/
    application.properties               process configuration
    db/migration/                        V1 initial schema, V2 revision, V3 dates, V4 document review
  src/test/java/com/example/SARVAM_AI_HACK/
                                         JUnit, service tests and test clock
  frontend/
    index.html  vite.config.ts  tsconfig.json  vercel.json
    package.json  package-lock.json
    src/
      main.tsx  App.tsx  index.css  vite-env.d.ts
      routes/                            AppRoutes, ProtectedRoute, AdminRoute
      layouts/                           AuthLayout, AppShell
      context/                           AuthContext, ReadingContext
      pages/                             route screens in §4
      components/                        shared controls, forms, cards and progress
      services/                          typed API calls, request queues and live session
      types/                             api, auth, trade, marketplace, matching,
                                         negotiation, dashboard, admin, ai
      utils/format.ts                    quantity and INR presentation
  tests/                                 Node integration runners and Playwright journeys
  target/                                generated builds and isolated test artifacts
```

The DTO tree follows the exposed resources. `common` holds PageResponse, ErrorResponse, Eligibility, ConfirmRequest and the presence-aware DateInput. The `listing`, `requirement` and `marketplace` packages separate write requests, full responses, image results and ListingSummary. `match` distinguishes MatchResponse from DistinctMatchResponse. `offer` separates initial proposals, counters, single revisions and OfferHistoryResponse. `deal` and `dashboard` carry read models. `auth`, `user`, `business`, `admin` and `ai` define their own payloads. Keep external responses independent of JPA graphs.

Keep deployment credentials, generated test clusters, browser dependencies and uploads out of source. Maven and npm have separate build roots. Playwright for the isolated runner is loaded from `target/stage1-browser/node_modules/playwright-core`, outside the SPA dependency tree.

## 4. Frontend navigation and data ownership

`main.tsx` and `App.tsx` initialize the application. `AppRoutes` maps the following paths. Protected routes share one shell. The wildcard redirects to the home path.

`ToastProvider` sits inside authentication and above the router. Mutation handlers call `useToast` after a successful API result. Central message keys cover each action. A fixed polite live region keeps up to three notices across navigation, suppresses duplicate action and record pairs, and clears on session change. Users can dismiss notices or wait 4.2 seconds. Validation, conflict and recovery messages remain inline. Live events never generate success toasts.

| URL | Page component | Responsibility |
|---|---|---|
| /login, /register | LoginPage, RegisterPage | AuthLayout and account entry |
| / | HomePage | Signed-in starting point |
| /profile, /businesses/:id | ProfilePage, BusinessDetailPage | Personal, company and supplier information |
| /dashboard | DashboardPage | Supplier and buyer metrics, links and recent activity |
| /marketplace | MarketplacePage | Search, filters and available stock |
| /listings | MyListingsPage | Owner inventory and lifecycle actions |
| /listings/new, /listings/:id/edit | ListingFormPage | Draft, dates, AI assistance and photo workflow |
| /listings/:id | ListingDetailPage | Stock, supplier, details and permitted actions |
| /requirements | MyRequirementsPage | Demand, coverage and pending threads |
| /requirements/new, /requirements/:id/edit | RequirementFormPage | Demand editor and publication |
| /matches | MatchesPage | Selected requirement or distinct supply across active demand |
| /offers, /offers/:id | OffersPage, OfferHistoryPage | Filtered negotiation lists, thread revisions and actions |
| /deals, /deals/:id | DealsPage, DealDetailPage | Agreements, confirmed actions and terminal history |
| /admin | AdminPage | AdminRoute, moderation and statistics |

`AuthContext` owns the current user, session readiness and connection state. Pages own their form drafts, results, pending actions and dialogs. The router carries shareable filters, selected records, pages and role views. Service modules mirror controller domains. `api.ts` supplies the base URL, bearer header, clock and profile metadata, response unwrapping and current-token 401 handling. API types describe page items, total elements, page and size, decimal strings, ISO dates, eligibility and permission fields. Treat absent coordinates, dates and optional IDs as meaningful.

## 5. Interaction and rendering

The Stage 2 interface uses deep navy navigation, royal blue primary actions, white content surfaces and a light slate canvas. The sidebar is for navigation only. Marketplace, owned supply, demand and matches share a horizontal keyword, category, sort and Filters toolbar. The advanced form opens in a native dialog with a mobile sheet layout. Chips clear individual criteria or reset the search. Offers and deals use the same interaction with trade-specific filters. URL parameters retain filters across navigation. Matches use the marketplace specification before ranking and paging. Without an explicit sort, the established match ranking and distinct best-per-listing selection apply.

The header and authentication pages offer eleven interface languages. English is the default. React subscribes to the interface locale and loads the corresponding local JSON dictionary on demand. Only the locale code is persisted in browser local storage. Switching does not submit forms, navigate, or request paid translation. Original business text, amounts and API enum values are retained. Search, insights and negotiation receive the interface locale, with Odia mapped to the provider's od-IN. Speech language and on-demand translation targets stay separate. Regional resources were machine translated offline and require language review. The existing English and Hindi tutorials show the earlier layout.

- Use PageHeader, Button, Card, FormField, StatusBadge, InlineAlert, ConfirmDialog and Pagination. MaterialCard, ListingImage, MatchCard, RequirementProgress, OfferTermsForm, BusinessDates, FilterBar, TradeFilters and AiAssistPanel carry domain interactions.
- The shell uses a desktop sidebar, compact navigation drawer and single-row sticky header. The drawer supports Escape and focus return. The header retains navigation, page identity and the business link at their responsive breakpoints. Dates, availability and status remain in the relevant views. The header has no activity banner or dismissal controls.
- Maintain a distinction between initial loading, an empty result, a retryable failure and an in-place background refresh. A successful read replaces the affected data. Avoid blanking a view while reconciling. Preserve filter and sort parameters and clamp a page only when the requested page has become invalid.
- The editors keep draft values separate from saved state. Read revisions and saved eligibility can change while the user types. The saved status line keeps a stable footprint. `useDraftGuard` protects dirty navigation and unload. `useCurrentView` ignores late write continuations when the route generation or token changed. Do not silently resubmit a write that lost its response.
- Confirmation dialogs use current eligibility and server-provided actions. Refresh the affected resource after conflicts. Recheck invalidated terms before a binding action. Keep valid dialogs, scroll and focus intact through unrelated updates.

## 6. HTTP contract and backend modules

All paths in this table are relative to `/api/v1`. Braces denote UUIDs. The root `GET /` is a separate service response. JSON is the default. Audio, PDF and image uploads use multipart. Image reads return bytes. Live uses an authenticated event stream.

| Controller | Methods and paths | Service responsibilities |
|---|---|---|
| Auth | POST /auth/register, /auth/login, /auth/logout | AuthService creates business and account, checks credentials and issues a session. Logout returns 204 |
| User, Business | GET/PUT /users/me, GET/PUT /businesses/{id} | UserService and BusinessService handle profile reads and owned writes |
| Listing | POST /listings, GET /listings/mine, GET/PUT/DELETE /listings/{id}, POST /listings/{id}/publish, /pause, /resume, /close, GET/POST /listings/{id}/image | ListingService owns inventory edits, transitions and image coordination. Action suffixes follow the record ID |
| Requirement | POST/GET /requirements, GET/PUT /requirements/{id}, POST /requirements/{id}/publish or /close | RequirementService validates terms, coverage and dates under ownership |
| Marketplace | GET /marketplace | MarketplaceService projects eligible stock with InventoryQuery |
| Match | GET /matches?requirementId={id}, GET /matches/eligible | MatchingService computes ranked or distinct matches |
| Offer | POST/GET /offers, GET /offers/{id}, POST /offers/{id}/counter, /accept, /reject or /withdraw | OfferService checks participant, current revision and terms, then creates revisions or a deal |
| Deal | GET /deals, GET /deals/{id}, POST /deals/{id}/cancel or /complete | DealService governs terminal transitions and stock |
| Dashboard | GET /dashboard | DashboardService returns both perspectives |
| Business report preview | GET /dashboard/reports?role=SUPPLIER&kind=INVENTORY | BusinessReports reads the authenticated business under repeatable read. Private, no-store JSON with exact decimal strings |
| Smart dictation | POST /ai/dictate | Multipart audio and optional languageCode. DictationService returns cleaned text, original transcript, languageCode and degraded status |
| Editor checks | POST /ai/consistency | Optional per-field findings for new drafts and editable owned records |
| Document review | GET /ai/documents/limits, POST /ai/documents, GET /ai/documents?requestId=, GET or DELETE /ai/documents/{id} | Submit one PDF, target and request ID. HTTP 202 returns a local job. Resume by request ID or poll by job ID. DELETE abandons local review |
| Conversational assistant | POST /ai/voice/sessions, DELETE /ai/voice/sessions/{id}, WebSocket /ai/voice/stream | Authenticated creation and owner-only revocation. Exact origin and short-lived single-use subprotocol ticket for the socket |
| Negotiation assistance | POST /ai/negotiation/suggest, /ai/negotiation/summary, /ai/negotiation/review | Authenticated listing and optional own requirement, or participant offer reference. Review repeats the request with snapshot and summary query parameters. Return 204 on current context or 409 on conflict |
| Import | POST /ai/documents/{id}/drafts | Confirm selected edited rows with a request ID. Return draft receipts and row errors |
| AI discovery | POST /ai/marketplace/interpret, POST /ai/dashboard/insights | Authenticated read-only proposals and ranked dashboard facts. GET /ai/capabilities advertises search and insights independently |
| Admin | GET /admin/stats, /admin/users, /admin/listings, PATCH /admin/users/{id}, POST /admin/listings/{id}/remove | AdminService enforces moderation with retained history |
| AI | POST /ai/transcribe, /ai/translate, /ai/draft, /ai/explain | AiService validates input and responses and calls SarvamClient |
| Reading | GET /ai/capabilities, POST /ai/descriptions/translate, POST /ai/speech | Authenticated feature discovery, versioned description translations and private WAV playback |
| Live | GET /live, /live/calendar | Gated stream, private activity snapshot and lightweight clock probe with `?clockOnly=true` |

Controllers bind path, query, principal and validated DTOs. Services establish the transaction boundary and apply policy. Repository lookups, projections, Criteria specifications and row locks read current database state. Map entities into response DTOs inside the service boundary with open-in-view disabled. No client-provided business ID grants access.

Creation usually returns 201. Reads and successful updates generally return 200. For example, `POST /offers` takes listingId, optional requirementId, quantity and pricePerUnit. A linked listing detail can be requested with requirementId to compute its OfferLimit. `POST /offers/{id}/counter` submits new terms and reviewToken. Acceptance submits reviewToken and returns a DealResponse. Publish actions take a confirmation body. Listing upload uses the `file` field. Page numbers are zero-based. Match lists default to 12 items and allow up to 50. A typical error has `timestamp`, `status`, `code`, `message`, `path` and optional field errors. Handle invalid inputs as 400, unauthenticated or forbidden access as 401 or 403, absent resources as 404 and stale or invalid business transitions as 409. Security handlers operate before controller advice. Domain exceptions carry their own status. Unexpected errors return a generic server failure. Validate nonnegative stock, positive trade quantities and prices, precision, price order, paired coordinates and valid dates at the server even when the form already checked them.

## 7. PostgreSQL and migrations

Flyway runs before Hibernate validation. The migrations in `src/main/resources/db/migration` define the persistent contract.

| Version | Change |
|---|---|
| V1__initial_schema.sql | Six application tables, checks, foreign keys and lookup indexes |
| V2__listing_revision.sql | Non-null listing revision with a zero default |
| V3__business_dates.sql | Four nullable DATE columns and two inclusive order checks. Existing rows keep null bounds |
| V4__document_review.sql | Temporary job metadata and per-row receipts. Existing trading rows remain unchanged |
| V5__editor_recovery.sql | Private, time-limited form recovery |
| V6__material_categories.sql | Expand both category checks without changing stored records or renaming PAPER |

`flyway_schema_history` belongs to Flyway. The test ledger, fixture clock and fault-injection triggers are isolated test infrastructure. Use a forward migration for future changes. Leave baseline-on-migrate disabled and Hibernate DDL set to validate.

```mermaid
erDiagram
    BUSINESSES ||--o{ USERS : employs
    BUSINESSES ||--o{ LISTINGS : supplies
    BUSINESSES ||--o{ REQUIREMENTS : requests
    BUSINESSES ||--o{ OFFERS : buys
    USERS ||--o{ LISTINGS : creates
    USERS ||--o{ REQUIREMENTS : creates
    USERS ||--o{ OFFERS : proposes
    USERS ||--o{ AI_DOCUMENT_JOBS : initiates
    BUSINESSES ||--o{ AI_DOCUMENT_JOBS : owns
    AI_DOCUMENT_JOBS ||--o{ AI_DOCUMENT_RECEIPTS : records
    LISTINGS ||--o{ OFFERS : receives
    REQUIREMENTS o|--o{ OFFERS : links
    OFFERS o|--o| OFFERS : precedes
    OFFERS ||--o| DEALS : confirms
```

### Column dictionary

Each of the six original tables has `id uuid PRIMARY KEY` and `created_at timestamptz NOT NULL DEFAULT now()`. All except offers also have `updated_at timestamptz NOT NULL DEFAULT now()`. The application maintains update instants. All fields below are required unless marked **nullable**. A reference means a foreign key to the named table's id. Cascades are confined to AI3 metadata.

`ai_document_jobs` stores a local UUID, user, business, unique request ID within that scope, target, page count, file and result digests, private provider reference, state, row count, version and timestamps. Expiry is indexed. `ai_document_receipts` uses (job_id, row_key) as its key with a confirmation ID, draft UUID and creation time. Deleting a user or business removes dependent jobs. Job deletion removes only receipts. Draft IDs have no foreign key so ordinary draft deletion remains available.

| Table and entity | Additional columns |
|---|---|
| businesses · Business | name varchar(160), address varchar(500), city varchar(100), state varchar(100), postal_code varchar(12), nullable latitude and longitude |
| users · User | business_id uuid → businesses, name varchar(120), email varchar(254) UNIQUE, credential_hash varchar(255), role varchar(20) default USER, status varchar(20) default ACTIVE |
| listings · WasteListing | business_id uuid → businesses, created_by uuid → users, category varchar(20), material varchar(100), unit varchar(10), remaining_quantity numeric(18,3), price_per_unit numeric(18,2), quality varchar(20), description text, location varchar(500), nullable latitude and longitude, nullable image_key varchar(500), status varchar(20) default DRAFT, revision bigint default 0, nullable available_from date and available_until date |
| requirements · BuyerRequirement | business_id uuid → businesses, created_by uuid → users, category varchar(20), material varchar(100), unit varchar(10), quantity numeric(18,3), minimum_quality varchar(20), min_price and max_price numeric(18,2), location varchar(500), nullable latitude and longitude, nullable description text, status varchar(20) default DRAFT, nullable required_from date and required_by date |
| offers · Offer | listing_id uuid → listings, nullable requirement_id uuid → requirements, buyer_business_id uuid → businesses, created_by uuid → users, nullable previous_offer_id uuid UNIQUE → offers, quantity numeric(18,3), price_per_unit numeric(18,2), status varchar(20) |
| deals · Deal | offer_id uuid UNIQUE → offers, status varchar(20) default CONFIRMED |

Coordinates are numeric(9,6). Both must be present or both absent, with latitude in [−90,90] and longitude in [−180,180]. Category is METAL, PLASTIC, TEXTILE or PAPER. Unit is KG, TONNE or PIECE. Quality is A, B or C. User roles are USER and ADMIN. Status is ACTIVE or DISABLED. Other status values are enumerated in §§8–10.

Remaining stock is nonnegative. Requirement and offer quantities, listing and offer prices and requirement maximum price must be positive. Requirement minimum price is nonnegative and cannot exceed maximum. Checks `listing_date_order` and `requirement_date_order` enforce start ≤ end where both exist. No immutable initial stock or requested-total snapshot is stored. Read the current requirement quantity and the negotiated offer terms for their respective purposes.

### Indexes and history

In the original schema, primary keys and the three unique constraints provide indexes. Additional indexes are `users_business_idx(business_id)`, `listings_business_idx(business_id)`, `listings_browse_idx(status, category, created_at DESC)`, `requirements_business_idx(business_id, status)`, `offers_listing_idx(listing_id, created_at DESC)`, `offers_buyer_idx(buyer_business_id, created_at DESC)` and `deals_status_idx(status)` on their corresponding tables. Evaluate plans with representative data before changing indexes. The one-successor and one-deal rules are enforced by unique references. Cross-row quantity limits rely on transactional service checks.

## 8. Supply, demand and discovery

The shared category codes are METAL, PLASTIC, PAPER (Paper & Cardboard), TEXTILE, GLASS, E_WASTE, RUBBER, WOOD, ORGANIC_WASTE, CONSTRUCTION_WASTE and OTHER. Other uses the material name and optional Notes for specificity. Existing normalized-name, category, unit, inventory and calendar checks still apply. Category selection alone never certifies eligibility for regulated trade. Only permitted, non-hazardous material is supported. MaterialPolicy rejects explicit high-risk terms on create, update, publication and resumption. This limited English screen cannot identify every risk, regional description or pre-existing item. Hazardous and regulated waste requiring licensing, custody tracking or specialist handling is outside the application’s capabilities. Review category policy and moderation before public rollout.

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> ACTIVE : publish
    DRAFT --> [*] : delete unused listing
    ACTIVE --> PAUSED : pause listing
    PAUSED --> ACTIVE : resume listing
    ACTIVE --> CLOSED : close
    PAUSED --> CLOSED : close listing
    ACTIVE --> REMOVED : admin removes listing
    CLOSED --> REMOVED : admin removes listing
```

This diagram shows common paths. A requirement has only DRAFT, ACTIVE and CLOSED. Pause, resume, deletion and moderation apply to listings. Removal is administrative and retains the row. A draft listing without offers can be deleted. Closed and removed records cannot be edited back into commerce. Confirmed deals survive changes to parent availability.

- Listing creation persists a draft. Publication requires confirmation, positive stock and a valid publication window. PUT uses the saved listing revision. A missing or stale revision returns 409. Do not use an edit to toggle pause. Remaining stock can be deliberately adjusted on a nonterminal listing, never below reservations. Once offers exist, changes to material or unit are restricted.
- Requirement creation stores the current requested total. The editor sends `expectedUpdatedAt`. Under lock, a supplied timestamp must match even if dates were omitted. Date edits require the precondition. Older clients can omit both the precondition and date fields. Once linked, category, normalized material and unit are fixed. Reductions cannot undercut confirmed plus completed coverage.
- BusinessDates uses Asia/Kolkata and ISO calendar days. The transaction reuses its sampled business day. Creation defaults a missing start to today. PUT omission preserves values, explicit null clears an end and a supplied start cannot be cleared. Legacy null bounds are open. A future start is upcoming. Start and end are inclusive. Expiry begins at the next local midnight after the end. Publishing future records is permitted. No scheduled writes turn them active or closed.
- Eligibility combines stored status, current window and usable balance. An ACTIVE listing can be upcoming, expired, fully reserved or exhausted. PAUSED is a separate status. Marketplace and outside-business reads require currently eligible supply. Owners can inspect published or historical records even when unavailable. A paused item can retain physical stock. Fully reserved stock remains visible to owners. No stock is offered twice.
- InventoryQuery filters before paging. Owner listings offer active, drafts, paused, upcoming, history and all views plus published and available scopes. Requirements offer active, drafts, upcoming, expired, fulfilled, awaiting, completed, closed and all views. The owner active view includes current positive remaining stock even when fully reserved. Listing history includes closed and removed records plus expired or exhausted active and paused records. Fulfilled demand with a confirmed deal is awaiting completion, and the completed filter requires no outstanding confirmation. The marketplace accepts active inventory. Search covers material and description, location or business city, category, grade, unit, price, quantity, creation range, overlapping dates and deadlines. Numeric comparisons and numeric sorting require a unit. Clear incompatible numeric parameters when removing the unit. Use stable ID tie-breaking. Creation dates use a local inclusive lower and next-day exclusive upper instant.

## 9. Matching and recommendations

MatchingService starts from eligible active demand and supply of a different business. Trim and lowercase material and collapse whitespace. Category and normalized material must agree. Grade must meet the minimum. Convert KG and TONNE by 1,000 and compare price per corresponding unit. PIECE compares only to PIECE. Available supply must cover the current outstanding amount for a recommendation. A negotiated purchase may be smaller. Suppress a pair with a pending thread or confirmed/completed deal. Cancellation can restore eligibility. Recompute recommendations from current records.

| Factor | Points |
|---|---|
| Material, category, quantity | 30, 15, 20 after eligibility checks |
| Quality | 15 above minimum or 10 equal |
| Comparable price | 15 within range, 8 below minimum, 0 above maximum |
| Haversine distance | 5 up to 50 km, 3 up to 200 km, 1 farther away |

Unknown distance drops its weight from the denominator. Normalize to 100 and round half up. Rank by descending score, lower comparable price and stable identifiers. A selected requirement returns ranked matches. The all-demand view takes the best applicable pair per listing, then pages distinct results. Dashboard and calendar snapshots share the distinct eligible-ID logic without a first-page limit. Dates constrain eligibility and are exposed as facts. AI does not compute the score.

## 10. Negotiation, inventory and fulfillment

```mermaid
sequenceDiagram
    participant B as Buyer
    participant S as Supplier
    participant A as API
    participant D as PostgreSQL
    B->>A: Offer against listing, optionally link own demand
    A->>D: Lock and validate, insert PENDING
    S->>A: Counter with reviewed terms
    A->>D: Supersede predecessor, insert PENDING revision
    B->>A: Accept latest revision with reviewToken
    A->>D: Lock listing and linked demand, recheck terms and capacity
    A->>D: ACCEPTED offer and CONFIRMED deal
    D-->>A: Commit
    A-->>B: Deal and participant update
    A-->>S: Participant update
    alt Cancel
        S->>A: Cancel confirmed deal
        A->>D: CANCELLED, release reservation and linked coverage
    else Complete
        B->>A: Complete confirmed deal
        A->>D: COMPLETED, deduct stock once and retain coverage
    end
```

A proposal records the original buying business and the actual creator. The opposite business can counter, reject or accept. The proposer can withdraw. Counters create immutable new terms with a previous-offer reference and leave the predecessor SUPERSEDED. Other offer states are PENDING, ACCEPTED, REJECTED and WITHDRAWN. Read the whole thread for history. Only the current pending revision can advance. One pending linked negotiation is allowed per pair. Unlinked purchases never cover a requirement.

A pending offer can become unavailable. Keep its history and allowed rejection or withdrawal. A smaller counter can be permitted when a positive amount remains. The UI uses current per-action flags, maximum quantity, reason and review token. Accept and counter revalidate the reviewed state. In particular, passing midnight or editing a parent can invalidate a previously displayed confirmation. Never treat a stale dialog as authority.

| Value | Derivation |
|---|---|
| Reserved | Sum offer quantities for CONFIRMED deals on this listing |
| Available | Current remaining quantity minus reserved |
| Completed stock | Already deducted from remaining quantity on completion |
| Linked coverage | Confirmed plus completed linked quantities converted to the requirement unit once |
| Outstanding | Requested quantity minus coverage, floored at zero for display |
| Review required | Incompatible historical units or excess coverage block further linked purchases |

Resolve references first, then serialize on the listing before linked demand where both are needed. Reread mutable trade state after locking. Recompute reservations, permissions and demand inside the transaction. Reject invalid quantities and second terminal transitions. A competing request can succeed only against the remaining capacity. Either participant can cancel or complete a confirmed deal. On cancellation there is no stock increment because confirmation never decremented remaining stock. On completion the reservation disappears at the same time as the single deduction. Do not delete previous offers or historical agreements to restore visibility.

## 11. History, dashboard and moderation

TradeQuery constrains the participant before applying role, direction, material, counterparty, listing where applicable, status, unit, date and supported ordering. Identify a thread's latest revision against all successors before narrowing active results. History can show superseded and terminal terms. A blocked pending offer is different from an actionable incoming negotiation. Availability can change while history remains accessible. Filter actionable results before calculating totals and slicing a page.

| Dashboard value | Definition and destination |
|---|---|
| Total listings | Business inventory including historical records, all view |
| Active listings | Current owner-active records including fully reserved inventory. Published counts use stored ACTIVE |
| Available stock | Eligible unreserved totals grouped by unit, linked to available scope and the corresponding unit |
| Active requirements | Current positive outstanding demand, linked to the active view |
| Eligible matches | Complete distinct listing count across qualifying requirements, linked to /matches?scope=all |
| Pending offers | Actionable received proposals by supplier or buyer perspective |
| Active deals and history | CONFIRMED, COMPLETED and CANCELLED counts scoped to role with corresponding status links |

Recent cards show bounded activity. Compute totals independently from the sample. After accepting, cancelling or completing a deal, both participants need new stock or coverage, related lists, parent eligibility, metrics and history. AdminService prevents self-disablement and rejects repeated removal. An administrative removal can change existing history projections even for previously closed supply. Preserve deal terms and remove prohibited public actions. Account changes affect the current session and relevant administration views.

## 12. Sarvam assistance

Only the server calls the provider. `SarvamProperties` defaults the base URL to `https://api.sarvam.ai`, connection timeout to 5 seconds and read timeout to 45 seconds. The browser's AI requests allow 50 seconds. SarvamClient sends the server-configured subscription key. The settings below describe code defaults. Provider availability and account entitlement need separate live verification.

| App request | Upstream request | Model default | Contract |
|---|---|---|---|
| /ai/transcribe | POST /speech-to-text | saaras:v4 | Multipart audio, optional language input, editable transcript, language and warnings |
| /ai/dictate | POST /v2/dictate | Dictate clip, provider default snapshot | Opt-in clean style, automatic language or explicit code, editable review |
| /ai/translate | POST /translate | mayura:v1 | Validate distinct supported language codes and text, return translated text and resolved source |
| /ai/draft | POST /v2/chat/completions | sarvam-105b | Convert notes and target type into validated, reviewable draft suggestions |
| /ai/explain | POST /v2/chat/completions | sarvam-105b | Select which calculated factor to emphasize. Render only verified server facts |
| /ai/descriptions/translate | POST /translate | mayura:v1 | Translate authorized listing or requirement text and return a short-lived translation ID |
| /ai/speech | POST /text-to-speech | bulbul:v4-flash | Synthesize the selected description, verified match explanation or participant terms as validated WAV with private no-store caching |
| /ai/marketplace/interpret | POST /v2/chat/completions | sarvam-105b | Bounded query, locale and current filters. Sparse JSON with reasoning disabled, up to 650 completion tokens. Empty optional values leave current filters unchanged |
| /ai/consistency | POST /v2/systemone | sarvam-prism | Classify the material among supported categories and check description agreement when present |
| /ai/documents | POST /doc-ai/v1/job/extract, GET /doc-ai/v1/job/{job_id}/status and /results | sarvam-vision-v1 | Basic extraction with a server-owned line item schema |
| /ai/negotiation/suggest and /summary | POST /v2/chat/completions | sarvam-105b-conversations | Token Factory JSON selection over authorized anchors or revision comparisons |
| /ai/dashboard/insights | POST /v2/chat/completions | sarvam-105b | Rank IDs constrained to the authorized fact set. The server owns their actions. JSON with reasoning disabled and up to 350 completion tokens. Reject truncated output before parsing and offer explicit retry |

Create with AI and Notes share TextAssist in both listing and requirement editors. The microphone and recorded assistant questions share the 16 kHz mono audio worklet. Frames are packed as 16-bit PCM WAV with a 30-second cap and a silence check. The server normalizes multipart file types and uses Saaras transcribe mode with automatic language detection for recordings and uploads. A user can correct the next attempt after a recognition problem. Conflicting language metadata or scripts trigger review instead of a successful preview. Transcription accepts supported WAV, MP3, WebM, OGG, M4A or FLAC audio up to 5 MiB. Users edit transcript and field previews, choose a translation destination and explicitly apply text or selected draft fields. AiService parses structured output, checks known fields, enum and numeric values, and returns warnings for missing or invalid suggestions. A malformed draft can yield no usable fields. Enforce the normal form and API validation before persistence. Suggestions never publish stock, set binding terms or bypass date validation.

For explanations, the server verifies the requirement owner and pair, computes the score, requests a factor key, then recomputes the match. Reject changed facts and never pass invented model narrative through as matching evidence. Transcription permission failures, cancellation, incomplete output, unavailable configuration, throttling, upstream failures and timeouts must leave manual editing available. The API distinguishes rate limits, unavailability, malformed responses, upstream errors and timeout. Avoid sending unrelated business or user data to the provider.

### AI1 reading and listening

AppShell loads authenticated capabilities. Reading controls retain the last requested target in the user and business session. Profile no longer contains a language setting. Marketplace and owner cards load listing detail on expansion. Listing detail and requirement cards reuse available text. Reuse transcript language when available or infer from script, with correction for ambiguous input. View Notes opens on the saved original and reads the displayed version. Material names on detail pages can be translated on request, with answers cached for the current name and target while mounted. Users choose a language and request translation or playback explicitly. Mayura supports English and ten Indian languages. Translation between two Indian languages uses English internally. The original remains available.

ReadingController accepts a kind, UUID, version, source and target language codes, plus a backward-compatible optional viaEnglish field or a translation ID. ReadingService reads the underlying resource with the current user's permissions and rechecks access and content after conversion. Listing and requirement versions use updatedAt. Offers use the selected revision's createdAt and status, deals use updatedAt and status. Matches require both IDs and update times. The server verifies the displayed explanation against its own match facts without a second chat request. Offer and deal scripts use server terms. No review token or private budget enters the script.

Bounded translation segments preserve numeric facts. Translation references are scoped to the user, business, token expiry and request, with up to 256 entries per process for at most ten minutes. An expired reference requires a fresh translation. The player validates audio on the server, permits one playback per app surface and releases temporary URLs on stop, navigation or invalidation. Cancel discards late results. Provider work already submitted may continue. No new database columns, public events or stored audio are required.

### AI2 marketplace search and dashboard insights

The marketplace FilterBar offers Search with AI. A user requests an interpretation and reviews chips, uncertainties and unsupported conditions. The existing dialog edits the proposed filters. Applying merges approved changes into the URL, preserving other criteria and resetting pagination only if criteria change. A subsequent manual edit or navigation invalidates a pending interpretation. DiscoveryService permits only public marketplace fields, validates with InventoryQuery and supplies the server business day only under calendar evaluation. GET /marketplace still determines eligible listings, sort order, pages and counts. City search is textual.

DashboardService uses repeatable-read snapshots for the signed-in business. Supplier facts cover listing counts, available quantities and confirmed reservations per unit. Supplier matching context is limited to authorized incoming negotiations linked to demand in the recent list. Other businesses’ private recommendations remain private. Buyer facts cover active sent negotiations, active demand, outstanding quantities per unit and distinct eligible matches. Both perspectives include actionable incoming negotiations, deal statuses and, when enabled, upcoming starts and active deadlines through the next three calendar days. Overall counts cover the full authorized set. Zero facts are omitted. An empty snapshot skips the provider.

Sarvam receives only the perspective, locale and a list of fact IDs, values and allowed actions. The model returns only up to four distinct IDs. The server validates each one against the snapshot, supplies English text and local destinations, rechecks the session and compares a fresh snapshot after the call. No transaction spans the provider request. GET /dashboard includes additive insightVersions for both perspectives when enabled. Existing live reads update those versions when facts or the business day change. The panel hides outdated figures until explicit regeneration. No query, prompt or insight table is needed.

### AI3 consistency checks and document drafts

When enabled, `useConsistency` checks listing and requirement editors on user changes to material or category after 750 ms of inactivity. Loading existing data, restoring a private copy and editing unrelated fields do not start requests. Manual checks send only material and category to [Prism](https://docs.sarvam.ai/api/token-factory/models/sarvam-prism). Eligible generated previews and newly selected PDF rows can also compare generated notes. The active check follows an unchanged preview into the form, including while pending. A record, revision or session change invalidates old work.

The server checks ownership, editability and revision for existing records. Incomplete names with fewer than two letters need no provider call. The existing authenticated endpoint limits concurrent and duplicate requests and validates the model, choices, probabilities and confidence. A winning probability below 0.80 or insufficient evidence yields no hint.

A mismatch can return an optional `suggestedCategory` from the eleven controlled material codes. A notes mismatch prompts manual review. Keep original dismisses the suggestion for that material and category in the current editor. Change to adjusts only the category in the form or preview. Applying fields, saving and publishing remain explicit. Failures leave editing and saving available. No check writes trading records.

Import from PDF appears in both creation workflows and explains unavailable extraction while keeping manual entry available. After disclosure and explicit upload, Apache PDFBox 3.0.8 validates a static PDF before [Extract](https://docs.sarvam.ai/api-reference/doc-ai/job/extract) receives it. The parser checks encryption, structure, pages, active content, links, forms and attachments. WasteTrade stores no raw PDF or full extraction in persistent application storage. Confirm the provider's separate [retention policy](https://docs.sarvam.ai/doc-ai/api/document-intelligence/languages-formats-limits) and account terms before real use.

A unique upload claim commits before network I/O. Uncertain submissions enter REVIEW without automatic resubmission. A minute sweep marks stranded submissions after two minutes and purges expired metadata. The browser keeps the scoped request ID for same-tab recovery. Polling backs off, pauses while hidden and stops after 24 attempts. Resume retrieves results and receipts after restart. Unsaved corrections stay in memory. Early cancellation retains the recovery ID. Ending a known review clears its provider reference locally. Upstream work may continue.

Users select rows, check evidence and confidence where available, fill missing values and explicitly confirm. Missing start dates require a choice. Ambiguous units, currencies and dates need review. No second chat pass is used. Each row uses the original DTO validation and draft service inside a transaction that locks the job and records a receipt with the draft. Existing after-commit events refresh other views. Failed rows retain corrections. Each successful row opens in its ordinary editor for separate publication.

### AI4 negotiation assistant

Listing detail, including Express interest from matches, and the counter form offer optional editable terms. Participants may summarize pending, blocked and historical threads. NegotiationFacts reads current access, dates, available stock, linked coverage, permitted actions and chronological revisions in a short read-only transaction. Inference runs outside trading transactions. Only anonymous party labels, revision positions, status, locale, unit and permitted numeric facts or comparison choices reach the provider. Identifiers, notes, contact details, draft fields, review tokens and private budgets stay out of the prompt.

NegotiationAssistant validates the selected revision and keys against the supplied choices. Unit prices come from the listing, observed terms or rounded midpoints. Quantities respect the current limit and smaller draft. Optional buyer budget comparison uses the linked requirement on the server. The server produces decimal strings, rounded INR totals, English explanations and the next permitted action. Unsupported output fails closed with manual entry available.

Ephemeral previews are rechecked after inference, before application and before confirmed submission. Listing detail includes a linked version only for the authorized requirement. Offer history includes listing revision, deal status and an owner-scoped requirement update time. Changes invalidate previews while leaving form inputs editable. Replacing existing terms and sending are separate decisions. Only ordinary endpoints write offers and deals under existing locks and review checks. No new tables or live event types.

### AI5 conversational assistant

Every authenticated page includes a floating AI Assistant dialog. The chat capability permits text with the standard Sarvam key and allowed origin. Record question uses Saaras for an editable transcript and explicit submission even when dedicated voice is enabled. Bulbul can speak the reply. Start voice chat requires separate Voice Agents credentials. Choose English or Hindi before opening a session. The conversation command streams 16 kHz mono PCM over one application socket across multiple questions. Speech events interrupt playback and a newer question supersedes unfinished work. Skip reply resumes listening. End voice chat stops streaming while keeping chat history in memory. Minimizing, backgrounding, timeouts, media handoff and termination release capture. Returning does not restart it.

Spring authenticates the ticket request with the existing JWT. The browser offers `wt.voice` and a single-use opaque ticket in the WebSocket subprotocol header. The handshake checks the exact allowed origin and consumes the ticket within eight seconds. Never log the protocol header. Only `wt.voice` is negotiated. A user can have one in-memory session per instance. Session expiry is capped by JWT expiry. Idle timeout is 60 seconds. Account, role and business are rechecked during the session and before returning results. No transcript, audio or draft tables are added.

The Java bridge follows the [Voice Agents protocol](https://docs.sarvam.ai/voice-agents/deploy/deploy-with-code) exposed by `@sarvam/voice-agents-sdk` 0.0.42. Each voice chat requests one signed URL with X-API-Key at `GET https://apps.sarvam.ai/api/app-runtime/orgs/{org}/workspaces/{workspace}/apps/{agent}/url?interaction_type=call`. A separate upstream socket uses an opaque identifier. After the socket opens, the bridge sends `client.action.interaction_start` and enables PCM streaming once the link is attached. It does not gate audio on `server.action.interaction_connected`. The dedicated AudioWorklet frames signed little-endian mono PCM at 16 kHz into 480 samples (960 bytes, 30 ms), including silence. The SDK uses the audio/wav label for raw LINEAR16. One virtual thread writes messages in order without holding the session lock during network waits. The queue holds up to 50 messages. Queue overflow or a two-second write timeout stops the stream. Text and binary JSON events share bounded parsing. Only user transcriptions feed the tools. The 105B request specifies a strict tool and argument schema. The server still rejects unsupported tools, unauthorized arguments and extra fields. Identical transcript events within two seconds are suppressed. Upstream bot audio, model URLs and tool requests have no authority. Neither signed URL nor provider credential reaches the browser. Configure an isolated agent without external actions. The original single-turn listen command remains compatible.

VoiceTools directly routes explicit, unfiltered English requests for the signed-in business’s own records, including standalone “Current stock” and “Current inventory” transcripts. The same authorization checks and inventory services apply. Other questions use Sarvam 105B with the question and previous intent. The strict response schema constrains the tool and argument, and the backend revalidates both. The HELP intent links to scoped usage guidance. Server tools use AI2 marketplace filters and dashboard facts, owner inventory and demand, distinct matches, participant offers with optional AI4 summaries, and deals. Timestamped cards link to reviewed internal routes. Draft extraction returns an unsaved preview for transfer to the existing editor with separate confirmation before applying fields. Existing dirty navigation guards and save controls remain authoritative. Fixed English and Hindi summaries can be spoken by Bulbul. Detailed cards retain application terms and source text. No direct agent speech, remote callbacks, automatic writes or automatic reconnection. Market SSE remains independent.

### Additional Sarvam product workflows

**Dictate verification.** The local Maven launch uses the existing SARVAM_API_KEY with SPRING_PROFILES_ACTIVE=local. Deployment stays opt-in. Six approved synthetic English clips returned HTTP 200 on dictate-v1-2026-11-11. The provider selects the snapshot. If a place or material is misheard, expand Help spell a place or material. The two optional fields are sent in the multipart body for that request, never populated from stored records. The backend validates the names, then sends [vocabulary](https://docs.sarvam.ai/api/api-guides-tutorials/dictate/how-to/custom-vocabulary) as one word with an optional sounds_like entry. The live tests corrected both Pun and pun to Pune. Check all figures and spelling before applying.

**Voice setup.** In [Build → Agents](https://indus.sarvam.ai/samvaad/build/my-agents?ref=docs), create an action-free agent with English and Hindi and save a committed version. In [Deploy with code](https://indus.sarvam.ai/samvaad/deploy/with-code?ref=docs) → Agents SDK → Quickstart, select the agent and version. Map org_id, workspace_id and app_id to SARVAM_VOICE_ORG_ID, SARVAM_VOICE_WORKSPACE_ID and SARVAM_VOICE_AGENT_ID respectively. Use API keys on Deploy with code or [Settings → API Key](https://docs.sarvam.ai/voice-agents/settings/api-key) for SARVAM_VOICE_API_KEY. Use backend environment variables only. WasteTrade AI Assistant v1 was saved and selected in Quickstart. Its greeting variants and read-only instructions are configured without external tools. The four settings are present in the private IntelliJ Maven run configuration for spring-boot:run. Restart that configuration to load them. Keep credentials out of source, frontend settings and logs. No telephone number is needed for web sessions.

**Stage 1 voice verification.** The earlier provider recording contained about 0.45 seconds of the user’s first question. Two subsequent live sessions returned the entire stock question, but neither produced a valid business answer through model classification. The last session returned “Current stock.” The capped test blocked classification and exited before synthesis. The shortened transcript is now covered locally. Live two-turn conversation, correct spoken replies and interruption remain unverified. Use text or Record question as fallbacks. See the [Stage 1 verification record](WASTETRADE_AI_FUNCTIONAL_IMPROVEMENTS.md#stage-1--integrated-verification-with-synthetic-data).

**Smart dictation.** Notes and Create with AI share the existing media owner and preview on all four listing and requirement forms. [Dictate clips](https://docs.sarvam.ai/api-reference/dictate/clip) use the backend subscription key, multipart file, language_code and JSON style. The app caps audio at 5 MiB and recording at 30 seconds. Uploads must also meet the provider's 30-second limit. Automatic detection covers [23 language codes](https://docs.sarvam.ai/api/api-guides-tutorials/dictate/how-to/audio-and-languages). The manual selector uses existing app languages with od-IN mapped to or-IN for Dictate. A degraded response displays raw text. Users compare and edit before applying. Audio and the separate comparison copy stay out of recovery storage. Existing private recovery covers the editable preview. Numeric offer forms have no message field.

**Home tutorials.** Use approved, redacted demonstrations and permissioned voices. In [Content Studio → Dubbing](https://indus.sarvam.ai/creator-studio/dubbing), choose Start a dub → Upload. The signed-in page showed a 2 GB or one-hour limit. Select source language, speaker count and target languages, check quoted usage, then review translations, figures and timing. Export MP4. Pair it with WebVTT captions, converting subtitles or timing them against the audio when needed. The [dubbing API](https://docs.sarvam.ai/creative/api/dubbing/overview) also supports asynchronous exports. WasteTrade does not submit jobs. Place reviewed pairs under `frontend/src/tutorials/<topic>/<locale>.mp4` and `<locale>.vtt` (for example hi-IN). Topic directories are intro, listing, requirement, matches, deals and languages. Rebuild the frontend. Serve public assets as video/mp4 and text/vtt with range requests enabled. Home offers only matched pairs, native controls and no video preload. Without media it shows linked written guides.

Home → Learn how to use WasteTrade AI → Getting started includes a synthetic-data Marketplace walkthrough. The original English demo and Hindi Content Studio dub with the provider watermark are in `frontend/src/tutorials/intro/`. Both have manually prepared WebVTT tracks, emitted as separate files. Chrome decoded both clips and displayed captions at mobile width, switched languages and paused on collapse. The remaining five topics retain written instructions and links.

**Business reports.** Supplier and Buyer dashboards keep Insights separate. INVENTORY shows current active or paused supply with confirmed reservations, or current published requirements with unit-aware coverage. SALES and PURCHASES include current deal statuses dated by last transition, up to 2,000 rows. NEGOTIATIONS counts pending threads by category and latest revision date, including unavailable ones. MONTHLY combines current snapshots with one calendar month of activity. Other activity ranges accept inclusive from/to ISO dates up to one year, in India time. Values use per-deal INR rounding and separate status totals. Completed value does not establish payment or profit. Refresh the timestamped snapshot for later changes. The browser exports a quoted, formula-guarded CSV. No persistent export or schema change. Review and redact material names and figures before manually sharing selected tables and the brief with [Indus Cowork](https://www.sarvam.ai/products/indus-cowork). No programmatic task API, output formats or account entitlements are assumed.

**Cowork verification boundary.** A single [basic text task](https://www.sarvam.ai/indus-cowork/plans) in signed-in Indus Cowork used selected synthetic monthly buyer report figures. Its in-chat report matched the snapshot, one pending thread and ₹180 completed value. An interpretation questioned zero confirmed alongside completed volume. The copied brief now explains that only open reservations are confirmed and a pending thread may be unavailable. Review generated commentary against the snapshot before use. No connector, automated submission or file-generation integration.

## 13. Live synchronization and calendar rollover

```mermaid
flowchart TD
    T[Write transaction] -->|Commit| H[Scoped hint]
    T -->|Rollback| N[No change hint]
    H --> E[Authenticated SSE session]
    E --> Q[Mounted read queues]
    G[Connection gap] --> P[Controlled fallback and reconnect]
    P --> Q
    B[IST midnight or wake] --> C[Server clock]
    C --> Q
    Q --> R[Fresh REST data]
    R --> V[Update active view in place]
```

- LiveUpdates registers transaction synchronization and publishes after commit. A version 1 hint contains `type`, `occurredAt` and scoped `ids` alongside `version`. Connections use a bounded queue of 128, a virtual thread, ready event, heartbeat at up to 10 seconds of inactivity and an expiry cutoff. A slow or disconnected observer must reconcile from the API.
- DRAFT_CHANGED is scoped to the owner and admin. LISTING_CHANGED invalidates public supply. REQUIREMENT_CHANGED goes to its business. An affected counterparty receives ELIGIBILITY_CHANGED with listing and offer references. OFFER_CHANGED, OFFER_ACCEPTED and DEAL_CHANGED target the participants. STATS_CHANGED targets admins. BUSINESS_CHANGED refreshes related business information. USER_CHANGED goes to the affected user and admins. Disabled users lose live access.
- The client uses bearer-authenticated fetch and an abortable stream. A ready connection stops fallback. Failures mark stale data and trigger reconnect with backoff and jitter. Most fallback views schedule around 4.05–4.4 seconds. All-demand matches use about 4.15 seconds and selected matches about 6 seconds because they can require three queries. These are scheduler settings, independent of measured latency. Hidden tabs pause the connection and scheduled polling. Visibility, focus, online and gap recovery trigger reconciliation.
- `useLiveRead` registers predicates per mounted query. `readQueue` coalesces bursts over 90 ms, marks an in-flight result superseded when necessary and drains it before a trailing read. Unmount aborts outstanding reads. A session change invalidates old continuations. X-Profile-Revision allows selected polling reads to trigger a session refresh only when needed.
- During calendar evaluation, X-Market-Clock carries epoch milliseconds, business day, Asia/Kolkata and next midnight in milliseconds, separated by pipes. Authorized responses and the stream update one session timer. At rollover or clock drift the client can request `GET /live/calendar?clockOnly=true` for a private, non-cacheable 204 with the clock header. A confirmed day change issues MARKET_DAY to affected views. Hidden tabs pause the timer and reconnect on wake. Stale clocks are ignored.
- The private calendar snapshot and three-day warning horizon remain available to authorized callers. The shell no longer requests snapshots, attaches `withCalendar` to list reads or generates session notices. Profile refresh and trade invalidation run independently.

## 14. Private images and failure recovery

ListingService coordinates ImageService and ImageCleanupService. The server validates size up to 5 MiB, supported JPEG, PNG or WebP content and signature, then writes a generated key under the configured storage root. Only the key is stored on the listing. Owners may read their own images. Other businesses require the same public eligibility as the listing. ListingImage uses authenticated reads and image identity to avoid repeated downloads when unrelated fields change.

Lock the parent listing during replacement. Keep the prior file until the database commits the new reference. A rollback cleans the new file. A committed draft deletion can remove its previous image. Coordinate concurrent operations and avoid deleting a referenced or in-flight file. Cleanup retries run on a scheduler. Reconciliation of old orphan files is separately gated, defaults off and uses a 24-hour age threshold. Restart tests with one retained local directory prove only local persistence. A disposable container filesystem cannot satisfy durability requirements.

### Hosted recovery procedure

Use a private [Render persistent disk](https://render.com/docs/disks) mounted at the exact storage root, for example `/var/data/wastetrade`. Only files below the mount survive replacement. The application stores bytes below `listings/` and keys in PostgreSQL. Use one API instance with the current disk and in-memory event delivery. Allow for deployment downtime. Copy and verify any existing files before changing storage paths.

1. Before migration, quiesce writes and capture a matched database backup and image archive with checksums. Record the application versions, backup time, retention and recovery targets. Restrict backup access and protect private recovery drafts. Verify [database recovery availability](https://render.com/docs/postgresql-backups) for the chosen plan. Keep separate recoverable copies of both stores.
2. Restore to an isolated database and private disk first. Check Flyway history, migration checksums and existing category constraints before running V1–V6. V6 replaces two checks and may block writers during validation. Leave Hibernate validation on and Flyway baselining off. Never edit applied migrations.
3. Compare record counts, reservations, deals and categories. Check every non-null `listings.image_key` against the restored files, sample authorized reads and denial, then verify an upload across a service restart and redeploy. Keep orphan reconciliation disabled during recovery.
4. Rehearse rollback to compatible binaries with both stores restored to the same recovery point. Earlier binaries may fail on new categories. Reconcile newer writes before cutover and record actual recovery time and data loss window.

## 15. Local setup, configuration and deployment

Use JDK 21, Maven or the wrapper, a compatible PostgreSQL server, Node.js and npm. Run local commands from the repository root with a dedicated development database and private storage directory. Populate the process environment outside source control. The test runner creates its own isolated resources.

| Setting | Consumer and behavior |
|---|---|
| DB_URL, DB_USER, DB_PASSWORD | Spring datasource JDBC URL and credentials for the intended database |
| JWT_SECRET | Server-only signing material, minimum 32 UTF-8 bytes |
| SARVAM_API_KEY | Server-only provider credential. Use a non-secret placeholder beginning with `placeholder` for unavailable-provider local work |
| AI_DESCRIPTIONS_ENABLED, AI_SPEECH_ENABLED | Both default false. The existing AI panel is independent. A configured provider key is required |
| AI_CHAT_ENABLED | Text sessions with the standard Sarvam key. Local profile defaults on. Otherwise follows ai.voice.enabled when unspecified. |
| AI_DICTATE_ENABLED | Defaults off except local. Requires SARVAM_API_KEY with Dictate access. One pending request per user and 10 attempts per business per minute per instance, shared editor concurrency limit |
| AI_VOICE_ENABLED, AI_VOICE_MAX_SECONDS | Default off, 180 seconds (15–600). Per instance, 32 pending or active sessions, 6 concurrent workers, 6 starts per business per minute, 20 turns and 6 microphone calls per session |
| SARVAM_VOICE_ORG_ID, SARVAM_VOICE_WORKSPACE_ID, SARVAM_VOICE_AGENT_ID, SARVAM_VOICE_API_KEY | Server only. Requires configured SARVAM_API_KEY and exact allowed origins. Enable AI_SEARCH_ENABLED for marketplace interpretation, AI_SPEECH_ENABLED for playback and AI_NEGOTIATION_ENABLED for optional AI4 summaries |
| AI_NEGOTIATION_ENABLED, SARVAM_NEGOTIATION_MODEL | Default false. Candidate sarvam-105b-conversations with sarvam-105b as a configurable alternative. Separate from the global chat model |
| AI_NEGOTIATION_HISTORY_LIMIT, AI_NEGOTIATION_MAX_TOKENS | Defaults 12 revisions (2–30) and 256 tokens (64–1024). Each business gets 12 calls per minute per operation per instance |
| AI_CHECK_ENABLED, AI_DOCUMENTS_ENABLED, SARVAM_PRISM_MODEL | Both switches default false. Prism defaults to sarvam-prism. Per API instance, four concurrent operations shared with AI4 and per-business minute limits of 20 checks, 4 upload attempts and 120 status requests |
| AI_DOCUMENT_MAX_BYTES, AI_DOCUMENT_MAX_PAGES, AI_DOCUMENT_MAX_ROWS, AI_DOCUMENT_TTL | Local defaults of 5242880 bytes, 10 pages, 20 rows and PT1H. Review permissions, retention, quotas and hosting limits before real use |
| AI_SEARCH_ENABLED, AI_INSIGHTS_ENABLED | Default false. Separate server switches for AI2 with the existing Sarvam chat model and server credential |
| AI_DISCOVERY_CALLS_PER_MINUTE | Default 12 provider requests shared by both AI2 operations per business per minute per API instance, with four concurrent operations per instance |
| SARVAM_TTS_MODEL, SARVAM_TTS_SPEAKER | Default bulbul:v4-flash and shubh_enhi_ads. Confirm voice access and language quality before enabling |
| AI_READING_CALLS_PER_MINUTE | Default 60 provider calls per business per minute per process. Six concurrent reading requests per process. Review budgets and translation routing before scaling to multiple instances |
| PORT | Server HTTP port, default 8080 |
| security.cors.allowed-origins | Allowed frontend origins, default http://localhost:5173. Configure the exact deployed frontend origin |
| file.storage.local-root | Default ./storage. Set a private persistent mount for a durable environment |
| file.storage.orphan-reconciliation.enabled | Default false. Requires deliberate storage review |
| spring.servlet.multipart.max-file-size, max-request-size | 6 MB file and 7 MB request transport ceilings. Domain validation is stricter |
| VITE_API_BASE_URL | Public frontend API origin without /api/v1. Defaults to http://localhost:8080 |
| calendar.evaluation, live.evaluation | Backend capability switches, default false outside the local profile. Enable together for calendar-aware synchronization |
| VITE_CALENDAR_EVALUATION, VITE_LIVE_EVALUATION | Development overrides only. Production follows the authenticated API response |

```sh
# Terminal 1, configured for a dedicated development database
./mvnw test
./mvnw package
java -jar target/SARVAM_AI_HACK-0.0.1-SNAPSHOT.jar

# Terminal 2
npm --prefix frontend ci
npm --prefix frontend run typecheck
npm --prefix frontend run build
npm --prefix frontend run dev
```

On Windows use `mvnw.cmd` and `npm.cmd`. For local testing, add `--calendar.evaluation=true --live.evaluation=true` to the JAR invocation. The development frontend requests both by default. Production ignores both development overrides and excludes the Profile diagnostics even with `?diagnostics`.

The intended Vercel root is `frontend`, build command `npm run build`, output `dist`. The rewrite in `frontend/vercel.json` serves index.html for SPA deep links. Render is the intended backend host. The root Dockerfile builds with Maven and Java 21, skips tests during image packaging, then runs the JAR in a Java 21 JRE. Run tests before packaging for release. Configure the database, secrets, origins, port and storage on the service. Backend configuration uses Spring properties or equivalent environment bindings. Do not put secrets in Vite variables. Validate Flyway checksums against a backup-backed copy before a controlled upgrade.

### Production environment mapping

These names were checked against the project configuration. Hosted values and network behavior have not been verified.

- **Render** uses `DB_URL` (PostgreSQL JDBC URL), `DB_USER`, `DB_PASSWORD`, `JWT_SECRET` (at least 32 UTF-8 bytes), `SECURITY_CORS_ALLOWED_ORIGINS` (exact HTTPS frontend origins, comma-separated, no trailing slash) and `FILE_STORAGE_LOCAL_ROOT` (private persistent disk path). Honor Render's `PORT`. Do not enable the local Spring profile.
- **Provider settings** stay on Render. Set `SARVAM_API_KEY` for provider features. Choose `AI_DESCRIPTIONS_ENABLED`, `AI_SPEECH_ENABLED`, `AI_SEARCH_ENABLED`, `AI_INSIGHTS_ENABLED`, `AI_CHECK_ENABLED`, `AI_DOCUMENTS_ENABLED`, `AI_NEGOTIATION_ENABLED`, `AI_DICTATE_ENABLED` and `AI_CHAT_ENABLED` individually. Set chat explicitly for text access independent of voice. Keep `AI_VOICE_ENABLED=false` pending genuine conversation verification. Dedicated voice additionally requires the four server-only Voice settings above.
- **Vercel** needs public `VITE_API_BASE_URL` set at build time to the HTTPS Render origin without `/api/v1`. Use `npm ci` in the frontend root. Interface languages require no provider configuration.
- **Backend capabilities** use `LIVE_EVALUATION=true` and `CALENDAR_EVALUATION=true` on Render for the full experience. Test in staging first. Production reads `X-Market-Evaluation` on login and current-user requests. Missing capabilities leave the stream and calendar filters off. Calendar controls require both flags. Server date rules still apply if calendar alone is enabled. Preserve CORS exposure of both market headers, bearer authorization and unbuffered SSE. Route directly to the API. Verify reconnect and fallback after a restart and refresh existing sessions after changing settings.
- Use the same-region [internal PostgreSQL endpoint](https://render.com/docs/postgresql-creating-connecting) when available. Format `DB_URL` as `jdbc:postgresql://<host>:<port>/<database>` with credentials supplied separately. A value for `SARVAM_API_KEY` is required by the properties file even when optional features are off. Keep server keys out of [Vite variables](https://vite.dev/guide/env-and-mode). Set the Vercel production variable before building and rebuild after changes.

## 16. Authentication and access requirements

Registration creates the business and user under transaction. Credentials are stored with BCrypt. Login issues a signed JWT with subject, business ID, email, role, issue and expiry times. The default access lifetime is 900,000 ms. The presence of a refresh lifetime property does not imply a refresh endpoint. The frontend stores the access token in localStorage under `wastetrade_access_token`, attaches it as a bearer value and clears the current session on sign-out or a matching unauthorized response. Logout acknowledges the request. Do not assume server-side invalidation of every previously issued token on logout.

The stateless filter validates the signature and expiry and reloads the current user, business, role and account state. OPTIONS, the root service and configured public paths and authentication entry are permitted. Admin paths require ADMIN. Ordinary resource access still checks ownership or participation. Authentication and authorization errors use REST handlers. The client guards routes for usability while the API makes access decisions. A changed storage token invalidates the prior browser session. Never include credentials or private demand data in global live hints.

A qualified review of authentication, authorization, credential storage, upload validation, CORS, secrets and deployment settings remains mandatory before release under D11. The local checks are functional verification.

The release review must address [script access to tokens in local storage](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html), logout and revocation, browser security headers, authentication throttling and provider spending limits. Verify TLS, exact origins and storage isolation on the hosted candidate. The current package logger defaults to DEBUG. Set it to INFO for production, for example via `SPRING_APPLICATION_JSON={"logging":{"level":{"com.example.SARVAM_AI_HACK":"INFO"}}}`, and verify log redaction and access controls.

## 17. Verification and handoff

**AI6 completed locally.** All eight features passed the [integrated matrix](WASTETRADE_AI_EXPANSION_PLAN.md#ai6-verification-results) with synthetic data and simulated providers. The final packaged backend passed 74 tests. Four isolation and queue checks, frontend typecheck, production build, clean and populated V4 databases, Chrome workflows and independent source review passed. No AI6 schema change. Production rollout remains unapproved. Live and calendar synchronization still require the evaluation configuration described in §15.

Document status polling rechecks the active session, owner, business, expiry, abandonment and job version after the provider responds. A revoked or superseded review cannot proceed to fetch extracted rows from that status response.

### How to reproduce local evidence

1. Install JDK 21, Maven, PostgreSQL 18 command-line tools, Chrome and a compatible Node runtime. Make `initdb`, `pg_ctl`, `createdb`, `psql` and Java available on PATH. Install frontend dependencies and the runner's local Playwright Core dependency. Never point the harness at an existing shared database.
2. Package the candidate including compiled test classes. The E7 run used an isolated copy of `pom.xml` and `src` in `target/e7-build2` with `mvn -o package` and a populated local cache. Set `WT_TEST_JAR` to its executable JAR inside target. The fixed-clock mode uses Spring Boot PropertiesLauncher and the test-only E3Clock from the adjacent test-classes directory. The upgrade run starts the executable JAR normally.
3. Run the focused commands below from the project root. The Node runner verifies free ports, private storage, cluster directory, database name, listener ownership and API target before seeding. It uses generated credentials, synthetic identities and a fixture ledger, then stops its own processes. Clock runs use a local provider stub. Load runs require sufficient resources for 20 visible sessions.

```sh
node --test tests/isolation.test.mjs
node tests/stage1.mjs --ai1
node tests/stage1.mjs --ai2
node tests/stage1.mjs --ai3 --only=api --upgrade
node tests/stage1.mjs --ai3 --only=workflow
node tests/readQueue.mjs
node tests/stage1.mjs --e7 --upgrade
node tests/stage1.mjs --e7
node tests/stage1.mjs --e7 --races
node tests/stage1.mjs --e7 --recovery
node tests/stage1.mjs --e7 --stage8
node tests/stage1.mjs --e6 --burst
node tests/stage1.mjs --e7 --load=candidate
node tests/stage1.mjs --e7 --load=push --stable-ui
node tests/stage1.mjs --e7 --load=fallback
```

For the SSE load test, `--stable-ui` builds a private development-mode bundle into the isolated run directory and serves it on loopback without a dev reload socket. This avoids changing the production build. The controlled comparison uses the archived baseline JAR with `--load=baseline` separately. Do not compare candidate results to a baseline invocation that still overrides its JAR with the candidate. The frontend has typecheck and build scripts. Browser acceptance lives in the root tests directory.

### Coverage and candidate results

| Evidence | What it establishes |
|---|---|
| Maven and frontend | 66 Maven tests passed with no failures, errors or skips. Fresh executable JAR, TypeScript and Vite build passed. Vite reported the existing chunk-size warning |
| Isolation, clean and upgrade | Three isolation checks and the read queue suite passed. Flyway initialized a clean PostgreSQL cluster. A populated V2 upgrade preserved timestamps, open bounds and historical offer and deal references |
| Connected application | At phone, tablet and desktop widths, future stock and demand became eligible, explanation respected ownership, a buyer accepted a 40 kg counter, reserved the remaining 60 kg from another supplier, cancelled it, completed 40 kg and reached expiry with 60 kg unmet. Checked browser values against API and SQL |
| Concurrency and access | Stale revisions and supplied stale timestamps failed. Competing buyers, competing suppliers, competing terminal actions and closure while locked preserved inventory and coverage. Independent clock and mobile checks passed after the header fix |
| Recovery | Controlled AI failure left manual edits available. Loading, keyboard retry, admin removal, denied access and real short JWT expiry passed. Image replacement, rollback, draft deletion, races and same-directory restart passed locally |
| Calendar and rendering | Seven mounted pages crossed a simulated start under both transports. Dashboard, empty-to-populated views, match counts, notices, editor focus, draft, scroll and confirmation survived. Prior scoped runs cover expiry, three-day warnings, deduplication, hidden tabs, filters, pagination and unchanged images |
| Query and delivery measurements | Representative PostgreSQL plans covered stock, demand and latest-thread history. The 800-read comparison measured combined p95 of 214 ms against 186 ms on the archived build. See the enhancement plan for timing samples and load evidence |

The Maven tests cover entities, DTOs, validation, JWT, exceptions, services and provider parsing. `tests/stage1.mjs` dispatches corrective journey modules, image tests, the Stage 5 matrix and load tests, and E1–E7 modules. Earlier evidence is reused only where the behavior is unchanged. E7 exercised a loopback Sarvam stand-in, including failure behavior. No external model quality, live key, service quota or provider latency was verified.

AI2 local verification used the packaged candidate with a test clock, isolated PostgreSQL 18, Chrome and a simulated chat provider. All 70 Maven tests, frontend typecheck and build, and four AI2 groups passed across focused runs. The checks compared manual and assisted search across 53 eligible listings and verified dashboard authorization, mixed units, reservations, 52 distinct matches, stale results and manual fallback. See the [expansion tracker](WASTETRADE_AI_EXPANSION_PLAN.md) for fixture IDs and independent review. Actual Sarvam interpretation and ranking remain unverified.

AI3 verification passed locally with simulated Prism and Extract responses. The executable JAR, 74 Maven tests, TypeScript and frontend build passed. Isolated PostgreSQL and Chrome checks covered clean and populated migration, duplicate protection, restart recovery and both import-to-publication journeys. The [expansion tracker](WASTETRADE_AI_EXPANSION_PLAN.md) records independent review and limits. Live extraction accuracy, Prism judgment and deployment capacity remain unverified.

AI4 passed local packaging, 74 Maven tests, TypeScript, Vite, isolated PostgreSQL transaction checks, mobile and desktop Chrome workflows and focused independent review. Token Factory was simulated. Account access, live model performance, costs and hosting remain unverified. Keep the assistant disabled pending authorized evaluation.

AI5 uses isolated PostgreSQL, Chrome and a loopback Voice Agents simulator for local checks. See [AI5 evidence](WASTETRADE_AI_EXPANSION_PLAN.md#9-ai5--conversational-voice-assistant). Keep dedicated Voice Agents disabled until the actual workspace, committed agent, languages, audio and transcript behavior, approved cost, retention, region, hosted WSS, microphone policy and proxy settings are verified. Multiple instances require shared revocation or approved session routing.

Stage 2 reused 78 passing backend tests, JAR packaging and populated migration evidence. The final TypeScript and production builds passed. Two isolated runs of `node tests/stage1.mjs --ai6 --only=pres6 --production-ui` used `PRE_CASES=localized,discovery` and `PRE_CASES=production,live`. Chrome ran the minified frontend against the packaged API, PostgreSQL through V6, a test clock and loopback provider simulations. Translation caching, all six filter surfaces, multilingual discovery, capability gating, SSE, polling, trading and rollover passed. See the [functional improvements tracker](WASTETRADE_AI_FUNCTIONAL_IMPROVEMENTS.md) for limitations.

## 18. Release gates

- **D8** requires representative Render and Vercel routing, origins, proxy behavior, buffering, stream timeouts, reconnect, capacity and multi-instance propagation checks. Live delivery is process-local. Do not enable production flags on the strength of local timings.
- **D9** keeps notifications contextual and session-scoped. A persistent inbox, external messaging and durable receipts remain outside scope.
- **D10** requires a durable private volume, backup and restore proof, retention and cleanup review. Local restart coverage does not establish service redeploy persistence.
- **D11** requires the qualified review in §16 and the owner's release decision. Validate real Sarvam separately with authorization and test material. Rehearse migration and rollback with backups before release.
- **E1 data restrictions** remain in force. No real data classification or deletion follows from isolated verification. A production manifest, review and explicit authorization are separate work.

The local evidence covers the candidate and stated test environment. It does not authorize a deployment, production cleanup or a release.
