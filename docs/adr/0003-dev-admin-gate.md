# ADR 0003: Dev environment with an admin privacy switch

**Status:** accepted (2026-12-21)

**Context:** The portal needs a dev environment at `dev.openworkplacecommons.org` on the Contabo dev VPS. Dev must stay hidden from the public, bots and crawlers. Bots find new hostnames quickly through public certificate logs, so noindex headers alone are not enough. The maintainer asked for the privacy setting to be a system setting on an admin page, not a server config flag. This is the first concrete need for a sign-in, which CLAUDE.md rules out until such a need exists.

**Decision:**

- The Astro site stays fully static. A separate, dependency-free Node service (`services/gate/`) owns `/admin/`, one admin sign-in (scrypt password hash in a file on the server, signed session cookie, CSRF tokens, rate-limited sign-in) and the "Private mode" setting, stored in a JSON file. No database, no user accounts.
- The dev Nginx (`deploy/dev/`) asks the gate (`auth_request`) before serving any page. Private mode is on by default, and the site fails closed if the gate is down. Dev always sends noindex headers and a disallow-all `robots.txt`.
- Deploys run from the `dev` branch only, with an SSH key that can only run a forced upload command. The gate and Nginx config are updated by the operator, not by CI.

**Consequences:** The admin sign-in exists only on dev and protects visibility only; it is not a learner or contributor account and stores no personal data. Production hosting is still undecided. Reusing the gate there would need a separate decision.
