# Architecture (as implemented, Milestone 1)

```text
curricula repo (pinned ref in curricula.lock.json)
   │  npm run content:sync  (or CURRICULA_PATH)
   ▼
.cache/curricula  (gitignored build input)
   │
   ▼
src/content  ── FsContentSource → parseCourse → Course view model ─┐
   planned.ts (temporary "Coming soon" stubs) ─────────────────────┤
                                                                   ▼
                                                    catalogue.ts: getCatalogue()
                                                                   │
                                      src/pages, src/components (static HTML, no runtime fetch)
```

## Responsibilities

- **Presentation** (`src/pages`, `src/components`, `src/layouts`, `src/styles`): static Astro pages. Only `catalogue.ts` is imported for content. Design tokens in `src/styles/tokens.css` (light and dark).
- **Content access** (`src/content`): the `ContentSource` interface is the seam. `FsContentSource` reads `courses/*` (catalogue) and `examples/*` (flagged `illustrative`) from a checkout. `parseCourse` is pure and validates against the draft v0.1 manifest shape: `schema_version` must be `0.x`, status must be a known lifecycle label, required fields are enforced, and referenced files are resolved only inside the course directory. Every file a manifest references (competencies, lessons, practice, evaluation guide) must exist, otherwise the course is rejected, so the portal never shows dead links or misleading counts. Duplicate course IDs are rejected (first wins). Rejected courses become build warnings (`issues`); with `CONTENT_STRICT=1` (set in CI) any issue fails the build.
- **Version awareness**: every course records `schemaVersion`, content `version` and the source `ref` (SHA/tag); links go to that exact revision. Content changes only when `curricula.lock.json` changes in a reviewed PR.
- **Contribution workflows / publication**: not implemented. The Contribute page points to GitHub. See ROADMAP.
- **Testing**: Vitest unit tests for the adapter and search; Playwright (`e2e/`) checks the built catalogue page filters cards in a real browser.
- **Search**: filtering is a pure function (`src/lib/search.ts`) applied client-side as progressive enhancement over server-rendered cards.
- **Status copy**: site-wide maturity notices, the catalogue counter and course-page notices are derived from course statuses by pure helpers in `src/lib/maturity.ts`, so wording such as "Drafts only" changes on its own once reviewed courses exist. Illustrative examples are counted separately from catalogue curricula.

## Boundaries

- No database, LMS, assessment engine or runtime API. Nothing stores learner data. The only sign-in is the dev environment's single admin account for its privacy switch ([ADR 0003](adr/0003-dev-admin-gate.md)).
- Lesson Markdown is not rendered by the portal (links open the file on GitHub). Rendering later requires a sanitizing step; see the untrusted-content rule in CLAUDE.md.
- Planned topics: see [ADR 0002](adr/0002-planned-curricula-placeholders.md). Adapter choice: [ADR 0001](adr/0001-build-time-content-adapter.md).

## Limitations

- `curricula` currently has no `courses/` and no releases; only the illustrative example and planned topics display.
- The UI is English only. A course's `locale` is shown, but routes are not localized yet.
- The production hosting target is undecided; output is a plain static site.

## Dev environment

`dev.openworkplacecommons.org` runs on the Contabo dev VPS. `deploy/dev/` holds its Nginx and Compose files and the upload script; `services/gate/` is a small dependency-free Node service for `/admin/` and the private-mode setting, tested in `tests/gate/`. Pushes to the `dev` branch deploy via `.github/workflows/deploy-dev.yml`. See [deploy/dev/README.md](../deploy/dev/README.md) and [ADR 0003](adr/0003-dev-admin-gate.md).
