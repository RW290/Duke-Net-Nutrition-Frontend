import { getStoredNetId } from './netid';

const API_BASE = (import.meta.env.VITE_API_BASE || 'https://duke-net-nutrition-backend.replit.app').replace(/\/+$/, '');

export type Unit = { id: string | number; name: string };
export type MenuPeriod = { menuOid: string; name: string; date: string; direct?: boolean; [key: string]: unknown };
export type MenuDay = { date: string; label: string; periods: MenuPeriod[]; direct?: boolean };
export type DataWarning = {
  message: string;
  suggestedQuantity?: number;
  [key: string]: unknown;
};
export type Nutrition = {
  calories: number | null;
  proteinG: number | null;
  totalFatG: number | null;
  totalCarbG: number | null;
  serving?: string;
  servingSizeText?: string | null;
  servingSizeGrams?: number | null;
  dataWarning?: DataWarning;
  dataWarnings?: DataWarning[];
  [key: string]: unknown;
};
export type ItemToken = string;
export type FoodItem = {
  detailOid: ItemToken;
  name: string;
  category?: string;
  station?: string;
  menuOid?: string;
  unitId?: string | number;
  servingSizeText?: string | null;
  servingSizeGrams?: number | null;
  foodType?: string;
  nutrition?: Nutrition;
  dataWarning?: DataWarning;
  [key: string]: unknown;
};
export type DishSection = {
  role?: string;
  header?: string;
  selectionHint?: 'pick_one' | 'pick_any' | string;
  categoryId?: string;
  items: FoodItem[];
};
export type Dish = { dishName: string; sections: DishSection[] };
export type StandaloneCategory = { header: string; items: FoodItem[] };
export type FoodTypeSection = { foodType: string; itemCount: number; items: FoodItem[] };
export type DishMenu = { dishes: Dish[]; standalone: StandaloneCategory[]; allItems: FoodItem[]; foodTypeSections?: FoodTypeSection[] };
export type MealComponent = {
  detailOid?: ItemToken;
  name: string;
  quantity: number;
  manualName?: string;
  menuOid?: string;
  unitId?: string | number;
  servingSizeText?: string | null;
  servingSizeGrams?: number | null;
  totalGrams?: number | null;
  nutrition?: Nutrition;
  calories?: number;
  proteinG?: number;
  totalFatG?: number;
  totalCarbG?: number;
  dataWarning?: DataWarning;
  [key: string]: unknown;
};
export type MealTotals = {
  calories: number | null;
  proteinG: number | null;
  totalFatG: number | null;
  totalCarbG: number | null;
  incomplete?: string[];
  dataWarnings?: DataWarning[];
};
export type MealComputation = { totals: MealTotals; components: Record<string, Nutrition> };
export type LogEntry = { id?: string | number; entryId?: string | number; label?: string; timestamp?: string; components?: MealComponent[]; total?: MealTotals; [key: string]: unknown };
export type DayLog = { date: string; entries: LogEntry[]; dayTotal: MealTotals };

const asArray = (value: unknown): any[] => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of ['items', 'data', 'results', 'units', 'periods', 'entries', 'directItems', 'sections', 'categories']) {
      if (Array.isArray(record[key])) return record[key] as any[];
    }
  }
  return [];
};
const num = (value: unknown, fallback = 0) => {
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
};
const macro = (value: unknown) => value == null ? null : num(value);
const servingText = (value: unknown): string | null => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text || null;
};
const servingGrams = (value: unknown): number | null => {
  const grams = value == null || value === '' ? NaN : Number(value);
  return Number.isFinite(grams) && grams > 0 ? grams : null;
};
const normalizeWarning = (value: any): DataWarning | undefined => {
  if (!value) return undefined;
  if (typeof value === 'string') return { message: value };
  if (typeof value !== 'object') return undefined;
  return { ...value, message: String(value.message ?? value.warning ?? 'Nutrition data may be inaccurate.') };
};
const normalizeNutrition = (value: any): Nutrition => {
  const source = value?.nutrition ?? value?.nutrients ?? value?.totalNutrition ?? value?.totals ?? value?.total ?? value?.dayTotal ?? value?.data ?? value ?? {};
  const dataWarning = normalizeWarning(value?.dataWarning ?? source?.dataWarning);
  const rawDataWarnings = value?.dataWarnings ?? source?.dataWarnings;
  return {
    ...source,
    calories: macro(source.calories ?? source.cal ?? source.energy),
    proteinG: macro(source.proteinG ?? source.protein ?? source.protein_g),
    totalFatG: macro(source.totalFatG ?? source.fatG ?? source.totalFat ?? source.fat),
    totalCarbG: macro(source.totalCarbG ?? source.carbsG ?? source.carbohydrates ?? source.carbs),
    serving: source.serving ?? source.servingSize ?? source.portion ?? servingText(source.servingSizeText) ?? undefined,
    servingSizeText: servingText(source.servingSizeText),
    servingSizeGrams: servingGrams(source.servingSizeGrams),
    ...(dataWarning ? { dataWarning } : {}),
    ...(Array.isArray(rawDataWarnings) ? { dataWarnings: rawDataWarnings.map(normalizeWarning).filter(Boolean) as DataWarning[] } : {}),
  };
};
const normalizeItem = (item: any, fallbackMenu?: string, fallbackUnit?: string | number): FoodItem => {
  const dataWarning = normalizeWarning(item?.dataWarning ?? item?.nutrition?.dataWarning);
  return {
    ...item,
    detailOid: String(item?.detailOid ?? item?.detail_oid ?? item?.oid ?? item?.id ?? ''),
    name: String(item?.name ?? item?.itemName ?? item?.title ?? 'Unnamed item'),
    category: item?.category ?? item?.categoryName,
    station: item?.station ?? item?.stationName,
    menuOid: item?.menuOid ?? item?.menu_oid ?? fallbackMenu,
    unitId: item?.unitId ?? item?.unit_id ?? fallbackUnit,
    servingSizeText: servingText(item?.servingSizeText),
    servingSizeGrams: servingGrams(item?.servingSizeGrams),
    nutrition: item?.nutrition ? normalizeNutrition({ ...item.nutrition, ...(dataWarning ? { dataWarning } : {}) }) : undefined,
    ...(dataWarning ? { dataWarning } : {}),
  };
};

export function getApiErrorMessage(error: unknown, fallback = 'The dining service is unavailable right now.'): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

async function responseErrorMessage(response: Response): Promise<string> {
  try {
    const payload = await response.json() as { detail?: unknown; error?: unknown; message?: unknown };
    if (typeof payload.detail === 'string') return payload.detail;
    if (Array.isArray(payload.detail)) {
      const messages = payload.detail
        .map((entry) => entry && typeof entry === 'object' && 'msg' in entry ? String(entry.msg) : '')
        .filter(Boolean);
      if (messages.length) return messages.join(' ');
    }
    if (typeof payload.message === 'string') return payload.message;
    if (typeof payload.error === 'string') return payload.error;
  } catch {}
  return `The dining service returned ${response.status}.`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!(init?.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (path === '/log' || path.startsWith('/log?') || path.startsWith('/log/')) {
    const netId = getStoredNetId();
    if (netId) headers.set('X-Duke-NetID', netId);
  }
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });
  if (!response.ok) throw new Error(await responseErrorMessage(response));
  return response.json() as Promise<T>;
}

async function requestMenuData<T>(path: string, refresh = false): Promise<T> {
  return request<T>(refresh ? `${path}${path.includes('?') ? '&' : '?'}refresh=true` : path);
}

const menuCache = new Map<string, { value: any; expiresAt: number }>();
const menuCacheInFlight = new Map<string, Promise<any>>();

async function cached<T>(key: string, ttlMs: number, refresh: boolean, fetcher: () => Promise<T>): Promise<T> {
  if (!refresh) {
    const hit = menuCache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.value;
    const pending = menuCacheInFlight.get(key);
    if (pending) return pending;
  }
  const promise = fetcher()
    .then((value) => {
      menuCache.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => { menuCacheInFlight.delete(key); });
  menuCacheInFlight.set(key, promise);
  return promise;
}

const UNIT_TTL_MS = 10 * 60 * 1000;
const MENU_TTL_MS = 5 * 60 * 1000;
const NUTRITION_TTL_MS = 30 * 60 * 1000;

export async function getUnits(): Promise<Unit[]> {
  return cached('units', UNIT_TTL_MS, false, async () => {
    const payload: any = await request('/units', { cache: 'no-store' });
    return asArray(payload).map((unit) => ({ id: unit.id ?? unit.unitId ?? unit.unit_id, name: unit.name ?? unit.unitName ?? String(unit.id) }));
  });
}

const dateKey = (value: unknown) => {
  const raw = String(value ?? '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? raw || 'current' : parsed.toISOString().slice(0, 10);
};

export async function getMenus(unitId: string | number, refresh = false): Promise<MenuDay[]> {
  return cached(`menus:${unitId}`, MENU_TTL_MS, refresh, async () => {
    const payload: any = await requestMenuData(`/units/${encodeURIComponent(unitId)}/menus`, refresh);
    const periods = Array.isArray(payload?.periods) ? payload.periods : [];
    if (periods.length) {
      const grouped = new Map<string, MenuDay>();
      periods.forEach((period: any) => {
        const date = dateKey(period?.date);
        const group = grouped.get(date) ?? { date, label: String(period?.date ?? 'Current menu'), periods: [] };
        group.periods.push({
          ...period,
          menuOid: String(period?.menuOid ?? period?.menu_oid ?? period?.oid ?? period?.id ?? ''),
          name: String(period?.name ?? period?.menuName ?? period?.label ?? 'Meal period'),
          date,
        });
        grouped.set(date, group);
      });
      return [...grouped.values()].sort((a, b) => a.date.localeCompare(b.date));
    }
    if (payload && Object.prototype.hasOwnProperty.call(payload, 'directItems')) {
      return [{ date: 'direct', label: 'Current menu', direct: true, periods: [{ menuOid: `direct-${unitId}`, name: 'Current menu', date: 'direct', direct: true }] }];
    }
    return [];
  });
}

export async function getDirectItems(unitId: string | number, refresh = false): Promise<FoodItem[]> {
  return cached(`direct-items:${unitId}`, MENU_TTL_MS, refresh, async () => {
    const payload: any = await requestMenuData(`/units/${encodeURIComponent(unitId)}/menus`, refresh);
    return flattenItems(payload?.directItems ?? payload, undefined, unitId);
  });
}

function flattenItems(payload: any, menuOid?: string, unitId?: string | number): FoodItem[] {
  const found: any[] = [];
  const walk = (value: any, category?: string) => {
    if (Array.isArray(value)) return value.forEach((entry) => walk(entry, category));
    if (!value || typeof value !== 'object') return;
    if (value.detailOid || value.detail_oid || value.oid || value.itemOid || value.item_oid) {
      found.push(normalizeItem({ ...value, category: value.category ?? category }, menuOid, unitId));
      return;
    }
    const nextCategory = value.name ?? value.sectionName ?? value.categoryName ?? category;
    Object.entries(value).forEach(([key, child]) => {
      if (['metadata', 'nutrition', 'nutrients'].includes(key)) return;
      walk(child, nextCategory);
    });
  };
  walk(payload);
  const unique = new Map(found.map((item) => [item.detailOid, item]));
  return [...unique.values()].filter((item) => item.detailOid);
}

function normalizeDishMenu(payload: any, menuOid?: string, unitId?: string | number): DishMenu {
  const normalizeSection = (section: any): DishSection => ({
    ...section,
    role: String(section?.role ?? section?.name ?? section?.header ?? 'Ingredients'),
    header: String(section?.header ?? section?.name ?? section?.role ?? 'Choose ingredients'),
    selectionHint: section?.selectionHint === 'pick_one' ? 'pick_one' : 'pick_any',
    categoryId: section?.categoryId ?? section?.category_id,
    items: asArray(section?.items ?? section).map((item) => normalizeItem({ ...item, station: item?.station ?? section?.header }, menuOid, unitId)).filter((item) => item.detailOid),
  });
  const dishes: Dish[] = asArray(payload?.dishes).map((dish: any) => ({
    ...dish,
    dishName: String(dish?.dishName ?? dish?.name ?? 'Build your dish'),
    sections: asArray(dish?.sections).map(normalizeSection).filter((section) => section.items.length),
  })).filter((dish) => dish.sections.length);
  const standalone: StandaloneCategory[] = asArray(payload?.standalone).map((category: any) => ({
    header: String(category?.header ?? category?.name ?? 'Menu items'),
    items: asArray(category?.items ?? category).map((item) => normalizeItem({ ...item, station: item?.station ?? category?.header }, menuOid, unitId)).filter((item) => item.detailOid),
  })).filter((category) => category.items.length);
  const foodTypeSections: FoodTypeSection[] = (Array.isArray(payload?.standaloneByFoodType) ? payload.standaloneByFoodType : []).map((section: any) => {
    const sectionItems = asArray(section?.items).map((item) => normalizeItem(item, menuOid, unitId)).filter((item) => item.detailOid);
    return { foodType: String(section?.foodType ?? 'Other'), itemCount: sectionItems.length, items: sectionItems };
  }).filter((section: FoodTypeSection) => section.items.length);
  const allItems = [...dishes.flatMap((dish) => dish.sections.flatMap((section) => section.items)), ...standalone.flatMap((category) => category.items)];
  return { dishes, standalone, allItems: [...new Map(allItems.map((item) => [item.detailOid, item])).values()], foodTypeSections };
}

export async function getMenuItems(menuOid: string, unitId: string | number, refresh = false): Promise<FoodItem[]> {
  return cached(`menu-items:${menuOid}:${unitId}`, MENU_TTL_MS, refresh, async () => {
    const payload: any = await requestMenuData(`/menus/${encodeURIComponent(menuOid)}/items?unitId=${encodeURIComponent(unitId)}`, refresh);
    return flattenItems(payload, menuOid, unitId);
  });
}
export async function getMenuDishes(menuOid: string, unitId: string | number, refresh = false): Promise<DishMenu> {
  return cached(`menu-dishes:${menuOid}:${unitId}`, MENU_TTL_MS, refresh, async () => {
    const payload: any = await requestMenuData(`/menus/${encodeURIComponent(menuOid)}/dishes?unitId=${encodeURIComponent(unitId)}`, refresh);
    return normalizeDishMenu(payload, menuOid, unitId);
  });
}
export async function getUnitDishes(unitId: string | number, refresh = false): Promise<DishMenu> {
  return cached(`unit-dishes:${unitId}`, MENU_TTL_MS, refresh, async () => {
    const payload: any = await requestMenuData(`/units/${encodeURIComponent(unitId)}/dishes`, refresh);
    return normalizeDishMenu(payload, undefined, unitId);
  });
}
export async function getNutrition(detailOid: string): Promise<Nutrition> {
  return cached(`nutrition:${detailOid}`, NUTRITION_TTL_MS, false, async () => {
    const payload: any = await request(`/items/${encodeURIComponent(detailOid)}/nutrition`);
    return normalizeNutrition(payload);
  });
}
export async function scaleItem(detailOid: string, quantity: number, menuOid?: string, unitId?: string | number): Promise<any> {
  return request(`/items/${encodeURIComponent(detailOid)}/scale`, { method: 'POST', body: JSON.stringify({ quantity, menuOid, unitId }) });
}
export async function computeMeal(components: MealComponent[]): Promise<MealComputation> {
  const payload: any = await request('/meals/compute', { method: 'POST', body: JSON.stringify({ components }) });
  const computedComponents = asArray(payload?.components).reduce((result: Record<string, Nutrition>, component: any) => {
    const oid = component?.detailOid ?? component?.detail_oid;
    if (oid) result[String(oid)] = normalizeNutrition(component);
    return result;
  }, {});
  return { totals: normalizeNutrition(payload), components: computedComponents };
}
export async function logMeal(components: MealComponent[], label?: string, timestamp?: string): Promise<any> {
  const persistedComponents = components.map((component) => ({
    ...component,
    manualName: component.manualName ?? component.name,
    servingSizeText: servingText(component.nutrition?.servingSizeText) ?? servingText(component.servingSizeText),
    servingSizeGrams: servingGrams(component.nutrition?.servingSizeGrams) ?? servingGrams(component.servingSizeGrams),
  }));
  return request('/log', { method: 'POST', body: JSON.stringify({ components: persistedComponents, label, timestamp }) });
}
export async function getLog(date: string): Promise<DayLog> {
  const payload: any = await request(`/log?date=${encodeURIComponent(date)}`);
  const entries = asArray(payload?.entries ?? payload);
  const dayTotal = normalizeNutrition(payload?.dayTotal ?? payload?.total ?? {});
  return {
    date: payload?.date ?? date,
    entries: entries.map((entry: any) => ({
      ...entry,
      id: entry.id ?? entry.entryId ?? entry.entry_id ?? entry.logId ?? entry.log_id ?? entry.uuid,
      components: asArray(entry.components ?? entry.items).map((component: any) => {
        const dataWarning = normalizeWarning(component.dataWarning ?? component.nutrition?.dataWarning);
        return {
          ...component,
          name: component.name ?? component.itemName ?? component.manualName ?? component.detailOid ?? 'Unnamed item',
          servingSizeText: servingText(component.servingSizeText),
          servingSizeGrams: servingGrams(component.servingSizeGrams),
          totalGrams: servingGrams(component.totalGrams),
          ...(dataWarning ? { dataWarning } : {}),
          ...(component.nutrition ? { nutrition: normalizeNutrition(component.nutrition) } : {}),
        };
      }),
      total: normalizeNutrition(entry.total ?? entry.totals ?? entry.nutrition ?? entry),
    })),
    dayTotal,
  };
}
export async function deleteLogEntry(entryId: string | number): Promise<void> {
  await request(`/log/${encodeURIComponent(entryId)}`, { method: 'DELETE' });
}
export async function lookupFood(name: string): Promise<any> {
  return request(`/units/lookup?name=${encodeURIComponent(name)}`);
}