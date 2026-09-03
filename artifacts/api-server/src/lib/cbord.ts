const BASE_URL = "https://netnutrition.cbord.com/nn-prod/Duke";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export type Unit = { id: string; name: string };
export type MenuPeriod = { menuOid: string; name: string; date: string };
export type MenuItem = {
  detailOid: string;
  categoryId: string;
  name: string;
  servingSizeText: string;
  allergens: string[];
};
export type MenuCategory = {
  categoryId: string;
  header: string;
  items: MenuItem[];
};
export type MenuData = { categories: MenuCategory[] };
export type DishSelectionHint = "pick_one" | "pick_any";
export type MenuDishSection = {
  role: string;
  selectionHint: DishSelectionHint;
  header: string;
  categoryId: string;
  items: MenuItem[];
};
export type MenuDish = { dishName: string; sections: MenuDishSection[] };
export type DishMenuData = { dishes: MenuDish[]; standalone: MenuCategory[] };
export type Nutrition = {
  name: string;
  servingSizeText: string;
  servingSizeGrams: number | null;
  calories: number | null;
  proteinG: number | null;
  totalFatG: number | null;
  totalCarbG: number | null;
  qualifiers: Record<string, string>;
  dataWarning?: {
    message: string;
  };
};

type Cached<T> = { value: T; expiresAt: number };
type PanelPayload = {
  success?: boolean;
  panels?: Array<{ id: string; html: string }>;
};
const cache = new Map<string, Cached<unknown>>();
const itemContexts = new Map<string, { unitId?: string; menuOid?: string }>();
const itemMetadata = new Map<string, MenuItem>();
const menuUnitContexts = new Map<string, string>();

const decodeHtml = (value: string): string =>
  value
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, decimal: string) =>
      String.fromCodePoint(Number.parseInt(decimal, 10)),
    )
    .replace(/\s+/g, " ")
    .trim();

const getCached = <T>(key: string): T | undefined => {
  const entry = cache.get(key) as Cached<T> | undefined;
  if (!entry || entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
};

const setCached = <T>(key: string, value: T): T => {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
};

class CbordSession {
  private cookies = new Map<string, string>();

  private captureCookies(response: Response): void {
    const headers = response.headers as Headers & {
      getSetCookie?: () => string[];
    };
    const values =
      headers.getSetCookie?.() ??
      (response.headers.get("set-cookie")
        ? [response.headers.get("set-cookie") as string]
        : []);
    for (const value of values) {
      const pair = value.split(";", 1)[0];
      const separator = pair.indexOf("=");
      if (separator > 0) {
        this.cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
      }
    }
  }

  private async request(path = "", body?: URLSearchParams): Promise<Response> {
    const response = await fetch(`${BASE_URL}${path}`, {
      method: body ? "POST" : "GET",
      redirect: "manual",
      headers: {
        Accept: body ? "application/json, text/javascript, */*; q=0.01" : "text/html",
        ...(this.cookies.size
          ? {
              Cookie: [...this.cookies]
                .map(([name, value]) => `${name}=${value}`)
                .join("; "),
            }
          : {}),
        ...(body
          ? {
              "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
              "X-Requested-With": "XMLHttpRequest",
            }
          : {}),
      },
      body,
      signal: AbortSignal.timeout(60_000),
    });
    this.captureCookies(response);
    return response;
  }

  async initialize(): Promise<string> {
    const first = await this.request();
    await first.arrayBuffer();
    if (first.status !== 302 && !first.ok) {
      throw new Error(`CBORD initialization failed with ${first.status}`);
    }
    const second = await this.request();
    if (!second.ok) {
      throw new Error(`CBORD session failed with ${second.status}`);
    }
    return second.text();
  }

  async selectUnit(unitId: string): Promise<string> {
    const response = await this.request(
      "/Unit/SelectUnitFromSideBar",
      new URLSearchParams({ unitOid: unitId }),
    );
    if (!response.ok) throw new Error(`CBORD unit request failed with ${response.status}`);
    return panelHtml((await response.json()) as PanelPayload, "itemPanel", "menuPanel");
  }

  async selectMenu(menuOid: string): Promise<string> {
    const response = await this.request(
      "/Menu/SelectMenu",
      new URLSearchParams({ menuOid }),
    );
    if (!response.ok) throw new Error(`CBORD menu request failed with ${response.status}`);
    return panelHtml((await response.json()) as PanelPayload, "itemPanel");
  }

  async nutrition(detailOid: string): Promise<string> {
    const response = await this.request(
      "/NutritionDetail/ShowItemNutritionLabel",
      new URLSearchParams({ detailOid }),
    );
    if (!response.ok) {
      throw new Error(`CBORD nutrition request failed with ${response.status}`);
    }
    return response.text();
  }
}

const panelHtml = (
  payload: PanelPayload,
  ...ids: string[]
): string => {
  if (!payload.success) throw new Error("CBORD returned an unsuccessful response");
  for (const id of ids) {
    const html = payload.panels?.find((panel) => panel.id === id)?.html;
    if (html) return html;
  }
  return "";
};

const parseUnits = (html: string): Unit[] => {
  const units = new Map<string, Unit>();
  const pattern = /data-unitoid=['"](\d+)['"][^>]*title=['"]([^'"]+)['"]|title=['"]([^'"]+)['"][^>]*data-unitoid=['"](\d+)['"]/gi;
  for (const match of html.matchAll(pattern)) {
    const id = match[1] ?? match[4];
    const name = decodeHtml(match[2] ?? match[3] ?? "");
    if (id && name) units.set(id, { id, name });
  }
  const fallback =
    /unitsSelectUnit\((\d+)\);?["']?[^>]*>([^<]+)<\/a>/gi;
  for (const match of html.matchAll(fallback)) {
    units.set(match[1], { id: match[1], name: decodeHtml(match[2]) });
  }
  return [...units.values()].sort((a, b) => a.name.localeCompare(b.name));
};

const parsePeriods = (html: string): MenuPeriod[] => {
  const periods: MenuPeriod[] = [];
  let date = "";
  const tokenPattern =
    /<header[^>]*class=['"][^'"]*card-title[^'"]*['"][^>]*>([\s\S]*?)<\/header>|menuListSelectMenu\((\d+)\);?[^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(tokenPattern)) {
    if (match[1]) date = decodeHtml(match[1]);
    if (match[2]) {
      periods.push({
        menuOid: match[2],
        name: decodeHtml(match[3] ?? "Meal period"),
        date,
      });
    }
  }
  return periods;
};

const parseItems = (html: string): MenuData => {
  const categories = new Map<string, MenuCategory>();
  const categoryPattern =
    /toggleCourseItems\(this,\s*(\d+)\);[\s\S]*?<div role=['"]button['"]>([\s\S]*?)<i/gi;
  for (const match of html.matchAll(categoryPattern)) {
    categories.set(match[1], {
      categoryId: match[1],
      header: decodeHtml(match[2]),
      items: [],
    });
  }

  const rowPattern =
    /<tr[^>]*data-categoryid=['"](\d+)['"][^>]*class=['"][^'"]*cbo_nn_item(?:Primary|Alternate)Row[^'"]*['"][^>]*>([\s\S]*?)<\/tr>/gi;
  for (const row of html.matchAll(rowPattern)) {
    const categoryId = row[1];
    const content = row[2];
    const oid = content.match(/data-detailoid=['"](-?\d+)['"]/)?.[1];
    const anchor = content.match(
      /<a[^>]*id=['"]showNutrition_-?\d+['"][^>]*>([\s\S]*?)<\/a>/i,
    )?.[1];
    if (!oid || !anchor) continue;
    const name = decodeHtml(anchor.replace(/<span[\s\S]*$/i, ""));
    const allergens = [...anchor.matchAll(/<img[^>]*title=['"]([^'"]+)['"]/gi)].map(
      (match) => decodeHtml(match[1]),
    );
    const cells = [...content.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)];
    const servingSizeText = decodeHtml(cells[2]?.[1] ?? "");
    const category = categories.get(categoryId) ?? {
      categoryId,
      header: "Menu items",
      items: [],
    };
    category.items.push({ detailOid: oid, categoryId, name, servingSizeText, allergens });
    categories.set(categoryId, category);
  }
  return { categories: [...categories.values()].filter((category) => category.items.length) };
};

const normalizedHeader = (header: string): string =>
  header.replace(/\s+/g, " ").trim();

const roleFromChoice = (choice: string): string => {
  const normalized = normalizedHeader(choice).toLowerCase();
  if (normalized.includes("base")) return "Base";
  if (normalized.includes("inside")) return "Inside";
  if (normalized.includes("protein") || normalized.includes("fish")) {
    return normalized.includes("fish") ? "Fish" : "Protein";
  }
  if (normalized.includes("vegetable")) return "Vegetables";
  if (normalized.includes("topping")) return "Toppings";
  if (normalized.includes("dressing")) return "Dressing";
  if (normalized.includes("sauce")) return "Sauce";
  return normalizedHeader(choice)
    .replace(/\s*-\s*choose\b.*$/i, "")
    .replace(/\s*choose\b.*$/i, "")
    .trim() || "Ingredients";
};

type DishCategoryMatch = {
  dishName: string;
  role: string;
};

const dishCategoryMatch = (header: string): DishCategoryMatch | undefined => {
  const normalized = normalizedHeader(header);

  if (/^Every Day Poke Bowl\s*\(Base\b/i.test(normalized)) {
    return { dishName: "Poke Bowl", role: "Base" };
  }
  const pokePreset = normalized.match(
    /^(.+?)\s+Poke Bowl\s+Toppings and Sauces$/i,
  );
  if (pokePreset) {
    return { dishName: "Poke Bowl", role: normalizedHeader(pokePreset[1]) };
  }

  if (/^Every Day Rice Bowl Base\b/i.test(normalized)) {
    return { dishName: "Rice Bowl", role: "Base" };
  }
  const ricePreset = normalized.match(
    /^(.+?)\s+Bowl\s+Toppings and Sauces?$/i,
  );
  if (ricePreset && !/\bPoke$/i.test(ricePreset[1])) {
    return { dishName: "Rice Bowl", role: normalizedHeader(ricePreset[1]) };
  }

  const makeRiceBowl = normalized.match(
    /^Make Your Own Rice Bowl\s*\(([^)]+)\)$/i,
  );
  if (makeRiceBowl) {
    return {
      dishName: "Make Your Own Rice Bowl",
      role: roleFromChoice(makeRiceBowl[1]),
    };
  }

  const sashimiBowl = normalized.match(/^Sashimi Bowl\s*\(([^)]+)\)$/i);
  if (sashimiBowl) {
    return {
      dishName: "Sashimi Bowl",
      role: roleFromChoice(sashimiBowl[1]),
    };
  }
  if (/^Sashimi Bowl Dressing$/i.test(normalized)) {
    return { dishName: "Sashimi Bowl", role: "Dressing" };
  }

  const makeRoll = normalized.match(/^Make Your Own Roll\s*\(([^)]+)\)$/i);
  if (makeRoll) {
    return {
      dishName: "Make Your Own Roll",
      role: roleFromChoice(makeRoll[1]),
    };
  }

  if (/^Ramen\s*\(Base\)$/i.test(normalized)) {
    return { dishName: "Ramen", role: "Base" };
  }
  if (/^Ramen\s*\(Toppings\)$/i.test(normalized)) {
    return { dishName: "Ramen", role: "Toppings" };
  }

  if (/^Salmon & Tuna Tower\s*\(Choose Your Protein\)$/i.test(normalized)) {
    return { dishName: "Salmon & Tuna Tower", role: "Protein" };
  }
  if (/^Salmon and Tuna Tower Toppings\b/i.test(normalized)) {
    return { dishName: "Salmon & Tuna Tower", role: "Toppings" };
  }

  return undefined;
};

const selectionHintFor = (
  header: string,
  role: string,
): DishSelectionHint =>
  role === "Base" || /\bchoose one\b|\bchoose your protein\b/i.test(header)
    ? "pick_one"
    : "pick_any";

export const groupMenuData = (menu: MenuData): DishMenuData => {
  const dishes = new Map<string, MenuDish>();
  const standalone: MenuCategory[] = [];

  for (const category of menu.categories) {
    const match = dishCategoryMatch(category.header);
    if (!match) {
      standalone.push(category);
      continue;
    }

    const dish = dishes.get(match.dishName) ?? {
      dishName: match.dishName,
      sections: [],
    };
    dish.sections.push({
      role: match.role,
      selectionHint: selectionHintFor(category.header, match.role),
      header: category.header,
      categoryId: category.categoryId,
      items: category.items,
    });
    dishes.set(match.dishName, dish);
  }

  return { dishes: [...dishes.values()], standalone };
};

const nutrient = (html: string, label: string): number | null => {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = html.match(
    new RegExp(`${escaped}<\\/span><span[^>]*>(?:&nbsp;|\\s)*(NA|[\\d.]+)`, "i"),
  );
  if (!match || match[1].toUpperCase() === "NA") return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
};

const parseNutrition = (html: string, fallback?: MenuItem): Nutrition => {
  if (!html.trim()) throw new Error("CBORD returned an empty nutrition label");
  if (/id=['"]errorPanel['"]/i.test(html)) {
    if (!fallback) throw new Error("CBORD could not resolve this nutrition label");
    return {
      name: fallback.name,
      servingSizeText: fallback.servingSizeText,
      servingSizeGrams: null,
      calories: null,
      proteinG: null,
      totalFatG: null,
      totalCarbG: null,
      qualifiers: {},
      dataWarning: {
        message:
          "Duke lists this live menu item but does not currently provide a nutrition label.",
      },
    };
  }
  const name = decodeHtml(
    html.match(/class=['"]cbo_nn_LabelHeader['"]>([\s\S]*?)<\/td>/i)?.[1] ?? "",
  );
  const servingSizeText = decodeHtml(
    html.match(/Serving Size<\/div><div[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? "",
  );
  const calorieMatch = html.match(
    /Amount Per Serving[\s\S]*?Calories<\/span><\/div><div[^>]*>(NA|[\d.]+)/i,
  );
  const calories =
    !calorieMatch || calorieMatch[1].toUpperCase() === "NA"
      ? null
      : Number(calorieMatch[1]);
  const grams = servingSizeText.match(/\(([\d.]+)\s*g\)/i);
  return {
    name,
    servingSizeText,
    servingSizeGrams: grams ? Number(grams[1]) : null,
    calories,
    proteinG: nutrient(html, "Protein"),
    totalFatG: nutrient(html, "Total Fat"),
    totalCarbG: nutrient(html, "Total Carbohydrate"),
    qualifiers: {},
  };
};

export const clearCbordCache = (prefix?: string): number => {
  let removed = 0;
  for (const key of cache.keys()) {
    if (!prefix || key.startsWith(prefix)) {
      cache.delete(key);
      removed += 1;
    }
  }
  if (!prefix) itemContexts.clear();
  return removed;
};

export const getUnits = async (refresh = false): Promise<Unit[]> => {
  if (!refresh) {
    const existing = getCached<Unit[]>("units");
    if (existing) return existing;
  }
  const session = new CbordSession();
  const units = parseUnits(await session.initialize());
  if (!units.length) throw new Error("No Duke dining units were returned");
  return setCached("units", units);
};

export const getUnitMenu = async (
  unitId: string,
  refresh = false,
): Promise<{ unitId: string; periods: MenuPeriod[]; directItems: MenuData | null }> => {
  const key = `unit:${unitId}`;
  if (!refresh) {
    const existing = getCached<{ unitId: string; periods: MenuPeriod[]; directItems: MenuData | null }>(key);
    if (existing) return existing;
  }
  const session = new CbordSession();
  await session.initialize();
  const html = await session.selectUnit(unitId);
  const periods = parsePeriods(html);
  for (const period of periods) {
    menuUnitContexts.set(period.menuOid, unitId);
  }
  const directItems = periods.length ? null : parseItems(html);
  for (const item of directItems?.categories.flatMap((category) => category.items) ?? []) {
    itemContexts.set(item.detailOid, { unitId });
    itemMetadata.set(item.detailOid, item);
  }
  return setCached(key, { unitId, periods, directItems });
};

export const getMenuItems = async (
  menuOid: string,
  unitId?: string,
  refresh = false,
): Promise<MenuData> => {
  const key = `menu:${unitId ?? "unknown"}:${menuOid}`;
  if (!refresh) {
    const existing = getCached<MenuData>(key);
    if (existing) return existing;
  }
  const session = new CbordSession();
  await session.initialize();
  const resolvedUnitId = unitId ?? menuUnitContexts.get(menuOid);
  if (resolvedUnitId) await session.selectUnit(resolvedUnitId);
  const data = parseItems(await session.selectMenu(menuOid));
  for (const item of data.categories.flatMap((category) => category.items)) {
    itemContexts.set(item.detailOid, { unitId: resolvedUnitId, menuOid });
    itemMetadata.set(item.detailOid, item);
  }
  return setCached(key, data);
};

export const getNutrition = async (
  detailOid: string,
  context: { unitId?: string; menuOid?: string } = {},
): Promise<Nutrition> => {
  const resolved = context.unitId || context.menuOid ? context : itemContexts.get(detailOid);
  if (!resolved?.unitId && !resolved?.menuOid) {
    const error = new Error("The item context is stale");
    error.name = "StaleDetailOidError";
    throw error;
  }
  const session = new CbordSession();
  await session.initialize();
  if (resolved.unitId) await session.selectUnit(resolved.unitId);
  if (resolved.menuOid) await session.selectMenu(resolved.menuOid);
  return parseNutrition(await session.nutrition(detailOid), itemMetadata.get(detailOid));
};