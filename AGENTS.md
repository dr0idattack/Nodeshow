# Repository Guidelines

## Documentation Sources
Keep documentation in `README.md`, `AGENTS.md`, and `architecture.md`. Do not add new documentation
files elsewhere; consolidate updates into these three files so local tooling (Codex, Claude Code,
Gemini CLI) stays aligned.

## Git Workflow
Use PRs for changes into `main`. A local pre-push hook is available at `tools/git-hooks/pre-push`
to block direct pushes to `main` and reinforce the PR workflow. Install it by copying to
`.git/hooks/pre-push` and making it executable.

## Project Structure & Module Organization
Core runtime logic lives in `src/`, organized by domains such as `audio/`, `dmx/`, `engine/`, `services/`, and `video/`. The live lighting runtime is driven by `src/services/LightShowService.ts` (with legacy effect code in `src/engine/LightShowEngine.ts`). Renderer bundles and entry HTML reside in `renderer/`, while visualization UIs ship in `visualization.html` and `visualization_simple.html`. Assets, presets, and shared styles are sourced from `config/`, `styles/`, and `videos/`. Compiled JavaScript emits to `dist/`, and bootstrap scripts (notably `start.sh`) sit at the project root. Mirror feature folders under `tests/` when introducing automated coverage.

## Build, Test, and Development Commands
Use `./start.sh` for the full bootstrap: dependency check, TypeScript build, and Electron launch. Run `npm run build` to compile TypeScript into `dist/` without starting the app. Execute `npm start` for iterative Electron development. Lint with `npm run lint` and enforce formatting via `npm run format` before opening a pull request.

## Coding Style & Naming Conventions
Write TypeScript with 4-space indentation and keep lines under 120 characters. Order imports Node core → third-party → local modules. Prefer dependency-injected services to new singletons. Use `camelCase` for variables and functions, `PascalCase` for classes, and descriptive lowercase strings for channel or ID literals. Avoid casual logging; log actionable context and failure paths only.

## Testing Guidelines
Adopt Vitest (preferred) or Jest under `tests/`, matching the structure of `src/` (e.g., `tests/audio/*.spec.ts`). Mock audio, DMX, Electron, and file I/O boundaries to keep tests deterministic. Run `npm test` (and `npx vitest run --coverage` ahead of reviews) and document any manual validation steps such as live audio capture, DMX fixture checks, or visualization playback in the PR description.

## Commit & Pull Request Guidelines
Follow Conventional Commits (e.g., `feat: audio-engine`, `fix: dmx-bridge`, `chore: build`). Keep each commit buildable and include screenshots or clips for renderer updates. Pull requests should summarize changes, list validation steps (`npm run build`, lint, tests), link related issues, and flag hardware or permissions prerequisites for reviewers.

**Commit Periodically**: When working on a feature branch, commit changes regularly (every few significant changes or before switching context). This preserves work-in-progress, enables easier rollback, and provides checkpoint visibility for collaborators.

## Security & Configuration Tips
Do not commit venue-specific presets; provide sanitized samples under `config/`. Ensure native dependencies (libftdi, NAUDIODON) are installed locally before hardware validation. Capture macOS permission dialogs (microphone, accessibility, screen recording) so touring operators can pre-authorize machines.
