# LedgerDesk

A modular back-office platform for Chartered Accountant (CA) firms. Each service is a plug-in module; the first fully built module is **GST Reconciliation**, which matches a client's purchase register against GSTR-2B and routes every difference to a human reviewer.

## The problem
Small CA firms reconcile purchase records against GSTR-2B by hand every month. Invoice numbers are typed differently, amounts differ by rounding, suppliers file late or not at all, and the work is checked informally. LedgerDesk automates the matching, explains every mismatch in plain language, and enforces a maker-checker review with an audit trail.

> All data in this repo is **synthetic**. No real client data is used. The matching rules and the ₹1 tolerance should be confirmed by a practising CA before real use.

## Features
- **Auth and roles:** JWT login; `accountant` (prepares) and `reviewer` (approves). Passwords hashed with bcrypt; same error and similar timing for unknown email vs wrong password.
- **Clients:** CRUD with GSTIN format validation (accountant writes, reviewer reads).
- **Module registry:** each service is one backend folder plus one registry entry; the sidebar is generated from `GET /api/modules`. Unbuilt services appear as "coming soon" and are not mounted.
- **GST Reconciliation:**
  - Upload purchase register and GSTR-2B as CSV (or JSON via the API); row-level validation with row numbers.
  - Five-pass deterministic matcher: exact, normalized invoice number, amount mismatch, probable invoice typo, probable GSTIN typo; leftovers become *missing in GSTR-2B* / *missing in books*, each with a reason.
  - Maker-checker: only reviewers approve or reject; a decided item cannot be decided twice (atomic update, HTTP 409).
  - Audit log of run creation and every decision (reviewer-only view).
- **Synthetic data generator** with known ground truth, used to measure matcher accuracy.

## Tech stack
MongoDB (Atlas) · Express.js · React 18 (Vite) · Node.js · Mongoose · JWT · bcryptjs · Jest + Supertest

## Architecture
```
client/ (React + Vite)           server/ (Express)
  pages/ Login, Clients,           src/app.js            middleware + route mounting
         Reconciliation, Audit     src/middleware/       auth (JWT, roles), errors, audit
  api.js  fetch + JWT              src/models/           User, Client, AuditLog
        |  /api (Vite proxy)       src/routes/ controllers/   auth, clients, audit
        v                          src/modules/index.js  MODULE REGISTRY
   Express API  <---------------   src/modules/gstReconciliation/
        |                              matcher.js   pure matching engine (no DB)
        v                              parse.js     CSV parsing + validation
     MongoDB                           controller.js, models.js, index.js
```
Key decisions: the matcher is pure functions so it is testable without a database; strict passes run before loose ones so a loose match never steals a strict one; the LLM is deliberately not used for matching, only (planned) for drafting text, so results stay measurable and explainable.

## Setup
Requirements: Node.js 20+, a MongoDB Atlas free cluster (or local MongoDB).

```bash
# server
cd server
npm install
cp .env.example .env        # Windows: copy .env.example .env
# edit .env: MONGODB_URI (with your DB user/password), JWT_SECRET (long random string)
npm run dev                 # http://localhost:5000

# client (second terminal)
cd client
npm install
npm run dev                 # http://localhost:5173
```
Generate a JWT secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## Using the app
1. Open http://localhost:5173 and create an **accountant** account and a **reviewer** account (two browsers or one normal and one private window). *Role selection at sign-up is a demo shortcut; a real deployment would assign roles via an admin.*
2. As accountant: add a client, open **GST Reconciliation**, pick the client and a month, upload `sample-data/purchase_register.csv` and `sample-data/gstr2b.csv`, and run.
3. As reviewer: open the run, filter by result type, approve or reject each flagged item, then check the **Audit log**.

## Testing
```bash
cd server && npm test       # 40 tests
```
Covers auth, role rules, client validation, the module registry, every matcher pass, CSV parsing, the review workflow and audit log, and an accuracy check on synthetic data (5 seeds x 300 invoices: **1500/1500** classified as expected). That score only shows the code follows its own rules, because the data is generated from them; it says nothing about real GSTR-2B files. During development the first run scored 99.8%; the three misses were collisions in the data generator, not matcher bugs.

The full UI workflow (register, add client, upload, reconcile, review, audit) was also run end to end in a headless Chromium browser.

## Known limitations
- Fuzzy matching requires equal amounts, but two genuinely different invoices one digit apart with equal amounts could be paired; such rows go to human review rather than being auto-matched.
- Tolerance (₹1) and rules are not CA-validated; `taxOnMissingIn2B` is a simple sum, not an official ITC figure.
- No LLM-drafted supplier follow-ups yet (planned). Reasons are deterministic text.
- Bank Statement Categorizer and Document Chase Tracker are not built; Notice Reader is listed as "coming soon" to show the extension point.
- No rate limiting, refresh tokens, or email verification; roles are self-selected at sign-up (demo only).
- CSV upload limit: 5,000 rows per file, 2 MB request body.

## AI development experience (Code0)
I used the Code0 VS Code extension (Copilot as the underlying agent) for understanding and reviewing the codebase.

<!-- TODO (yours to complete, in your own words): add 3-5 real activities. For each: the prompt you gave,
     what Code0 answered, what YOU verified independently, and the outcome. -->

### Activity 1: Understanding the login flow
- **Prompt:** asked Code0 to explain the flow from `POST /api/auth/login` to the JWT response, with files and functions in order.
- **Result:** it traced route -> controller -> user lookup -> bcrypt compare -> JWT signing -> response correctly.
- **What I verified:** [confirm you did this] I opened `authRoutes.js`, `authController.js`, `User.js` and checked each claim; the flow was right but several cited line numbers were off (e.g. the auth router mount is `app.js` line 15, not within lines 8-12). It also did not mention that unknown emails skipped `bcrypt.compare`, making them respond faster than wrong passwords, a timing difference that can reveal registered emails.
- **Outcome:** I fixed it by comparing against a dummy hash for unknown users.

### Activity 2: [your next activity]
### Activity 3: [your next activity]
