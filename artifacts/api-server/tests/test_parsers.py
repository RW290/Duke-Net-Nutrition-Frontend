from __future__ import annotations

from pathlib import Path

from app import parsers


FIXTURES = Path(__file__).parent / "fixtures"


def fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def test_parse_units_keeps_live_ids_and_apostrophes() -> None:
    units = parsers.parse_units(fixture("units.html"))

    assert units == [
        {"id": "12", "name": "Il Forno"},
        {"id": "7", "name": "The Skillet"},
        {"id": "16", "name": "Zweli's Café at Duke Divinity"},
    ]


def test_parse_menu_periods_associates_each_period_with_its_date() -> None:
    periods = parsers.parse_menu_periods(fixture("menu-periods.html"))

    assert periods == [
        {"menuOid": "9287549", "name": "Breakfast", "date": "Thursday, September 3, 2026"},
        {"menuOid": "9287550", "name": "Lunch", "date": "Thursday, September 3, 2026"},
        {"menuOid": "9287551", "name": "Dinner", "date": "Thursday, September 3, 2026"},
    ]


def test_parse_direct_menu_includes_primary_and_alternate_rows_and_allergens() -> None:
    menu = parsers.parse_menu(fixture("direct-items.html"))

    assert [category["header"] for category in menu["categories"]] == ["Hot Entrées", "Sides"]
    assert menu["categories"][0]["items"] == [
        {
            "detailOid": "289894230",
            "categoryId": "4692",
            "name": "Scrambled Eggs",
            "servingSizeText": "3/4 Cup Serving",
            "allergens": ["Egg", "Soy"],
        },
        {
            "detailOid": "289894231",
            "categoryId": "4692",
            "name": "Vegan Scrambled Egg Patty",
            "servingSizeText": "Egg Patty",
            "allergens": ["Vegan", "Vegetarian"],
        },
    ]
    assert menu["categories"][1]["items"][0]["name"] == "Bacon"
    assert menu["categories"][1]["items"][0]["allergens"] == []


def test_parse_nutrition_label_preserves_na_macros_and_qualifiers() -> None:
    label = parsers.parse_nutrition_label(fixture("nutrition-label.html"))

    assert label["name"] == "Scrambled Eggs"
    assert label["servingSizeText"] == "3/4 Cup Serving (50g)"
    assert label["servingSizeGrams"] == 50.0
    assert label["servingsPerContainer"] == 1.0
    assert label["calories"] == 100
    assert label["totalFatG"] == 8
    assert label["proteinG"] == 6
    assert label["totalCarbG"] is None
    assert label["sodiumMg"] is None
    assert label["qualifiers"] == {"cholesterolMg": "<"}
    assert label["percentDV"]["totalFatG"] == 12.0
    assert label["ingredients"] == "Eggs, Smart Balance Spread"
    assert label["contains"] == "Egg, Soy"

    macros = parsers.to_macros(label)
    assert macros["calories"] == 100
    assert macros["proteinG"] == 6
    assert macros["totalFatG"] == 8
    assert macros["totalCarbG"] is None
    assert macros["qualifiers"] == {}