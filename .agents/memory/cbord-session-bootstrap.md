---
name: CBORD session bootstrap
description: Required session initialization behavior for Duke NetNutrition requests.
---

Start each new CBORD session with one non-followed request to the Duke NetNutrition root, retain every returned cookie, then request the root again before calling unit, menu, or nutrition POST endpoints. Continue merging replacement cookies from every response.

**Why:** The first request redirects back to itself while establishing both the ASP.NET session and load-balancer affinity. Automatically following that redirect can loop, while calling POST endpoints without the completed session returns empty responses or the NetNutrition startup error page.

**How to apply:** Keep redirect handling manual for the bootstrap, use a cookie jar scoped to the request sequence, and preserve the selected unit or menu context before fetching a nutrition label.