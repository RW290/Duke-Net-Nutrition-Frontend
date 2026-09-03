---
name: Duke nutrition data warnings
description: Rules for serving-size mismatch warnings in live NetNutrition data.
---

When item nutrition includes `dataWarning`, or a meal total includes `dataWarnings`, retain the warning visibly and require an explicit quantity decision before logging.

**Why:** NetNutrition can attach bulk-package nutrition to a much smaller stated portion, making the uncorrected macro total wildly inaccurate.

**How to apply:** Treat `suggestedQuantity` as an optional one-tap multiplier, not an automatic correction. Always keep a manual quantity path, preserve decimal precision for suggested values, and use a separate edit buffer for numeric input so clearing or typing a decimal does not remove the component. Logged totals are frozen; correcting an existing record requires replacement-style editing or delete-and-relog.

Live menu rows with negative numeric detail IDs are valid CBORD items, but Duke may return an error panel instead of a nutrition label for them. Keep the item visible and return its known name/serving metadata with null macros and an explicit `dataWarning`; never invent zero-valued nutrition.