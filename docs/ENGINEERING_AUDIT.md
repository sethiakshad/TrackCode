# TRACKCODE — ENGINEERING AUDIT & CODEBASE INSPECTION REPORT

**Date:** November 2026  
**Auditor:** Antigravity AI Engineering Suite  
**Repository:** TrackCode (`e:\jarvis 2`)  
**Target Environment:** Node.js v22.17.1, Express.js 5.2.1, PostgreSQL / Supabase PostgREST, React 19.2.7, Vite 8.1.3  

---

## 1. Executive Summary

TrackCode is a multi-platform competitive programming and developer analytics platform designed to unify telemetry from **LeetCode**, **Codeforces**, and **GitHub**. This audit provides a rigorous, line-by-line inspection of the frontend, backend, database layers, and algorithm modules.

### Key Audit Findings:
1. **Implemented & Operational Core**:
   - Authentication system using JWT (access + refresh tokens) coupled with Supabase Auth integration.
   - External data synchronization pipelines for LeetCode (GraphQL), Codeforces (REST API), and GitHub (REST API).
   - Multi-platform dashboard analytics displaying combined problems solved, streak calculations, contest histories, and topic proficiencies.
   - Topic mastery aggregation logic mapping 57+ granular platform tags into 8 standardized DSA radar chart dimensions.
   - Friends network and leaderboard standings ranking users by composite problem points and commits.

2. **Critical Architectural & Implementation Gaps**:
   - **Vector-Based 1v1 Matching System**: Mentioned as a primary project bullet on the resume (*"Engineered a vector-based 1v1 player matching system using coding profiles and similarity-based matching, with dynamic ratings based on match outcomes"*). In reality, the codebase had **no vector representation, no similarity computation, and no matchmaking endpoints**. The frontend contained only a decorative "Challenge" button without an action handler.
   - **Personalized Recommendation Engine**: Resume claimed personalized recommendations based on coding performance and weak areas. In reality, `backend/src/services/aiProvider.js` contained a placeholder returning `availableProblems.slice(0, 3)`, and the `problems` table in the database contained **0 rows**, resulting in empty recommendations.
   - **Gemini API Integration**: The Gemini AI Coach context builder is implemented, but the configured `GEMINI_API_KEY` was invalid/expired (HTTP 400 Bad Request: `API_KEY_INVALID`), causing AI calls to fail or fall back to static text.
   - **Frontend Bundle Size**: The production Vite build output was a single monolithic JavaScript bundle of **1,026.35 kB** (293.77 kB gzipped), with zero route-level code splitting or vendor chunk isolation.
   - **Synchronization N+1 HTTP Roundtrips**: During LeetCode synchronization, the backend executed individual upserts per calendar day and topic tag through the Supabase PostgREST proxy (up to 730 sequential HTTP calls per sync), creating a severe latency bottleneck.
   - **Testing Infrastructure**: 0% automated test coverage. `npm test` exited with `"Error: no test specified"`.

---

## 2. Architecture & Tech Stack Overview

```
+-------------------------------------------------------------------------+
|                              FRONTEND                                   |
|   React 19.2 + Vite 8.1 + Tailwind CSS + Lucide Icons + Framer Motion   |
|   Pages: Dashboard, Insights, AICoach, ContestAnalysis, GitHubInsights  |
|   State Management: React Context (Auth, LeetCode, Codeforces, GitHub)  |
|   HTTP Client: Axios instance with auth interceptors                    |
+-------------------------------------------------------------------------+
                                    |
                                    | HTTP / REST (port 5000)
                                    v
+-------------------------------------------------------------------------+
|                               BACKEND                                   |
|   Node.js v22 + Express 5.2.1 + Prisma 7.8 + Supabase Client            |
|   Middleware: CORS, CookieParser, Morgan, JWT Auth                      |
|   Services: LeetCode, Codeforces, GitHub, Analytics, Dashboard, AI     |
+-------------------------------------------------------------------------+
        |                         |                         |
        v                         v                         v
+---------------+         +---------------+         +---------------+
| LeetCode API  |         |Codeforces API |         |  GitHub API   |
| (GraphQL)     |         | (REST)        |         | (REST v3)     |
+---------------+         +---------------+         +---------------+
                                  |
                                  v
+-------------------------------------------------------------------------+
|                               DATABASE                                  |
|   PostgreSQL / Supabase (Remote: db.uuphdmszfdqkiddgjedw.supabase.co)   |
|   Prisma-to-PostgREST Proxy (`backend/src/config/prisma.js`)            |
|   Public Schema: 53 tables (users, profiles, stats, contests, mastery)  |
+-------------------------------------------------------------------------+
```

---

## 3. Feature Implementation Status Matrix

| Feature | Claimed / Intended | Reality in Codebase | Status |
|---|---|---|---|
| **User Authentication** | Supabase Auth + JWT Access/Refresh tokens | Fully implemented with Bcrypt, JWT verification, and cookie storage | **Implemented** |
| **LeetCode Integration** | Fetch user profile, AC count, tags, contest rating, streaks | GraphQL integration working; stores to `leetcode_profiles`, `topic_mastery`, `daily_stats` | **Implemented** |
| **Codeforces Integration** | Fetch rating, rank, submissions, contest history | Official REST API integration; syncs rating history to `contests` and `contest_history` | **Implemented** |
| **GitHub Integration** | Public repos, follower counts, commit events | REST API integration; syncs commits to `daily_stats` and repos to `repositories` | **Implemented** |
| **Dashboard Analytics** | Daily goals, streaks, solved count, recent activity | Fully implemented; computes weekly progress, active streaks, and platform summaries | **Implemented** |
| **Topic Mastery Radar** | 8-dimension category breakdown from granular tags | Fully implemented; maps 57 tags to Arrays, DP, Graphs/Trees, Math, Greedy, etc. | **Implemented** |
| **Contest Analysis** | Contest history, rating trends, peak rating, stats | Fully implemented; calculates average rank, rating delta, and platform distribution | **Implemented** |
| **Friends & Leaderboard** | Friend requests, mutual friendship, leaderboard points | Fully implemented; ranks users by `(leetcodeSolved * 10) + githubCommits` | **Implemented** |
| **1v1 Vector Matching** | Vector-based player matching with dynamic rating updates | **MISSING**: No vector calculation, no matchmaking service, challenge button has no handler | **Missing** |
| **Personalized Recommendations**| Recommendations based on weak topics and difficulty | **PARTIAL/STUB**: Placeholder returning first 3 items; database `problems` table has 0 rows | **Partially Implemented** |
| **AI Coach (Gemini)** | Conversational chatbot with verified user context | Implemented prompt pipeline; API key in `.env` is invalid/expired (`API_KEY_INVALID`) | **Partially Implemented** |
| **Frontend Code Splitting** | High-performance route loading | **MISSING**: Single 1,026 kB bundle; no `React.lazy()` or vendor splitting | **Missing** |
| **Automated Testing** | Unit, integration, and performance test suites | **MISSING**: 0 test files; `backend/package.json` had no test runner configured | **Missing** |
| **API Telemetry & Metrics** | High-resolution latency tracking (P50, P95, P99, RPS) | **MISSING**: Only standard `morgan('dev')` logging; no metric aggregation or headers | **Missing** |
| **In-Memory Caching** | Cache heavy analytics (topic mastery, leaderboard) | **MISSING**: Every request triggers multiple database roundtrips | **Missing** |

---

## 4. Line-by-Line Bottleneck Analysis

### 4.1. Database & External Sync N+1 Roundtrips (`leetcodeService.js`)
In `backend/src/services/leetcodeService.js`:
- Lines 278–314 iterate over all problem tags in batches of 10 and execute `prisma.topic_mastery.upsert(...)`.
- In `backend/src/config/prisma.js`, every `upsert` translates to an initial `findUnique` (`SELECT`) followed by `update` or `insert`.
- Lines 328–365 iterate over up to 365 days of `submissionCalendar` and execute individual `daily_stats.upsert(...)`.
- For an active LeetCode user, this results in:
  $$\text{Total HTTP Requests} = (57 \text{ topics} \times 2) + (365 \text{ calendar days} \times 2) \approx 844 \text{ roundtrips}$$
- Across internet latency to Supabase PostgREST (approx. 100ms per roundtrip), sequential synchronization can take over **30–60 seconds**.

### 4.2. Vector Matching System Deficiency
- Resume explicitly states:
  > *"Engineered a vector-based 1v1 player matching system using coding profiles and similarity-based matching, with dynamic ratings based on match outcomes."*
- Codebase inspection revealed:
  - No matching controller or route in `backend/src/routes/` or `app.js`.
  - No skill vector normalization or cosine similarity function.
  - No Elo rating update formula or match outcome transaction.
  - To defend this bullet in interviews, TrackCode requires a complete, mathematically grounded vector similarity and Elo matchmaking engine.

### 4.3. Recommendation Engine Deficiency
- In `backend/src/services/aiService.js` (lines 47–88):
  ```javascript
  const availableProblems = await prisma.problems.findMany({
    where: { id: { notIn: solvedIds } },
    take: 10,
  });
  if (availableProblems.length === 0) return [];
  ```
- Because `problems` had 0 rows in the database, `generateRecommendations` always returned `[]`.
- There was no difficulty calibration, no weakness weighting, and no offline evaluation metric (Precision@K, NDCG@K).

### 4.4. Frontend Monolithic Bundle Size (`vite.config.js`)
- `vite build` produced:
  ```
  dist/assets/index-DRxULGWe.js   1,026.35 kB │ gzip: 293.77 kB
  ```
- All routes (`Dashboard`, `Insights`, `AICoach`, `ContestAnalysis`, `GitHubInsights`, `FriendsLeaderboard`, `Settings`) were bundled into the entry chunk.
- No dynamic imports (`React.lazy`) were used in `App.jsx`.
- Heavy third-party libraries (`recharts`, `framer-motion`, `lucide-react`) were compiled into the main bundle.

---

## 5. Measurable Engineering Metrics Plan

To transform TrackCode into a production-grade application backed by hard numbers, we must measure and optimize:

1. **API Performance**:
   - P50, P95, P99 response latencies across core endpoints.
   - Throughput (Requests Per Second - RPS).
   - Error rate (%) under concurrent load.
2. **Database & Cache Performance**:
   - Average query execution time before vs. after caching.
   - Cache hit rate (%) and latency reduction.
3. **Algorithm Performance (Vector Matching & Recommendations)**:
   - Vector similarity calculation latency ($\mu$s).
   - Matching throughput (player profiles evaluated / sec).
   - Recommendation generation latency (ms).
   - Offline evaluation quality: Precision@K, Recall@K, NDCG@K, Diversity score.
4. **External Sync Efficiency**:
   - Batching efficiency and latency reduction in profile sync.
   - Duplicate prevention and idempotency.
5. **Frontend Bundle Size**:
   - Initial JS transfer size (kB) reduction.
   - Chunk count and vendor isolation.
6. **Code Reliability & Test Coverage**:
   - Automated test suite pass rate and test coverage percentage.

---

## 6. Execution Roadmap

- [x] **Phase 1**: Complete codebase audit and architecture documentation (`docs/ENGINEERING_AUDIT.md`).
- [ ] **Phase 2 & 11**: Build performance telemetry middleware, caching layer, rate limiting, and benchmark harness.
- [ ] **Phase 3 & 4**: Optimize database query patterns, caching, and external synchronization batching.
- [ ] **Phase 5**: Implement the complete Vector-Based 1v1 Matching Engine with skill vectors, Cosine Similarity, and dynamic Elo ratings.
- [ ] **Phase 6**: Implement the Personalized Recommendation Engine with weak-topic weighting, difficulty calibration, and offline evaluation (Precision@K, NDCG@K).
- [ ] **Phase 7 & 8**: Optimize Analytics computation and AI context construction pipeline with robust fallback handling.
- [ ] **Phase 9**: Optimize frontend bundle with route-level code splitting and manual vendor chunks.
- [ ] **Phase 10**: Build comprehensive unit and integration test suite with coverage reporting.
- [ ] **Phase 12**: Run before-and-after benchmarks and record measured improvements.
- [ ] **Phase 13 & 14**: Generate `docs/PERFORMANCE_REPORT.md`, `docs/OPTIMIZATION_LOG.md`, `docs/RESUME_METRICS.md`, and 4–6 verified resume bullets.

