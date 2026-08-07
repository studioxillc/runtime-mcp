# Task 5: Registration API endpoints

- **Priority**: 🥉 Core
- **Branch**: `epic/001/task-5-api`
- **Depends on**: Task 4
- **Files touched**: `src/server.ts`, `src/routes/registry.ts`
- **Status**: [ ] not started

## Acceptance Criteria
- REST API endpoints (`POST /api/registry`, `GET /api/registry`, `DELETE /api/registry/:id`) to register/unregister packages dynamically.
- Integration with the `RegistryManager` and `ProcessManager` so registering a package actually starts it.

## Steps
- [ ] Create `src/routes/registry.ts`.
- [ ] Hook it up to `server.ts`.
- [ ] Write integration test using curl or a simple script to register a package and ensure it starts.
