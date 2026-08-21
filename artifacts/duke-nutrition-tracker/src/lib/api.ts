const API_BASE = 'https://duke-nutrition-api.fly.dev';

export type Unit = { id: string | number; name: string };
export type Nutrition = { calories: number; proteinG: number; totalFatG: number; totalCarbG: number; serving?: string; [key: string]: unknown };
export type FoodItem = {
  detailOid: string;
  name: string;
  category?: string;
  station?: string;
  menuOid?: string;
  unitId?: string | number;
  nutrition?: Nutrition;
  [key: string]: unknown;
};
export type MealComponent = {
  detailOid?: string;
  name: string;
  quantity: number;
  manualName?: string;
  menuOid?: string;
  unitId?: string | number;
  nutrition?: Nutrition;
  calories?: number;
  proteinG?: number;
  totalFatG?: number;
  totalCarbG?: number;
  [key: string]: unknown;
};
export type MealTotals = { calories: number; proteinG: number; totalFatG: number; totalCarbG: number };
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
const normalizeNutrition = (value: any): Nutrition => {
  const source = value?.nutrition ?? value?.nutrients ?? value?.totalNutrition ?? value?.totals ?? value?.total ?? value?.dayTotal ?? value?.data ?? value ?? {};
  return {
    ...source,
    calories: num(source.calories ?? source.cal ?? source.energy),
    proteinG: num(source.proteinG ?? source.protein ?? source.protein_g),
    totalFatG: num(source.totalFatG ?? source.fatG ?? source.totalFat ?? source.fat),
    totalCarbG: num(source.totalCarbG ?? source.carbsG ?? source.carbohydrates ?? source.carbs),
    serving: source.serving ?? source.servingSize ?? source.portion,
  };
};
const normalizeItem = (item: any, fallbackMenu?: string, fallbackUnit?: string | number): FoodItem => ({
  ...item,
  detailOid: String(item?.detailOid ?? item?.detail_oid ?? item?.oid ?? item?.id ?? ''),
  name: String(item?.name ?? item?.itemName ?? item?.title ?? 'Unnamed item'),
  category: item?.category ?? item?.categoryName,
  station: item?.station ?? item?.stationName,
  menuOid: item?.menuOid ?? item?.menu_oid ?? fallbackMenu,
  unitId: item?.unitId ?? item?.unit_id ?? fallbackUnit,
  nutrition: item?.nutrition ? normalizeNutrition(item.nutrition) : undefined,
});

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...init?.headers },
  });
  if (!response.ok) throw new Error(`The dining service returned ${response.status}.`);
  return response.json() as Promise<T>;
}

export async function getUnits(): Promise<Unit[]> {
  const payload: any = await request('/units');
  return asArray(payload).map((unit) => ({ id: unit.id ?? unit.unitId ?? unit.unit_id, name: unit.name ?? unit.unitName ?? String(unit.id) }));
}

export async function getMenus(unitId: string | number): Promise<any[]> {
  const payload: any = await request(`/units/${encodeURIComponent(unitId)}/menus?refresh=true`);
  const periods = asArray(payload?.periods ?? payload);
  if (periods.length) {
    return periods.map((period: any) => ({ ...period, menuOid: String(period.menuOid ?? period.menu_oid ?? period.oid ?? period.id ?? ''), name: period.name ?? period.menuName ?? period.label ?? 'Today’s menu' }));
  }
  return [{ menuOid: `direct-${unitId}`, name: 'Current menu', direct: true }];
}

export async function getDirectItems(unitId: string | number): Promise<FoodItem[]> {
  const payload: any = await request(`/units/${encodeURIComponent(unitId)}/menus?refresh=true`);
  return flattenItems(payload?.directItems ?? payload, undefined, unitId);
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

export async function getMenuItems(menuOid: string, unitId: string | number): Promise<FoodItem[]> {
  const payload: any = await request(`/menus/${encodeURIComponent(menuOid)}/items?refresh=true`);
  return flattenItems(payload, menuOid, unitId);
}
export async function getMenuDishes(menuOid: string, unitId: string | number): Promise<FoodItem[]> {
  const payload: any = await request(`/menus/${encodeURIComponent(menuOid)}/dishes?refresh=true`);
  return flattenItems(payload, menuOid, unitId);
}
export async function getUnitDishes(unitId: string | number): Promise<FoodItem[]> {
  const payload: any = await request(`/units/${encodeURIComponent(unitId)}/dishes?refresh=true`);
  return flattenItems(payload, undefined, unitId);
}
export async function getNutrition(detailOid: string): Promise<Nutrition> {
  const payload: any = await request(`/items/${encodeURIComponent(detailOid)}/nutrition`);
  return normalizeNutrition(payload);
}
export async function scaleItem(detailOid: string, quantity: number, menuOid?: string, unitId?: string | number): Promise<any> {
  return request(`/items/${encodeURIComponent(detailOid)}/scale`, { method: 'POST', body: JSON.stringify({ quantity, menuOid, unitId }) });
}
export async function computeMeal(components: MealComponent[]): Promise<MealTotals> {
  const payload: any = await request('/meals/compute', { method: 'POST', body: JSON.stringify({ components }) });
  return normalizeNutrition(payload) as MealTotals;
}
export async function logMeal(components: MealComponent[], label?: string, timestamp?: string): Promise<any> {
  const persistedComponents = components.map((component) => ({
    ...component,
    manualName: component.manualName ?? component.name,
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
      id: entry.id ?? entry.entryId ?? entry.entry_id,
      components: asArray(entry.components ?? entry.items).map((component: any) => ({
        ...component,
        name: component.name ?? component.itemName ?? component.manualName ?? component.detailOid ?? 'Unnamed item',
      })),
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