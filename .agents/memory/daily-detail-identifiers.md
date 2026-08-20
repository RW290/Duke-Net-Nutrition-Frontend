---
name: Daily detail identifiers
description: Constraint for Duke NetNutrition item identifiers.
---

The Duke nutrition backend reissues `detailOid` values daily. Keep them only in live interaction state and send them to the API when needed; never persist them in localStorage, sessionStorage, or another browser-side cache.

**Why:** A persisted identifier can point at a different item or stop resolving after the backend refreshes its daily source data.

**How to apply:** When adding receipt or manual-entry flows, omit `detailOid` for entries without a real current API identifier rather than inventing a placeholder identifier.