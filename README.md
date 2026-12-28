<div align="center">

<img src="frontend/public/wastetrade-logo.png" alt="WasteTrade AI Logo" width="120"/>

# WasteTrade AI

### Turning Industrial Waste into Business Opportunity

**An intelligent, multilingual B2B marketplace for industrial waste and recyclable materials, powered by Sarvam AI.**

[![Live Demo](https://img.shields.io/badge/Live_Demo-WasteTrade_AI-16a34a?style=for-the-badge)](https://wastetrade-ai.vercel.app)
[![Sarvam AI](https://img.shields.io/badge/Powered_By-Sarvam_AI-orange?style=for-the-badge)](https://www.sarvam.ai/)
[![GitHub](https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github)](https://github.com/sreeramadasuanish/wastetrade-ai)

![Java](https://img.shields.io/badge/Java-21-orange?logo=openjdk)
![Spring Boot](https://img.shields.io/badge/Spring_Boot-4.2.1-6DB33F?logo=springboot)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-4169E1?logo=postgresql)
![Vercel](https://img.shields.io/badge/Frontend-Vercel-black?logo=vercel)
![Render](https://img.shields.io/badge/Backend-Render-46E3B7?logo=render)

**Built for the Sarvam AI Year-End Hackathon**

[Explore Application](https://wastetrade-ai.vercel.app) · [Architecture Documentation](WasteTrade-AI-Architecture.md) · [Report an Issue](https://github.com/sreeramadasuanish/wastetrade-ai/issues)

</div>

---

## Overview

WasteTrade AI is a B2B industrial waste and recyclable
materials marketplace designed to connect suppliers,
buyers and recyclers through a unified digital platform.

Industries frequently generate reusable materials such
as metal scrap, plastic waste, textile waste and paper
waste. Meanwhile, other businesses actively search for
these materials as affordable production resources.

WasteTrade AI bridges this gap by combining a reliable
deterministic trading engine with multilingual artificial
intelligence powered by Sarvam AI.

The platform enables businesses to discover materials,
publish procurement requirements, receive intelligent
recommendations, negotiate prices, reserve inventory
and complete transactions through a structured workflow.

> Waste is not always the end of a product's lifecycle.
> It can be the beginning of another business opportunity.

---

## The Problem

Industrial recyclable material trading faces several
practical challenges:

- Fragmented and largely unorganized supplier networks.
- Difficulty discovering suitable buyers and suppliers.
- Limited visibility into available inventory.
- Manual negotiations and inconsistent trade records.
- Language barriers between regional businesses.
- Difficulty creating structured material listings.
- Poor synchronization between buyers and suppliers.
- Missed opportunities for industrial waste reuse.
- Lack of transparent material availability and demand.

Traditional marketplaces often focus on discovery
without addressing the complete industrial trading
lifecycle.

---

## Our Solution

WasteTrade AI brings discovery, procurement,
negotiation, inventory management and AI assistance
together in a single platform.

| Challenge | WasteTrade AI Solution |
|---|---|
| Fragmented supplier networks | Unified B2B marketplace |
| Difficulty finding materials | Intelligent deterministic matching |
| Language barriers | Sarvam multilingual translation |
| Manual data entry | AI-assisted drafting and voice input |
| Inventory inconsistencies | Transaction-safe stock reservations |
| Complex negotiations | Structured offers and counteroffers |
| Outdated information | Live synchronization and availability tracking |
| Unclear recommendations | AI-generated match explanations |
| Time-sensitive procurement | Calendar-aware supply and demand |
| Limited trade visibility | Business dashboards and trade history |

---

## What Makes WasteTrade AI Different?

### AI-Assisted, Not AI-Controlled

Artificial intelligence improves accessibility,
productivity and decision support.

Critical business operations remain controlled by
deterministic backend logic.

AI never independently:

- Publishes a material listing.
- Accepts or rejects an offer.
- Changes inventory quantities.
- Confirms a commercial agreement.
- Overrides deterministic matching scores.
- Completes or cancels a deal.

This separation provides the benefits of generative AI
without sacrificing transactional reliability.

### Complete Trading Lifecycle

WasteTrade AI goes beyond listing materials.

It supports the complete journey from material discovery
to negotiation, stock reservation, deal completion
and historical trade management.

### Built for Multilingual Businesses

Sarvam AI enables voice transcription, regional language
translation and natural-language assistance, reducing
language and technical barriers for Indian businesses.

### Reliable Engineering

The application incorporates transaction management,
concurrency protection, business-level authorization,
calendar-aware availability and live synchronization.

---

## Core Features

### 1. Accounts and Business Management

- User registration and authentication.
- Business creation and profile management.
- JWT-based authentication.
- BCrypt password hashing.
- Business-level tenant isolation.
- Protected application routes.
- Administrative access control.

### 2. Supplier Listings

Businesses can publish recyclable materials with:

- Material name and category.
- Material description.
- Quantity and measurement unit.
- Quality grade.
- Expected selling price.
- Business location.
- Availability start and end dates.
- Material images.

Supported listing workflows include:

- Draft creation.
- Editing and publishing.
- Pausing and resuming.
- Inventory availability tracking.
- Upcoming and expired availability.
- Historical listing management.
- Deletion of eligible unused drafts.

Owner-facing listing categories distinguish active,
upcoming, paused, draft and historical records.

Fully reserved inventory is distinguished from exhausted
inventory.

### 3. Buyer Requirements

Buyers can create structured procurement requirements
specifying:

- Required material.
- Material category.
- Required quantity and unit.
- Minimum quality grade.
- Budget range.
- Procurement location.
- Required start date and deadline.

The platform tracks:

- Requested quantity.
- Confirmed quantity.
- Completed quantity.
- Outstanding demand.
- Requirement fulfillment progress.
- Upcoming and expired requirements.
- Closed and fulfilled requirements.

Partial fulfillment across multiple suppliers is
supported.

### 4. Marketplace Discovery

The marketplace provides server-side:

- Keyword search.
- Material category filtering.
- Quality filtering.
- Location filtering.
- Quantity and price filtering.
- Unit-aware comparisons.
- Availability and date filtering.
- Allowlisted sorting.
- Pagination.

Filters and sorting are applied before pagination,
ensuring consistent result counts and discovery behavior.

Marketplace eligibility considers material availability,
listing status and positive available inventory.

Calendar-aware eligibility is implemented and locally
verified, with production activation subject to release
configuration and verification.

### 5. Intelligent Material Matching

The matching engine connects buyer requirements with
eligible supplier listings using deterministic rules.

Matching considers:

- Material category.
- Quantity compatibility.
- Available inventory.
- Quality requirements.
- Price compatibility.
- Measurement unit compatibility.
- Geographic distance.
- Supply and demand availability windows.
- Outstanding procurement requirements.
- Existing negotiation and agreement state.

Sarvam AI generates understandable explanations of
the verified matching factors.

### 6. Offers and Negotiation

- Create purchase offers.
- Receive and review offers.
- Submit counteroffers.
- Accept, reject or withdraw eligible offers.
- Maintain immutable negotiation revisions.
- Separate active negotiations from historical records.
- Validate current inventory and requirement demand.
- Prevent acceptance of stale or incompatible terms.

### 7. Deals and Inventory Management

Accepted offers create confirmed commercial agreements.

The trading engine supports:

- Atomic inventory reservations.
- Partial material procurement.
- Deal completion.
- Deal cancellation.
- Automatic reservation release.
- Confirmed, completed and cancelled deal views.
- Historical agreement preservation.
- Concurrent transaction protection.

### 8. Business Dashboards

Dashboards provide business-specific insights into:

- Published and available listings.
- Inventory grouped by measurement unit.
- Active buyer requirements.
- Outstanding procurement demand.
- Distinct eligible material matches.
- Incoming actionable offers.
- Confirmed and historical deals.
- Contextual availability notifications.

Dashboard metrics link users to the corresponding
application views.

### 9. Live Synchronization

The application implements:

- Authenticated Server-Sent Events (SSE).
- Controlled polling fallback.
- Post-commit change notifications.
- Cross-user data synchronization.
- Request deduplication.
- Stale response protection.
- Calendar-boundary refresh.
- Focus and reconnect recovery.

The design updates affected views without requiring
full-page reloads.

Live refresh preserves relevant user inputs, filters,
pagination, scroll positions and editing state.

Deployment-specific live transport verification remains
a production release requirement.

### 10. Administration

Administrative capabilities include:

- Platform statistics.
- User account status management.
- Listing moderation.
- Restricted administrative endpoints.
- Preservation of existing trade history when listings
  are removed from public discovery.

---

## Powered by Sarvam AI

WasteTrade AI integrates three Sarvam AI models through
direct HTTP communication using Spring RestClient.

These integrations address practical business needs
rather than introducing an unrelated chatbot.

| Sarvam Model | AI Capability | Application Feature |
|---|---|---|
| `sarvam-105b` | Language understanding and generation | Listing drafts, requirement drafts and match explanations |
| `saaras:v4` | Speech-to-text | Voice-based material and requirement input |
| `mayura:v1` | Multilingual translation | Regional language translation |

### Sarvam 105B — Intelligent Drafting

Businesses can describe their materials or procurement
needs using natural language.

For example:

> We have 500 kilograms of Grade A copper scrap
> available in Hyderabad at ₹450 per kilogram.

Sarvam 105B assists in extracting structured fields
from the description.

The extracted information is presented as an editable
draft. Users review and confirm the information before
saving or publishing.

This reduces repetitive manual data entry.

### Sarvam 105B — Explainable Matching

The Java matching engine first calculates eligibility
and compatibility using verified business data.

Sarvam 105B then converts those factors into
human-readable explanations.

For example:

> This supplier is a suitable match because the
> available material meets your quality requirement,
> falls within your budget and has sufficient stock.

The example is illustrative. Actual explanations are
generated from the available matching factors.

AI does not determine the authoritative match score.

### Saaras — Voice-Based Input

Users can record or upload supported audio instead
of manually typing lengthy material descriptions.

The transcription can be reviewed and used as input
for AI-assisted drafting.

This helps businesses that prefer speaking in their
regional language or have limited typing experience.

### Mayura — Multilingual Translation

The translation integration supports English and
ten Indian languages:

| Language | Language Code |
|---|---|
| English | en-IN |
| Hindi | hi-IN |
| Telugu | te-IN |
| Tamil | ta-IN |
| Kannada | kn-IN |
| Malayalam | ml-IN |
| Marathi | mr-IN |
| Gujarati | gu-IN |
| Bengali | bn-IN |
| Punjabi | pa-IN |
| Odia | od-IN |

Multilingual assistance makes industrial procurement
and material listing workflows more accessible.

---

## AI Processing Architecture

```mermaid
flowchart TD
    A[User Input] --> B{Input Type}
    B -->|Voice| C[Saaras Speech-to-Text]
    B -->|Text| D[Text Input]
    C --> D
    D --> E[Mayura Translation When Requested]
    D --> F[Sarvam 105B Draft Extraction]
    E --> F
    F --> G[Structured Editable Draft]
    G --> H[User Review]
    H --> I[Backend Validation]
    I --> J[Save or Publish]

    K[Java Matching Engine] --> L[Verified Match Factors]
    L --> M[Sarvam 105B Explanation]
    M --> N[Human-Readable Recommendation]
```

### Responsible AI Design

- AI-generated information requires user review.
- Business rules are enforced by the backend.
- AI responses are validated before use.
- Manual workflows remain available when AI fails.
- AI cannot independently execute commercial transactions.
- Deterministic matching remains independent of AI.
- API credentials remain on the backend.

---

## Complete User Journey

```mermaid
flowchart TD
    A[Register and Create Business]
    A --> B{Business Activity}
    B -->|Supply| C[Create Material Listing]
    B -->|Demand| D[Create Buyer Requirement]
    C --> E[Marketplace Discovery]
    D --> F[Deterministic Matching]
    E --> F
    F --> G[AI Match Explanation]
    F --> H[Create Offer]
    G --> H
    H --> I[Negotiate or Counteroffer]
    I --> J{Offer Accepted}
    J -->|Yes| K[Confirmed Deal]
    J -->|No| L[Negotiation History]
    K --> M[Reserve Inventory]
    M --> N{Deal Outcome}
    N -->|Complete| O[Deduct Stock]
    N -->|Cancel| P[Release Reservation]
    O --> Q[Update Dashboards and History]
    P --> Q
```

---

## System Architecture

WasteTrade AI follows a layered architecture that
separates presentation, business logic, persistence
and AI integrations.

```mermaid
flowchart TB
    U[Supplier / Buyer / Administrator]

    subgraph Frontend["Frontend - Vercel"]
        R[React and TypeScript]
        UI[Responsive UI Components]
        S[API Services and Live Updates]
        R --> UI
        UI --> S
    end

    subgraph Backend["Backend - Render"]
        API[Spring Boot REST API]
        SEC[JWT Authentication and Authorization]
        CTRL[Controllers and DTOs]
        BL[Business Service Layer]
        ME[Deterministic Matching Engine]
        TE[Trading and Inventory Engine]
        LIVE[Live Update Service]
        AI[Sarvam AI Integration Layer]
        REPO[JPA Repositories]

        API --> SEC
        SEC --> CTRL
        CTRL --> BL
        BL --> ME
        BL --> TE
        BL --> LIVE
        BL --> AI
        BL --> REPO
    end

    subgraph Data["Persistence"]
        DB[(PostgreSQL)]
        FS[Listing Image Storage]
    end

    subgraph Sarvam["Sarvam AI"]
        LLM[Sarvam 105B]
        STT[Saaras]
        TR[Mayura]
    end

    U --> R
    S -->|HTTPS REST| API
    LIVE -->|SSE / Polling Recovery| S
    REPO --> DB
    BL --> FS
    AI --> LLM
    AI --> STT
    AI --> TR
```

For the comprehensive architecture, refer to:

[WasteTrade-AI-Architecture.md](WasteTrade-AI-Architecture.md)

---

## Deterministic Matching Engine

The matching engine is implemented in Java and
operates independently of generative AI.

### Matching Pipeline

1. Identify eligible supplier listings.
2. Validate buyer requirement eligibility.
3. Normalize compatible measurement units.
4. Check material and quality compatibility.
5. Validate available stock and outstanding demand.
6. Evaluate price compatibility.
7. Calculate geographic distance.
8. Evaluate applicable availability windows.
9. Calculate weighted compatibility scores.
10. Return ranked eligible recommendations.
11. Optionally generate AI explanations.

### Unit Normalization

The platform supports compatible mass conversions:

- 1 TONNE = 1,000 KG.
- Quantity and price comparisons use compatible units.
- PIECE-based quantities are not treated as mass.

### Quality Comparison

Quality grades follow the hierarchy:

```text
Grade A > Grade B > Grade C
```

A supplier must satisfy the buyer's minimum applicable
quality requirement.

### Geographic Compatibility

The matching engine uses the Haversine formula
to calculate geographic distance where coordinates
are available.

### Calendar Awareness

The enhanced matching implementation evaluates:

- Supplier availability dates.
- Buyer procurement dates.
- Overlapping availability windows.
- Current eligibility.
- Upcoming and expired material availability.

Future or expired records do not become eligible
merely because their material attributes match.

---

## Inventory and Transaction Integrity

Inventory is managed using deterministic business rules
and database transactions.

### Inventory Calculation

```text
Available Quantity =
Remaining Quantity - Confirmed Reserved Quantity
```

### Example

| Inventory State | Quantity |
|---|---:|
| Remaining stock | 1,000 KG |
| Confirmed reservations | 400 KG |
| Available stock | 600 KG |

If a confirmed 400 KG deal is completed:

| Inventory State | Quantity |
|---|---:|
| Remaining stock | 600 KG |
| Confirmed reservations | 0 KG |
| Available stock | 600 KG |

If the deal is cancelled instead, its reservation is
released and the available quantity becomes 1,000 KG,
assuming no other reservations.

### Transaction Protection

The backend incorporates:

- Pessimistic database write locking.
- Atomic offer acceptance and stock reservation.
- Fresh entity-state validation after locking.
- Duplicate action protection.
- Stale edit detection.
- Transactional completion and cancellation.
- Preservation of confirmed commercial terms.
- Post-commit event publication.

These mechanisms are designed to prevent overselling,
double reservations and inconsistent trade states.

---

## Real-Time Synchronization

```mermaid
sequenceDiagram
    participant B as Buyer
    participant API as Spring Boot
    participant DB as PostgreSQL
    participant L as Live Update Service
    participant S as Supplier

    B->>API: Accept eligible offer
    API->>DB: Validate and reserve inventory
    DB-->>API: Transaction committed
    API-->>B: Confirmed deal
    API->>L: Publish authorized change event
    L-->>S: Notify affected session
    S->>API: Refresh affected data
    API-->>S: Updated inventory and deal state
```

The live synchronization architecture is designed
to avoid unnecessary full-page reloads.

It includes:

- Scoped change events.
- Authenticated subscriptions.
- Controlled polling recovery.
- Request coalescing.
- Background data refresh.
- Stale response suppression.
- Calendar-boundary invalidation.
- Session-aware notification handling.

The transport has been verified in isolated local
multi-session testing. Production transport and
capacity verification remain pending.

---

## Technology Stack

### Frontend

| Technology | Purpose |
|---|---|
| React 19 | Component-based user interface |
| TypeScript 5.8 | Type-safe frontend development |
| Vite 6 | Development and production build tooling |
| Tailwind CSS v4 | Responsive application styling |
| React Router v7 | Application routing |
| Axios | HTTP communication |
| Lucide React | Interface icons |

### Backend

| Technology | Purpose |
|---|---|
| Java 21 | Core application development |
| Spring Boot 4.2.1 | Backend application framework |
| Spring WebMVC | REST API development |
| Spring Security | Authentication and authorization |
| Spring Data JPA | Database access |
| Hibernate | Object-relational mapping |
| Maven | Dependency and build management |
| Jackson | JSON processing |
| Lombok | Java boilerplate reduction |
| Spring Boot Actuator | Application health monitoring |

### Database and AI

| Technology | Purpose |
|---|---|
| PostgreSQL | Relational data persistence |
| Flyway | Version-controlled database migrations |
| Sarvam 105B | Draft extraction and explanations |
| Saaras | Speech-to-text |
| Mayura | Multilingual translation |
| Spring RestClient | Direct Sarvam API communication |

### Deployment

| Platform | Responsibility |
|---|---|
| GitHub | Source code and version control |
| Vercel | Frontend hosting |
| Render | Backend hosting |
| PostgreSQL | Persistent application data |

---

## Database Design

The application uses a relational database with six
core business tables.

| Table | Responsibility |
|---|---|
| businesses | Business identity and profile information |
| users | User accounts and business associations |
| listings | Supplier materials, inventory and availability |
| requirements | Buyer procurement demand |
| offers | Negotiation terms and counteroffer history |
| deals | Confirmed and historical commercial agreements |

### Conceptual Entity Relationships

```mermaid
erDiagram
    BUSINESSES ||--o{ USERS : contains
    BUSINESSES ||--o{ LISTINGS : publishes
    BUSINESSES ||--o{ REQUIREMENTS : creates
    LISTINGS ||--o{ OFFERS : receives
    REQUIREMENTS o|--o{ OFFERS : relates_to
    OFFERS ||--o| DEALS : produces
    LISTINGS ||--o{ DEALS : reserves_stock
    OFFERS o|--o{ OFFERS : previous_revision
```

### Database Migrations

| Migration | Purpose |
|---|---|
| V1__initial_schema.sql | Initial relational schema |
| V2__listing_revision.sql | Listing revision and stale-update protection |
| V3__business_dates.sql | Supply and demand availability dates |

Flyway manages database schema evolution.

Hibernate uses schema validation rather than
automatically modifying the production schema.

---

## Security and Reliability

The application incorporates security controls at
multiple layers.

### Authentication and Authorization

- JWT-based access tokens.
- BCrypt password hashing.
- Business-level tenant isolation.
- Protected frontend routes.
- Backend resource ownership validation.
- Administrative role restrictions.
- Session expiry handling.

### API and Data Protection

- Request validation.
- Parameterized persistence queries.
- Allowlisted sorting.
- Controlled CORS configuration.
- Environment-based secret management.
- Consistent API error handling.
- Authorized live-update events.
- Restricted image retrieval.

### Image Handling

- JPEG, PNG and WebP validation.
- Maximum upload size of 5 MB.
- MIME and magic-byte validation.
- Transaction-aware image cleanup.
- Concurrent image replacement protection.
- Rollback-safe storage operations.

Production-grade storage durability, backup restoration
and qualified security review remain release requirements.

---

## Testing and Verification

WasteTrade AI has undergone staged implementation,
corrective development and integrated local verification.

### Reported Local Verification Results

| Verification | Result |
|---|---|
| Maven automated tests | 66/66 passed |
| Backend executable JAR | Passed |
| Frontend TypeScript typecheck | Passed |
| Frontend production build | Passed |
| Fresh PostgreSQL initialization | Passed |
| Populated database migration | Passed |
| Buyer and supplier workflows | Passed |
| Concurrent inventory reservations | Passed |
| Calendar-boundary workflows | Passed |
| Authentication and privacy checks | Passed |
| Image rollback and local persistence | Passed |
| Mobile, tablet and desktop checks | Passed |
| Mocked AI failure and manual recovery | Passed |
| Focused independent verification | Passed |

### Local Live-Update Performance

The successful integrated load-test runs reported:

| Metric | SSE | Polling Fallback |
|---|---:|---:|
| Concurrent sessions | 20 | 20 |
| Test duration | 15 minutes | 15 minutes |
| Observed updates | 1,900/1,900 | 1,900/1,900 |
| P95 update latency | 677 ms | 4.103 s |
| Maximum update latency | 960 ms | 4.472 s |
| Unexpected full-page reloads | 0 | 0 |

An earlier SSE run experienced unexpected document
reloads. A subsequent isolated-bundle run passed,
although the original reload trigger was not conclusively
identified.

These measurements describe controlled local testing,
not production service-level guarantees.

### Verification Documentation

- [Corrective Implementation Plan](WASTETRADE_AI_IMPLEMENTATION_MASTER_PLAN.md)
- [Enhancement and Acceptance Plan](WASTETRADE_AI_ENHANCEMENT_PLAN.md)
- [System Architecture](WasteTrade-AI-Architecture.md)

---

## Project Structure

```text
SARVAM_AI_HACK/
|
|-- src/
|   |-- main/
|   |   |-- java/com/example/SARVAM_AI_HACK/
|   |   |   |-- ai/
|   |   |   |-- config/
|   |   |   |-- controller/
|   |   |   |-- dto/
|   |   |   |-- entity/
|   |   |   |-- exception/
|   |   |   |-- repository/
|   |   |   |-- security/
|   |   |   |-- service/
|   |   |   |-- validation/
|   |   |
|   |   |-- resources/
|   |       |-- application.properties
|   |       |-- db/migration/
|   |           |-- V1__initial_schema.sql
|   |           |-- V2__listing_revision.sql
|   |           |-- V3__business_dates.sql
|   |
|   |-- test/
|
|-- frontend/
|   |-- public/
|   |-- src/
|   |   |-- components/
|   |   |-- context/
|   |   |-- layouts/
|   |   |-- pages/
|   |   |-- routes/
|   |   |-- services/
|   |   |-- types/
|   |   |-- utils/
|   |
|   |-- index.html
|   |-- package.json
|   |-- vite.config.ts
|
|-- tests/
|   |-- e1.mjs
|   |-- e2.mjs
|   |-- e3.mjs
|   |-- e4.mjs
|   |-- e5.mjs
|   |-- e6.mjs
|   |-- e7.mjs
|   |-- isolation.mjs
|   |-- isolation.test.mjs
|   |-- load5.mjs
|   |-- Additional integration tests
|
|-- pom.xml
|-- WasteTrade-AI-Architecture.md
|-- WASTETRADE_AI_IMPLEMENTATION_MASTER_PLAN.md
|-- WASTETRADE_AI_ENHANCEMENT_PLAN.md
|-- README.md
```

---

## Getting Started

### Prerequisites

- Java Development Kit 21.
- Node.js 20 or later.
- npm.
- PostgreSQL 14 or later.
- Git.
- Sarvam AI API key for AI-assisted features.

Core trading functionality is designed to remain
available without AI assistance.

### 1. Clone the Repository

```bash
git clone https://github.com/sreeramadasuanish/wastetrade-ai.git

cd wastetrade-ai
```

### 2. Create the Database

```sql
CREATE DATABASE wastetrade;
```

Flyway applies the applicable database migrations
during backend startup.

### 3. Configure Environment Variables

| Variable | Required | Description |
|---|---|---|
| DB_URL | Yes | PostgreSQL JDBC connection URL |
| DB_USER | Yes | Database username |
| DB_PASSWORD | Yes | Database password |
| JWT_SECRET | Yes | Secure JWT signing secret |
| SARVAM_API_KEY | For AI | Sarvam AI API subscription key |
| SPRING_PROFILES_ACTIVE | Optional | Spring application profile |
| SERVER_PORT | Optional | Backend server port |
| FILE_STORAGE_LOCAL_ROOT | Optional | Image storage directory |
| SECURITY_CORS_ALLOWED_ORIGINS | Optional | Allowed frontend origins |

Use a securely generated JWT secret with sufficient
entropy and never commit real credentials.

### 4. Start the Backend

#### Windows PowerShell

```powershell
$env:DB_URL="jdbc:postgresql://localhost:5432/wastetrade"
$env:DB_USER="postgres"
$env:DB_PASSWORD="your-database-password"
$env:JWT_SECRET="your-secure-random-signing-secret"
$env:SARVAM_API_KEY="your-sarvam-api-key"

.\mvnw.cmd spring-boot:run
```

#### macOS / Linux

```bash
export DB_URL="jdbc:postgresql://localhost:5432/wastetrade"
export DB_USER="postgres"
export DB_PASSWORD="your-database-password"
export JWT_SECRET="your-secure-random-signing-secret"
export SARVAM_API_KEY="your-sarvam-api-key"

./mvnw spring-boot:run
```

Backend URL:

```text
http://localhost:8080
```

Health endpoint:

```text
http://localhost:8080/actuator/health
```

### 5. Start the Frontend

Open a separate terminal:

```bash
cd frontend
npm install
npm run dev
```

Frontend URL:

```text
http://localhost:5173
```

---

## REST API Overview

| Base Endpoint | Responsibility |
|---|---|
| /api/v1/auth | Authentication |
| /api/v1/users | User profile management |
| /api/v1/businesses | Business management |
| /api/v1/listings | Supplier listings and images |
| /api/v1/requirements | Buyer requirements |
| /api/v1/marketplace | Material discovery |
| /api/v1/matches | Deterministic matching |
| /api/v1/offers | Offers and counteroffers |
| /api/v1/deals | Deal lifecycle management |
| /api/v1/ai | Sarvam AI assistance |
| /api/v1/dashboard | Business dashboard metrics |
| /api/v1/admin | Administration |
| /actuator/health | Backend health monitoring |

### AI Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/v1/ai/draft | AI-assisted structured drafting |
| POST | /api/v1/ai/explain | Match explanation |
| POST | /api/v1/ai/transcribe | Speech transcription |
| POST | /api/v1/ai/translate | Multilingual translation |

For detailed API contracts, live-update interfaces,
business rules and data relationships, refer to the
architecture documentation.

---

## Build and Test

### Backend Tests

```powershell
.\mvnw.cmd test
```

### Backend Packaging

```powershell
.\mvnw.cmd clean package
```

### Frontend Verification

```bash
cd frontend

npm run typecheck
npm run build
```

### Integration Testing

The `tests/` directory contains isolated integration,
browser, concurrency, lifecycle and performance
verification scripts.

Follow the architecture and verification documentation
for their required environment and execution procedures.

Never execute fixture-writing tests against a
production database.

---

## Deployment

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Database | PostgreSQL |
| Version Control | GitHub |

### Application

**https://wastetrade-ai.vercel.app**

### Repository

**https://github.com/sreeramadasuanish/wastetrade-ai**

### Production Considerations

Before enabling all enhanced functionality in
production, verify:

- Database migration and backup readiness.
- Deployment-specific live-update transport.
- Calendar-aware feature configuration.
- Production API and frontend compatibility.
- Durable image storage and restoration.
- Actual Sarvam provider connectivity.
- Environment variables and secret management.
- Qualified security review.

Local acceptance results do not replace production
deployment verification.

---

## Sustainability and Social Impact

WasteTrade AI aims to support a more connected
and efficient circular economy.

### Environmental Objectives

- Encourage industrial material reuse.
- Reduce avoidable disposal of recyclable materials.
- Support resource-efficient manufacturing.
- Improve visibility into reusable industrial waste.
- Connect waste generators with potential recyclers.

### Economic Objectives

- Help suppliers discover commercial opportunities.
- Help buyers identify suitable material sources.
- Reduce manual procurement effort.
- Improve inventory and negotiation transparency.
- Support small and medium-sized businesses.

### Accessibility Objectives

- Reduce language barriers.
- Support regional-language business interactions.
- Enable voice-assisted data entry.
- Simplify digital participation in industrial trading.

The platform aligns conceptually with:

- SDG 8 — Decent Work and Economic Growth.
- SDG 9 — Industry, Innovation and Infrastructure.
- SDG 12 — Responsible Consumption and Production.

These are intended outcomes. Environmental savings
and commercial impact have not yet been quantified
through a real-world deployment study.

---

## Future Roadmap

WasteTrade AI is designed for incremental expansion
without compromising its core trading engine.

### Planned Sarvam AI Integrations

| Product | Proposed Feature |
|---|---|
| Bulbul | Multilingual spoken material and trade summaries |
| Prism | AI-assisted listing and requirement consistency checks |
| Document AI | Extract material data from industrial documents |
| Token Factory | AI-assisted negotiation and offer analysis |
| Voice Agents | Interactive multilingual marketplace assistant |

### Additional Improvements

- Persistent notification inbox.
- Advanced business analytics.
- Material price trend insights.
- Logistics and transportation integration.
- Expanded procurement assistance.
- Production scalability improvements.
- Measurable circular-economy impact reporting.

These are proposed capabilities and are not presented
as currently implemented features.

---

## Documentation

| Document | Description |
|---|---|
| [Architecture](WasteTrade-AI-Architecture.md) | Comprehensive system architecture, database design, API contracts and workflows |
| [Corrective Implementation Plan](WASTETRADE_AI_IMPLEMENTATION_MASTER_PLAN.md) | Functional corrections and verification history |
| [Enhancement Plan](WASTETRADE_AI_ENHANCEMENT_PLAN.md) | Calendar-aware features, lifecycle enhancements and integrated acceptance |

---

## Hackathon Submission

WasteTrade AI was developed for the
**Sarvam AI Year-End Hackathon**.

The project demonstrates how Indian-language AI
technologies can be meaningfully integrated into
a practical industrial business application.

Rather than replacing established business logic
with generative AI, WasteTrade AI combines reliable
software engineering with accessible and explainable
AI assistance.

---

## Acknowledgements

Special thanks to Sarvam AI for enabling developers
to build multilingual and India-focused AI applications.

This project brings together artificial intelligence,
software engineering, industrial procurement and
circular-economy principles to explore a more
accessible approach to recyclable material trading.

<div align="center">

---

### WasteTrade AI

**Intelligent Trade. Sustainable Industry. Circular Economy.**

Built with Java, React, PostgreSQL and Sarvam AI.

**From Waste to Worth.**

[Explore WasteTrade AI](https://wastetrade-ai.vercel.app)

</div>
