WasteTrade AI Logo

WasteTrade AI
WasteTrade AI is a B2B industrial waste and recyclable materials marketplace that connects suppliers, buyers, and recyclers across metal, plastic, textile, and paper exchanges. It pairs a deterministic Java trading engine (listings, requirements, matching, offers, deals, and inventory reservations) with Sarvam AI assistance for voice transcription, multilingual translation, draft extraction, and match explanations.

Features
Accounts & Businesses: Registration with business creation, BCrypt password hashing, JWT authentication, profile & business management, and business-level tenant isolation.
Supplier Listings & Images: Create, edit, publish, pause, resume, and delete unused draft listings. Supports validated JPEG/PNG/WebP image upload and access-controlled retrieval (5 MB limit, magic-byte validation, local filesystem storage).
Buyer Requirements: Create, edit, publish, and manage material demand requirements with category, unit, quantity, quality grade, price range, and location validation.
Marketplace Discovery: Server-side search, filtering (category, quality, price, location, minimum available quantity), allowlisted sorting, and pagination.
Deterministic Matching Engine: Rule-based eligibility checks, unit normalization (KG ↔ TONNE), quality comparison (A > B > C), Haversine distance calculation, and weighted scoring — owned exclusively by Java.
Negotiation, Offers & Deals: Immutable counteroffer revision chain, accept/reject/withdraw actions, and pessimistic write locking (PESSIMISTIC_WRITE) to prevent concurrent overselling. Accepting an offer atomically creates a CONFIRMED deal and reserves stock; completion deducts stock and cancellation releases the reservation.
Sarvam AI Assistance: Optional, user-reviewed assistance on listing/requirement forms and match cards — AI never auto-publishes listings or overrides deterministic match scores.
Dashboards: Supplier and buyer dashboards aggregating live listing, requirement, match, offer, deal, and unit-grouped available inventory figures.
Administration: ADMIN-only endpoints and UI for platform statistics, user account status management, and listing moderation (removing a listing hides it from the marketplace while preserving existing deals).
AI Technology Stack
WasteTrade AI integrates 3 models from Sarvam AI via direct HTTP (RestClient, no external AI SDKs):

Model ID	Provider	Purpose	Endpoint
sarvam-105b	Sarvam AI	Draft field extraction from free text & natural-language match explanations	POST /api/v1/ai/draft, POST /api/v1/ai/explain
saaras:v4	Sarvam AI	Speech-to-text transcription of uploaded/recorded audio (max 5 MB)	POST /api/v1/ai/transcribe
mayura:v1	Sarvam AI	Translation across English and 10 Indian languages (en-IN, bn-IN, gu-IN, hi-IN, kn-IN, ml-IN, mr-IN, od-IN, pa-IN, ta-IN, te-IN)	POST /api/v1/ai/translate
No vision/image AI or OCR models are used (image upload uses standard MIME, size, and magic-byte validation).
Matching scores are deterministic — sarvam-105b only explains precomputed score factors from MatchingService.
Tech Stack
Backend

Java 21, Spring Boot 4.2.1, Maven Wrapper (./mvnw / .\mvnw.cmd)
Spring WebMVC, Spring Data JPA, Hibernate ORM (ddl-auto=validate)
PostgreSQL, Flyway (V1__initial_schema.sql)
Spring Security, JWT (jjwt 0.13.0), Spring Boot Actuator
Lombok, Jackson 3 (tools.jackson)
Frontend

React 19, TypeScript 5.8, Vite 6
Tailwind CSS v4, React Router v7
Axios, lucide-react
Project Structure
SARVAM_AI_HACK/
├── src/
│   ├── main/
│   │   ├── java/com/example/SARVAM_AI_HACK/
│   │   │   ├── ai/          # SarvamProperties, SarvamClient, AiService
│   │   │   ├── config/      # SecurityConfig, CorsConfig
│   │   │   ├── controller/  # REST controllers (/api/v1/*)
│   │   │   ├── dto/         # Request & response DTOs
│   │   │   ├── entity/      # JPA entities & enums
│   │   │   ├── exception/   # Domain exceptions & GlobalExceptionHandler
│   │   │   ├── repository/  # Spring Data JPA repositories
│   │   │   ├── security/    # JWT filter, service & handlers
│   │   │   ├── service/     # Business logic & matching engine
│   │   │   └── validation/  # CoordinateValidator
│   │   └── resources/
│   │       ├── application.properties
│   │       └── db/migration/V1__initial_schema.sql
│   └── test/                # JUnit / Mockito unit tests
├── frontend/
│   ├── public/
│   │   └── wastetrade-logo.png
│   ├── src/
│   │   ├── components/      # Reusable UI components & AiAssistPanel
│   │   ├── context/         # AuthContext
│   │   ├── layouts/         # AppShell & AuthLayout
│   │   ├── pages/           # Application views
│   │   ├── routes/          # AppRoutes, ProtectedRoute, AdminRoute
│   │   ├── services/        # Axios API client & service modules
│   │   ├── types/           # TypeScript contracts
│   │   └── utils/           # Formatting helpers
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── pom.xml
└── WasteTrade-AI-Architecture.md
Database Schema
Flyway manages schema initialization in src/main/resources/db/migration/V1__initial_schema.sql with 6 tables:

businesses
users
listings (remaining_quantity tracks unsold stock; available quantity is derived by subtracting CONFIRMED deal quantities)
requirements
offers (immutable counteroffer chain via previous_offer_id)
deals
Prerequisites
Java 21 (JDK 21)
Node.js 20+ and npm
PostgreSQL 14+ (tested on PostgreSQL 18.3)
A Sarvam AI API key (optional for core trading; required for /api/v1/ai/* features)
Environment Variables
Configure these environment variables before starting the backend (do not commit secrets to source control):

Variable	Required	Description
DB_URL	Yes	PostgreSQL JDBC URL (e.g., jdbc:postgresql://localhost:5432/wastetrade)
DB_USER	Yes	PostgreSQL username
DB_PASSWORD	Yes	PostgreSQL password
JWT_SECRET	Yes	Signing secret for JWT access tokens (min 32+ characters / 256-bit)
SARVAM_API_KEY	For AI features	Sarvam AI api-subscription-key
SPRING_PROFILES_ACTIVE	Optional	Defaults to local in application.properties
SERVER_PORT	Optional	Defaults to 8080
FILE_STORAGE_LOCAL_ROOT	Optional	Directory for uploaded listing images (defaults to ./storage)
SECURITY_CORS_ALLOWED_ORIGINS	Optional	Allowed frontend origin (defaults to http://localhost:5173)
Getting Started
1. Create the PostgreSQL database
CREATE DATABASE wastetrade;
Flyway will automatically apply V1__initial_schema.sql on startup, and Hibernate runs with ddl-auto=validate.

2. Run the Backend (Spring Boot)
Windows (PowerShell):

$env:DB_URL="jdbc:postgresql://localhost:5432/wastetrade"
$env:DB_USER="postgres"
$env:DB_PASSWORD="your-password"
$env:JWT_SECRET="your-secure-256-bit-secret"
$env:SARVAM_API_KEY="your-sarvam-api-key"

.\mvnw.cmd spring-boot:run
macOS / Linux:

export DB_URL="jdbc:postgresql://localhost:5432/wastetrade"
export DB_USER="postgres"
export DB_PASSWORD="your-password"
export JWT_SECRET="your-secure-256-bit-secret"
export SARVAM_API_KEY="your-sarvam-api-key"

./mvnw spring-boot:run
The backend starts at http://localhost:8080 (health check: http://localhost:8080/actuator/health).

3. Run the Frontend (React + Vite)
cd frontend
npm install
npm run dev
The frontend starts at http://localhost:5173.

API Overview
Base Path	Purpose
/api/v1/auth	Registration, login, and logout
/api/v1/users	Current user profile (/me)
/api/v1/businesses	Business profile retrieval & updates
/api/v1/listings	Supplier listing CRUD, image upload/fetch, publish
/api/v1/requirements	Buyer requirement CRUD & lifecycle
/api/v1/marketplace	Search, filtering, sorting, and pagination
/api/v1/matches	Deterministic matching for buyer requirements
/api/v1/offers	Offer creation, counteroffers, accept, reject, withdraw, history
/api/v1/deals	Deal tracking, completion, and cancellation
/api/v1/ai	Sarvam AI transcribe, translate, draft, and explain
/api/v1/dashboard	Supplier and buyer dashboard aggregations
/api/v1/admin	ADMIN-only stats, user status management, listing moderation
/actuator/health	Application health check
Verification & Build Commands
Backend tests:

.\mvnw.cmd test
(Offline mode: .\mvnw.cmd -o -B test — 58 unit tests passing.)

Frontend typecheck & production build:

cd frontend
npm run typecheck
npm run build
Known Limitations & Production Notes
Refresh tokens: security.jwt.refresh-token-expiration is present in application.properties, but refresh token endpoints are not implemented; access tokens expire after 15 minutes.
Frontend tests: No automated frontend test runner (e.g., Vitest/Playwright) is configured yet.
Backend test scope: Automated Maven tests are unit tests; live PostgreSQL, concurrency, and RBAC flows are verified via end-to-end HTTP checks against an isolated database.
Production overrides: Override SPRING_PROFILES_ACTIVE, SECURITY_CORS_ALLOWED_ORIGINS, FILE_STORAGE_LOCAL_ROOT, database credentials, JWT_SECRET, and SARVAM_API_KEY before deploying outside local development.
Architecture reference: See WasteTrade-AI-Architecture.md for the full design specification.
