from __future__ import annotations

import os

import pytest

from app.cbord import CbordClient
from app import parsers


@pytest.mark.live
def test_live_direct_item_halls_expose_current_usable_ids() -> None:
    if os.environ.get("DUKE_LIVE_SMOKE") != "1":
        pytest.skip("set DUKE_LIVE_SMOKE=1 to run the read-only CBORD smoke check")

    client = CbordClient(timeout=30)
    units = {unit["name"]: unit for unit in parsers.parse_units(client.get_landing_html())}

    for hall_name in ("Il Forno", "The Skillet"):
        unit = units.get(hall_name)
        assert unit is not None, f"{hall_name} is missing from the live unit list"
        assert str(unit["id"]).isdigit(), f"{hall_name} has an unusable unit id"

        panels = client.select_unit(unit["id"])
        periods = parsers.parse_menu_periods(panels["menuPanelHtml"])
        assert not periods, f"{hall_name} changed to an unexpected multi-period menu"
        menu = parsers.parse_menu(panels["itemPanelHtml"])
        items = [item for category in menu["categories"] for item in category["items"]]

        assert menu["categories"], f"{hall_name} returned no direct menu categories"
        assert items, f"{hall_name} returned no direct menu items"
        assert all(str(item["detailOid"]).lstrip("-").isdigit() for item in items)