# Task 5: Registration API endpoints

- **Priority**: 🥉 Core
- **Branch**: `epic/001/task-5-api`
- **Depends on**: Task 4
- **Files touched**: `src/server.ts`, `src/routes/registry.ts`
- **Status**: [x] completed

## Acceptance Criteria
- REST API endpoints (`POST /api/registry`, `GET /api/registry`, `DELETE /api/registry/:id`) to register/unregister packages dynamically.
- Integration with the `RegistryManager` and `ProcessManager` so registering a package actually starts it.

## Steps
- [x] Create `src/routes/registry.ts`.
- [x] Hook it up to `server.ts`.
- [x] Write integration test using curl or a simple script to register a package and ensure it starts.
