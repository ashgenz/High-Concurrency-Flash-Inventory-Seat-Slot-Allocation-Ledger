# FlashLedger Full Project v3 (PS-02)

Updated in v3 based on live testing feedback:
1. **Single Shared Global State Across All 4 Pages**: `Home`, `Dashboard`, `Coldplay Tickets`, and `Airplane Tickets` share one pool store (`coldplay-vip` and `flight-del-bom`) backed by `/api` when connected and persisted in `localStorage` when running in free local mode—so switching pages or refreshing does not wipe holds, sales, or ledger history.
2. **Backend Build & Burst Quota Updates**: `backend/pom.xml` sets `<maven.compiler.release>21</maven.compiler.release>` and pins `spring-boot-maven-plugin` (`3.3.5`), and `max-active-holds-per-user` defaults to `100` (configurable via `FLASHLEDGER_MAX_ACTIVE_HOLDS_PER_USER`).
3. **Architecture & Scale Guide (`docs/SCALE_TO_BILLIONS.md`)** + `docker-compose.yml`.

## Quick Start

### Frontend
```powershell
cd frontend
npm install
npm run dev
```

### Backend (H2 profile)
```powershell
cd backend
mvn clean spring-boot:run
```
