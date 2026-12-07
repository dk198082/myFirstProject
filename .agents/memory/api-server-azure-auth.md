---
name: Entra configuration across environments
description: Deployment overrides and runtime-injected identity settings can differ from workspace settings
---

Do not assume the development workspace and published app use identical Entra registrations or credentials.

**Why:** Earlier login failures came from registering a callback on one environment's Microsoft application while the other environment authenticated through a different application.

**How to apply:** Inspect the actual authorization redirect's non-secret client identifier and callback before choosing which Entra registration to update. Do not hardcode historical application IDs from memory.

Deployment-specific configuration can survive rebuilds and differ from the workspace configuration.

**Why:** A stale deployment redirect override previously caused production to use a legacy callback even when the workspace and newly built source used the correct callback.

**How to apply:** When production behavior differs from a fresh local build, check publishing configuration and actual production authorization redirects instead of repeatedly rebuilding. Workspace secret presence alone does not establish deployment configuration.

Some runtime-injected identity configuration may not appear in the workspace secrets inventory.

**Why:** Earlier Microsoft client configuration was present at runtime but absent from the workspace environment viewer.

**How to apply:** Diagnose using configuration-presence checks and actual login behavior, never by printing credentials. Current code and verified redirects override historical notes.
