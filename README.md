# RESQNET – Autonomous Emergency Response & Supply Chain Logistics Swarm

RESQNET is a full-stack multi-agent emergency command center built to coordinate disaster monitoring, relief inventory allocation, flood-safe route optimization, emergency fleet tracking, and autonomous supply deliveries.

## Multi-Agent Architecture

Seven specialized AI agents collaborate over a shared PostgreSQL + WebSocket coordination bus:

1. **Disaster Monitoring Agent** — Tracks live weather (Open-Meteo / OpenWeatherMap with clearly labeled simulated fallback), classifies disaster severity, and publishes hazard alerts.
2. **Resource Management Agent** — Audits food, drinking water, medical kits, blankets, and rescue equipment across regional warehouses, predicts shortages, and selects optimal fulfillment depots.
3. **Route Optimization Agent** — Computes elevated flood-avoidance delivery corridors prioritizing convoy safety over raw distance and executes dynamic rerouting when roads flood.
4. **Vehicle Tracking Agent** — Tracks ambulances, relief trucks, rescue boats, supply vans, and 4x4 units (clearly labeled simulated GPS telemetry) and assigns units by terrain and payload capacity.
5. **Emergency Request Prioritization Agent** — Scores incoming relief requests (0–100) by life-safety indicators, hazard proximity, and medical demand.
6. **Logistics Coordination Agent** — Orchestrates end-to-end autonomous dispatches, commits deliveries, and updates fleet and inventory records.
7. **AI Decision and Reporting Agent** — Produces explainable decision traces for every dispatch and synthesizes executive situation reports via Gemini AI (with a deterministic rule-based fallback if `GEMINI_API_KEY` is unavailable).

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Leaflet + OpenStreetMap, Recharts, Lucide React
- **Backend**: Node.js, Express, WebSockets (`ws`), `@google/genai` (server-side)
- **Database & Auth**: PostgreSQL (Cloud SQL via Drizzle ORM) + Firebase Authentication

## Database Tables

`users`, `emergencies`, `emergency_requests`, `warehouses`, `inventory`, `vehicles`, `routes`, `deliveries`, `agents`, `agent_logs`, `notifications`

## Setup & Execution

1. Configure environment variables based on `.env.example` (`GEMINI_API_KEY`, optional `OPENWEATHER_API_KEY`, and `SQL_*` PostgreSQL parameters).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Push the Drizzle PostgreSQL schema:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts --force
   ```
4. Start the full-stack server (Express + WebSockets + Vite):
   ```bash
   npm run dev
   ```
5. Run automated swarm logic tests:
   ```bash
   npm test
   ```
6. Build for production:
   ```bash
   npm run build
   npm start
   ```
