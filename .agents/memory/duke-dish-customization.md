---
name: Duke dish customization
description: Structured dishes, preset defaults, and safe in-progress bowl restoration.
---

Dish endpoints organize a buildable dish into sections: a base, then one or more preset sections and optional additions. For preset bowls, begin with the first base choice and all components in the active preset section; do not select every preset simultaneously. All listed components—including Poke fish—are regular selectable ingredients and must not receive a manual-entry exception.

**Why:** Ginger + Soy groups Salmon, Spicy Tuna, and Tuna toppings under one Poke Bowl. Combining them produces an impossible “default” bowl, while the live feed now provides fish as normal nutrition components in each respective topping section.

**How to apply:** Keep the live selection as components for server calculation, but save drafts only as item names and quantities plus hall/menu context. On reload, fetch the current menu and resolve names again because daily detail identifiers rotate. Render live section contents without fixed item-count assumptions: long sections must be independently scrollable and hall-wide ingredient search must filter the full live item set.

The log API exposes create, read, and delete operations but no in-place update operation.

**Why:** Retrospective meal editing must not resend the original entry’s daily identifiers, which may have expired.

**How to apply:** Rebuild the entry from current menu matches by name (or preserve unmatched items as manual components), create the replacement using the original timestamp, then delete the prior entry only after the replacement succeeds.