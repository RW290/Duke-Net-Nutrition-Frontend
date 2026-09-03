import { randomUUID } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import { createItemToken, verifyItemToken } from "../lib/item-token";
import { ownerIdFor } from "../lib/session";
import {
  getMenuItems,
  getNutrition,
  getUnitMenu,
  getUnits,
  groupMenuData,
  type MenuData,
  type Nutrition,
} from "../lib/cbord";

const router: IRouter = Router();

type Component = {
  detailOid?: string;
  manualName?: string;
  name?: string;
  quantity?: number;
  menuOid?: string;
  unitId?: string | number;
  calories?: number | null;
  proteinG?: number | null;
  totalFatG?: number | null;
  totalCarbG?: number | null;
};

const emptyNutrition = (): Pick<Nutrition, "calories" | "proteinG" | "totalFatG" | "totalCarbG"> => ({
  calories: 0,
  proteinG: 0,
  totalFatG: 0,
  totalCarbG: 0,
});

const tokenizedMenu = (
  menu: MenuData,
  context: { unitId?: string; menuOid?: string },
): MenuData => ({
  categories: menu.categories.map((category) => ({
    ...category,
    items: category.items.map((item) => ({
      ...item,
      detailOid: createItemToken(item.detailOid, context),
    })),
  })),
});

const scaleNutrition = (nutrition: Nutrition, quantity: number) => ({
  ...nutrition,
  calories: nutrition.calories == null ? null : nutrition.calories * quantity,
  proteinG: nutrition.proteinG == null ? null : nutrition.proteinG * quantity,
  totalFatG: nutrition.totalFatG == null ? null : nutrition.totalFatG * quantity,
  totalCarbG: nutrition.totalCarbG == null ? null : nutrition.totalCarbG * quantity,
  quantity,
});

const computeComponents = async (components: Component[]) => {
  const scaled = await Promise.all(
    components.map(async (component) => {
      const quantity = Number(component.quantity ?? 1);
      if (!Number.isFinite(quantity) || quantity < 0) {
        throw new Error("Each quantity must be a non-negative number");
      }
      const itemToken = component.detailOid;
      const nutrition = itemToken
        ? await (async () => {
            const item = verifyItemToken(itemToken);
            return getNutrition(item.detailOid, {
              unitId: item.unitId,
              menuOid: item.menuOid,
            });
          })()
        : {
            name: component.manualName ?? component.name ?? "Manual item",
            servingSizeText: "Manual entry",
            servingSizeGrams: null,
            calories: component.calories ?? null,
            proteinG: component.proteinG ?? null,
            totalFatG: component.totalFatG ?? null,
            totalCarbG: component.totalCarbG ?? null,
            qualifiers: {},
          };
      return { ...component, ...scaleNutrition(nutrition, quantity) };
    }),
  );

  const totalNutrition = emptyNutrition();
  const incomplete = new Set<string>();
  for (const component of scaled) {
    for (const key of ["calories", "proteinG", "totalFatG", "totalCarbG"] as const) {
      if (component[key] == null) incomplete.add(key);
      else totalNutrition[key] = (totalNutrition[key] ?? 0) + component[key];
    }
  }
  return {
    components: scaled,
    totalNutrition: {
      ...totalNutrition,
      incomplete: [...incomplete],
    },
  };
};

const dishesFromMenu = (
  menu: MenuData,
  context: { unitId?: string; menuOid?: string },
) => {
  const grouped = groupMenuData(menu);
  return {
    dishes: grouped.dishes.map((dish) => ({
      ...dish,
      sections: dish.sections.map((section) => ({
        ...section,
        items: tokenizedMenu({ categories: [{ ...section, items: section.items }] }, context)
          .categories[0].items,
      })),
    })),
    standalone: grouped.standalone.map((category) => ({
      header: category.header,
      items: tokenizedMenu({ categories: [category] }, context).categories[0].items,
    })),
  };
};

let logTableReady: Promise<void> | undefined;
const ensureLogTable = (): Promise<void> => {
  logTableReady ??= pool
    .query(`
      CREATE TABLE IF NOT EXISTS duke_nutrition_log (
        id text PRIMARY KEY,
        owner_id text,
        timestamp timestamptz NOT NULL,
        label text,
        components jsonb NOT NULL,
        total jsonb NOT NULL
      )
    `)
    .then(() => pool.query("ALTER TABLE duke_nutrition_log ADD COLUMN IF NOT EXISTS owner_id text"))
    .then(() => undefined);
  return logTableReady;
};

const refreshRequested = (req: Request): boolean =>
  String(req.query["refresh"] ?? "").toLowerCase() === "true";

router.get("/units", async (req, res, next) => {
  try {
    res.json({ units: await getUnits(refreshRequested(req)) });
  } catch (error) {
    next(error);
  }
});

router.get("/units/lookup", async (req, res, next) => {
  try {
    const name = String(req.query["name"] ?? "").trim();
    const unit = (await getUnits()).find(
      (candidate) => candidate.name.toLowerCase() === name.toLowerCase(),
    );
    res.json(
      unit
        ? { found: true, unit }
        : { found: false, query: name, fallback: "manual_entry" },
    );
  } catch (error) {
    next(error);
  }
});

router.get("/units/:unitId/menus", async (req, res, next) => {
  try {
    const menu = await getUnitMenu(req.params.unitId, refreshRequested(req));
    res.json({
      ...menu,
      directItems: menu.directItems
        ? tokenizedMenu(menu.directItems, { unitId: req.params.unitId })
        : null,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/menus/:menuOid/items", async (req, res, next) => {
  try {
    const unitId = String(req.query["unitId"] ?? "");
    if (!unitId) {
      res.status(422).json({ error: "unitId is required for meal-period menus." });
      return;
    }
    res.json(
      tokenizedMenu(await getMenuItems(req.params.menuOid, unitId, refreshRequested(req)), {
        unitId,
        menuOid: req.params.menuOid,
      }),
    );
  } catch (error) {
    next(error);
  }
});

router.get("/menus/:menuOid/dishes", async (req, res, next) => {
  try {
    const unitId = String(req.query["unitId"] ?? "");
    if (!unitId) {
      res.status(422).json({ error: "unitId is required for meal-period menus." });
      return;
    }
    res.json(
      dishesFromMenu(await getMenuItems(req.params.menuOid, unitId, refreshRequested(req)), {
        unitId,
        menuOid: req.params.menuOid,
      }),
    );
  } catch (error) {
    next(error);
  }
});

router.get("/units/:unitId/dishes", async (req, res, next) => {
  try {
    const menu = await getUnitMenu(req.params.unitId, refreshRequested(req));
    res.json(
      dishesFromMenu(menu.directItems ?? { categories: [] }, {
        unitId: req.params.unitId,
      }),
    );
  } catch (error) {
    next(error);
  }
});

router.get("/items/:detailOid/nutrition", async (req, res, next) => {
  try {
    const item = verifyItemToken(req.params.detailOid);
    res.json(
      await getNutrition(item.detailOid, {
        unitId: item.unitId,
        menuOid: item.menuOid,
      }),
    );
  } catch (error) {
    next(error);
  }
});

router.post("/items/:detailOid/scale", async (req, res, next) => {
  try {
    const quantity = Number(req.body?.quantity ?? 1);
    if (!Number.isFinite(quantity) || quantity < 0) {
      res.status(422).json({ error: "Quantity must be a non-negative number." });
      return;
    }
    const item = verifyItemToken(req.params.detailOid);
    res.json(
      scaleNutrition(
        await getNutrition(item.detailOid, {
          unitId: item.unitId,
          menuOid: item.menuOid,
        }),
        quantity,
      ),
    );
  } catch (error) {
    next(error);
  }
});

router.post("/meals/compute", async (req, res, next) => {
  try {
    const components = Array.isArray(req.body?.components) ? req.body.components : [];
    if (!components.length) {
      res.status(422).json({ error: "At least one component is required." });
      return;
    }
    res.json(await computeComponents(components));
  } catch (error) {
    next(error);
  }
});

router.post("/log", async (req, res, next) => {
  try {
    const ownerId = ownerIdFor(req, res);
    const components = Array.isArray(req.body?.components) ? req.body.components : [];
    if (!components.length) {
      res.status(422).json({ error: "At least one component is required." });
      return;
    }
    const computed = await computeComponents(components);
    const persistedComponents = computed.components.map(
      ({ detailOid: _detailOid, menuOid: _menuOid, unitId: _unitId, ...component }) =>
        component,
    );
    const entry = {
      id: randomUUID(),
      ownerId,
      timestamp: req.body?.timestamp ? new Date(req.body.timestamp) : new Date(),
      label: req.body?.label ?? null,
      components: persistedComponents,
      total: computed.totalNutrition,
    };
    await ensureLogTable();
    await pool.query(
      "INSERT INTO duke_nutrition_log (id, owner_id, timestamp, label, components, total) VALUES ($1, $2, $3, $4, $5, $6)",
      [entry.id, entry.ownerId, entry.timestamp, entry.label, JSON.stringify(entry.components), JSON.stringify(entry.total)],
    );
    res.json(entry);
  } catch (error) {
    next(error);
  }
});

router.get("/log", async (req, res, next) => {
  try {
    const ownerId = ownerIdFor(req, res);
    await ensureLogTable();
    const date = req.query["date"] ? String(req.query["date"]) : undefined;
    const result = date
      ? await pool.query(
          "SELECT id, timestamp, label, components, total FROM duke_nutrition_log WHERE owner_id = $1 AND timestamp >= $2::date AND timestamp < $2::date + interval '1 day' ORDER BY timestamp DESC",
          [ownerId, date],
        )
      : await pool.query(
          "SELECT id, timestamp, label, components, total FROM duke_nutrition_log WHERE owner_id = $1 ORDER BY timestamp DESC",
          [ownerId],
        );
    const dayTotal = emptyNutrition();
    const incomplete = new Set<string>();
    for (const entry of result.rows) {
      for (const key of ["calories", "proteinG", "totalFatG", "totalCarbG"] as const) {
        if (entry.total[key] == null || entry.total.incomplete?.includes(key)) incomplete.add(key);
        else dayTotal[key] = (dayTotal[key] ?? 0) + Number(entry.total[key]);
      }
    }
    res.json({
      date,
      entries: result.rows,
      dayTotal: { ...dayTotal, incomplete: [...incomplete] },
    });
  } catch (error) {
    next(error);
  }
});

router.delete("/log/:entryId", async (req, res, next) => {
  try {
    const ownerId = ownerIdFor(req, res);
    await ensureLogTable();
    const result = await pool.query("DELETE FROM duke_nutrition_log WHERE id = $1 AND owner_id = $2", [
      req.params.entryId,
      ownerId,
    ]);
    if (!result.rowCount) {
      res.status(404).json({ error: "Log entry not found." });
      return;
    }
    res.json({ deleted: true, id: req.params.entryId });
  } catch (error) {
    next(error);
  }
});

router.use((error: unknown, req: Request, res: Response, _next: unknown) => {
  const stale = error instanceof Error && error.name === "StaleDetailOidError";
  const invalidToken = error instanceof Error && error.name === "InvalidItemTokenError";
  req.log.error({ err: error, path: req.path }, "Duke API request failed");
  res.status(stale ? 410 : invalidToken ? 401 : 502).json({
    error: stale
      ? "stale_detail_oid"
      : invalidToken
        ? "invalid_item_token"
        : "duke_service_unavailable",
    message: error instanceof Error ? error.message : "The Duke dining service is unavailable.",
  });
});

export default router;