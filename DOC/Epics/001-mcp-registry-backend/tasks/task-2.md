# Task 2: Registry Service (Config Management)

- **Priority**: 🥇 Core
- **Branch**: `epic/001/task-2-registry`
- **Depends on**: Task 1
- **Files touched**: `src/registry/RegistryManager.ts`, `src/types/index.ts`
- **Status**: [ ] not started

## Acceptance Criteria
- A JSON-backed (or in-memory to start) registry service that can save and load configurations for NPM packages.
- Defines TypeScript interfaces for a registered MCP package (name, npm package name, environment variables, config overrides).

## Steps
- [ ] Create `src/types/index.ts` with interfaces for MCP Config.
- [ ] Create `src/registry/RegistryManager.ts` that can Add/Remove/List registered packages.
- [ ] Write a basic unit test to verify adding and listing works.
