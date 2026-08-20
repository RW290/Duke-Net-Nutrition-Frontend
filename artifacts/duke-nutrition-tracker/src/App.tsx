import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Link, Route, Switch, useLocation } from 'wouter';
import {
  ArrowLeft, ArrowRight, CalendarDays, Check, CircleAlert, Clock3,
  FileUp, Flame, Home as HomeIcon, Minus, Plus, RefreshCw, Search, Trash2,
  Utensils, X, Zap,
} from 'lucide-react';
import {
  computeMeal, deleteLogEntry, getLog, getMenuDishes, getMenuItems, getMenus,
  getNutrition, getUnits, logMeal, lookupFood, parseReceipt, type DayLog,
  type FoodItem, type LogEntry, type MealComponent, type MealTotals, type Unit,
} from '@/lib/api';

const today = () => new Date().toISOString().slice(0, 10);
const prettyDate = (value: string) => new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(`${value}T12:00:00`));
const shortDate = (value: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`));
const blankTotals: MealTotals = { calories: 0, proteinG: 0, totalFatG: 0, totalCarbG: 0 };
const totalNumber = (v: unknown) => Number.isFinite(Number(v)) ? Number(v) : 0;
const displayNum = (v: unknown) => Math.round(totalNumber(v));

function AppShell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const nav = [
    { href: '/', label: 'Today', icon: HomeIcon },
    { href: '/build', label: 'Build', icon: Utensils },
    { href: '/receipt', label: 'Receipt', icon: FileUp },
    { href: '/manual', label: 'Manual', icon: Plus },
  ];
  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-[4.5rem] max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-3" data-testid="link-brand">
            <div className="flex h-10 w-10 items-center justify-center rounded-[13px] bg-primary font-display text-lg font-bold text-primary-foreground shadow-[4px_4px_0_hsl(var(--accent))]">D</div>
            <div>
              <p className="font-display text-[17px] font-bold tracking-[-.03em]">Blue Plate</p>
              <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-muted-foreground">Duke dining journal</p>
            </div>
          </Link>
          <div className="hidden items-center gap-2 sm:flex">
            <span className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Live dining data
            </span>
            <Link href="/manual" className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-bold text-primary transition hover:-translate-y-0.5" data-testid="link-manual-header">Add food</Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-28 pt-7 sm:px-8 sm:pb-12 sm:pt-10">{children}</main>
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 px-3 pt-2 backdrop-blur-md sm:hidden">
        <div className="mx-auto grid max-w-md grid-cols-4">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? location === '/' : location.startsWith(href);
            return <Link key={href} href={href} className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${active ? 'text-primary' : 'text-muted-foreground'}`} data-testid={`link-nav-${label.toLowerCase()}`}>
              <span className={`flex h-8 w-12 items-center justify-center rounded-xl ${active ? 'bg-secondary' : ''}`}><Icon size={19} strokeWidth={active ? 2.5 : 1.8} /></span>{label}
            </Link>;
          })}
        </div>
      </nav>
    </div>
  );
}

function SectionHeading({ eyebrow, title, detail }: { eyebrow: string; title: string; detail?: string }) {
  return <div className="mb-6">
    <p className="mb-2 text-[11px] font-bold uppercase tracking-[.2em] text-primary">{eyebrow}</p>
    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
      <h1 className="font-display text-3xl font-bold tracking-[-.045em] sm:text-4xl">{title}</h1>
      {detail && <p className="max-w-sm text-sm leading-6 text-muted-foreground sm:text-right">{detail}</p>}
    </div>
  </div>;
}

function TotalsStrip({ totals, compact = false }: { totals: MealTotals; compact?: boolean }) {
  const stats = [
    { label: 'Calories', value: displayNum(totals.calories), unit: 'kcal', color: 'text-primary' },
    { label: 'Protein', value: displayNum(totals.proteinG), unit: 'g', color: 'text-emerald-700' },
    { label: 'Carbs', value: displayNum(totals.totalCarbG), unit: 'g', color: 'text-amber-700' },
    { label: 'Fat', value: displayNum(totals.totalFatG), unit: 'g', color: 'text-orange-700' },
  ];
  return <div className={`grid grid-cols-4 divide-x divide-border rounded-2xl border border-border bg-card ${compact ? 'p-3' : 'p-4'}`}>
    {stats.map((stat) => <div key={stat.label} className="px-2 first:pl-0 last:pr-0 sm:px-4">
      <p className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">{stat.label}</p>
      <p className={`mt-1 font-display text-xl font-bold tracking-[-.04em] ${stat.color}`}>{stat.value}<span className="ml-0.5 text-[11px] font-semibold text-muted-foreground">{stat.unit}</span></p>
    </div>)}
  </div>;
}

function LoadingState({ label = 'Checking today’s dining data' }: { label?: string }) {
  return <div className="space-y-3" data-testid="status-loading">
    <div className="h-24 animate-pulse rounded-2xl bg-muted" />
    <div className="h-16 animate-pulse rounded-2xl bg-muted" />
    <p className="pt-2 text-center text-xs font-semibold text-muted-foreground">{label}…</p>
  </div>;
}
function ErrorState({ onRetry, message = 'We could not reach the dining service.' }: { onRetry: () => void; message?: string }) {
  return <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-6 text-center" data-testid="status-error">
    <CircleAlert className="mx-auto mb-3 text-destructive" size={24} />
    <p className="font-bold">A quick detour</p><p className="mt-1 text-sm text-muted-foreground">{message}</p>
    <button onClick={onRetry} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground" data-testid="button-retry"><RefreshCw size={15} /> Try again</button>
  </div>;
}

function Home() {
  const [date, setDate] = useState(today());
  const [log, setLog] = useState<DayLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const load = () => { setLoading(true); setError(false); getLog(date).then(setLog).catch(() => setError(true)).finally(() => setLoading(false)); };
  useEffect(load, [date]);
  const changeDate = (days: number) => {
    const next = new Date(`${date}T12:00:00`); next.setDate(next.getDate() + days); setDate(next.toISOString().slice(0, 10));
  };
  const remove = async (entry: LogEntry) => {
    const id = entry.id ?? entry.entryId;
    if (id == null) return;
    if (!window.confirm('Remove this meal from your daily log?')) return;
    await deleteLogEntry(id); load();
  };
  return <div className="page-in">
    <div className="mb-9 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
      <SectionHeading eyebrow="Your food, in focus" title={date === today() ? 'Today at a glance' : prettyDate(date)} detail="A quiet place to keep track of what fuels your day." />
      <div className="flex items-center gap-1 rounded-2xl border border-border bg-card p-1.5 shadow-sm">
        <button onClick={() => changeDate(-1)} className="rounded-xl p-2 text-muted-foreground hover:bg-muted hover:text-foreground" data-testid="button-previous-day"><ArrowLeft size={16} /></button>
        <label className="relative flex items-center gap-2 px-2 text-sm font-bold"><CalendarDays size={16} className="text-primary" /><input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="absolute inset-0 cursor-pointer opacity-0" data-testid="input-log-date" /><span>{shortDate(date)}</span></label>
        <button onClick={() => changeDate(1)} className="rounded-xl p-2 text-muted-foreground hover:bg-muted hover:text-foreground" data-testid="button-next-day"><ArrowRight size={16} /></button>
      </div>
    </div>
    {loading ? <LoadingState /> : error ? <ErrorState onRetry={load} /> : <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
        <div className="rounded-[24px] bg-primary p-6 text-primary-foreground shadow-[8px_8px_0_hsl(var(--accent))] sm:p-8">
          <div className="flex items-start justify-between">
            <div><p className="text-xs font-bold uppercase tracking-[.16em] text-primary-foreground/65">Day total</p><p className="mt-3 font-display text-5xl font-bold tracking-[-.06em]" data-testid="text-day-calories">{displayNum(log?.dayTotal.calories)}<span className="ml-2 text-lg font-medium tracking-normal text-primary-foreground/65">kcal</span></p></div>
            <div className="rounded-2xl bg-primary-foreground/10 p-3"><Flame size={24} /></div>
          </div>
          <div className="mt-8 grid grid-cols-3 gap-3 border-t border-primary-foreground/15 pt-5">
            <div><p className="text-xs text-primary-foreground/65">Protein</p><p className="mt-1 text-lg font-bold">{displayNum(log?.dayTotal.proteinG)}g</p></div>
            <div><p className="text-xs text-primary-foreground/65">Carbs</p><p className="mt-1 text-lg font-bold">{displayNum(log?.dayTotal.totalCarbG)}g</p></div>
            <div><p className="text-xs text-primary-foreground/65">Fat</p><p className="mt-1 text-lg font-bold">{displayNum(log?.dayTotal.totalFatG)}g</p></div>
          </div>
        </div>
        <div className="flex flex-col justify-between rounded-[24px] border border-border bg-card p-6">
          <div><p className="text-xs font-bold uppercase tracking-[.16em] text-muted-foreground">Keep going</p><h2 className="mt-3 font-display text-2xl font-bold tracking-[-.04em]">What did you eat?</h2><p className="mt-2 max-w-xs text-sm leading-6 text-muted-foreground">Build from a Duke dining hall, scan a receipt, or add something from off campus.</p></div>
          <div className="mt-6 flex flex-wrap gap-2"><Link href="/build" className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition hover:-translate-y-0.5" data-testid="link-build-meal">Build a meal <ArrowRight size={15} /></Link><Link href="/receipt" className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-foreground hover:bg-muted" data-testid="link-upload-receipt"><FileUp size={15} /> Receipt</Link></div>
        </div>
      </div>
      <section className="pt-4">
        <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-xl font-bold tracking-[-.03em]">Logged meals</h2><span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold text-primary">{log?.entries.length ?? 0} {log?.entries.length === 1 ? 'entry' : 'entries'}</span></div>
        {log?.entries.length ? <div className="space-y-3">{log.entries.map((entry, index) => {
          const total = entry.total ?? (entry as any).dayTotal ?? blankTotals;
          return <div key={String(entry.id ?? entry.entryId ?? index)} className="group flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 transition hover:border-primary/30" data-testid={`row-log-entry-${entry.id ?? index}`}>
            <div className="flex min-w-0 items-center gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary"><Utensils size={18} /></div><div className="min-w-0"><p className="truncate font-bold">{entry.label || (entry.components?.[0]?.name ?? 'Duke dining meal')}</p><p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Clock3 size={12} />{entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Logged meal'} · {entry.components?.length ?? 0} items</p></div></div>
            <div className="flex shrink-0 items-center gap-3"><p className="font-display text-lg font-bold">{displayNum(total.calories)}<span className="ml-1 text-xs font-medium text-muted-foreground">kcal</span></p><button onClick={() => remove(entry)} className="rounded-lg p-2 text-muted-foreground opacity-0 transition hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100" data-testid={`button-delete-log-${entry.id ?? index}`} aria-label="Delete meal"><Trash2 size={15} /></button></div>
          </div>;
        })}</div> : <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center" data-testid="empty-log"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-primary"><Utensils size={21} /></div><p className="mt-4 font-bold">Your day starts here</p><p className="mt-1 text-sm text-muted-foreground">Nothing logged for {date === today() ? 'today' : shortDate(date)} yet.</p></div>}
      </section>
    </div>}
  </div>;
}

function ItemRow({ item, onAdd, selected }: { item: FoodItem; onAdd: (item: FoodItem) => void; selected?: boolean }) {
  return <button onClick={() => onAdd(item)} className={`flex w-full items-center justify-between gap-3 rounded-2xl border bg-card p-4 text-left transition hover:-translate-y-0.5 hover:border-primary/40 ${selected ? 'border-primary bg-secondary/40' : 'border-border'}`} data-testid={`button-add-item-${item.detailOid}`}>
    <div className="min-w-0"><p className="truncate font-bold">{item.name}</p><p className="mt-1 text-xs text-muted-foreground">{item.station || item.category || 'Dining selection'}{item.nutrition?.calories ? ` · ${displayNum(item.nutrition.calories)} kcal` : ''}</p></div><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${selected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-primary'}`}>{selected ? <Check size={16} /> : <Plus size={17} />}</span>
  </button>;
}

function Build() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [unitId, setUnitId] = useState('');
  const [menus, setMenus] = useState<any[]>([]);
  const [menuOid, setMenuOid] = useState('');
  const [items, setItems] = useState<FoodItem[]>([]);
  const [components, setComponents] = useState<MealComponent[]>([]);
  const [totals, setTotals] = useState<MealTotals>(blankTotals);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => { getUnits().then((list) => { setUnits(list); if (list[0]) setUnitId(String(list[0].id)); }).catch(() => setError('Dining halls are taking a moment to answer.')).finally(() => setLoading(false)); }, []);
  useEffect(() => { if (!unitId) return; setItems([]); setMenus([]); getMenus(unitId).then((list) => { setMenus(list); if (list[0]) setMenuOid(list[0].menuOid); }).catch(() => setError('Menus are not available right now.')); }, [unitId]);
  useEffect(() => { if (!menuOid || !unitId) return; setItemsLoading(true); Promise.all([getMenuItems(menuOid, unitId), getMenuDishes(menuOid, unitId)]).then(([menuItems, dishes]) => { const map = new Map([...menuItems, ...dishes].map((item) => [item.detailOid, item])); setItems([...map.values()]); }).catch(() => setError('We could not load this menu.')).finally(() => setItemsLoading(false)); }, [menuOid, unitId]);
  useEffect(() => { if (!components.length) { setTotals(blankTotals); return; } computeMeal(components).then(setTotals).catch(() => setTotals(components.reduce((sum, item) => { const n = item.nutrition ?? blankTotals; return { calories: sum.calories + totalNumber(n.calories) * item.quantity, proteinG: sum.proteinG + totalNumber(n.proteinG) * item.quantity, totalFatG: sum.totalFatG + totalNumber(n.totalFatG) * item.quantity, totalCarbG: sum.totalCarbG + totalNumber(n.totalCarbG) * item.quantity }; }, blankTotals))); }, [components]);
  const visibleItems = useMemo(() => items.filter((item) => item.name.toLowerCase().includes(query.toLowerCase())), [items, query]);
  const add = async (item: FoodItem) => {
    const existing = components.find((component) => component.detailOid === item.detailOid);
    if (existing) { setComponents(components.map((component) => component.detailOid === item.detailOid ? { ...component, quantity: component.quantity + 1 } : component)); return; }
    let enriched = item;
    if (!item.nutrition) { try { enriched = { ...item, nutrition: await getNutrition(item.detailOid) }; } catch { /* compute can still resolve the item */ } }
    setComponents([...components, { ...enriched, quantity: 1 }]);
  };
  const adjust = (detailOid: string, amount: number) => setComponents(components.flatMap((item) => item.detailOid === detailOid ? (item.quantity + amount > 0 ? [{ ...item, quantity: Number((item.quantity + amount).toFixed(2)) }] : []) : [item]));
  const setQuantity = (detailOid: string, value: string) => {
    const quantity = Number(value);
    if (!Number.isFinite(quantity)) return;
    setComponents(components.flatMap((item) => item.detailOid === detailOid ? (quantity > 0 ? [{ ...item, quantity }] : []) : [item]));
  };
  const save = async () => { if (!components.length) return; await logMeal(components, 'Duke dining meal', new Date().toISOString()); setSaved(true); setComponents([]); setTotals(blankTotals); };
  if (loading) return <LoadingState label="Finding your dining halls" />;
  if (error && !units.length) return <ErrorState message={error} onRetry={() => location.reload()} />;
  return <div className="page-in">
    <SectionHeading eyebrow="Build your plate" title="Make a meal" detail="Choose from today’s dining data. Add servings, review the numbers, then log it in one tap." />
    {saved && <div className="mb-5 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800" data-testid="status-meal-saved"><span className="flex items-center gap-2"><Check size={17} /> Meal added to your day.</span><Link href="/" className="underline">View log</Link></div>}
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="min-w-0">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row"><select value={unitId} onChange={(event) => setUnitId(event.target.value)} className="h-12 flex-1 rounded-xl border border-border bg-card px-4 text-sm font-bold" data-testid="select-dining-hall">{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select><select value={menuOid} onChange={(event) => setMenuOid(event.target.value)} className="h-12 flex-1 rounded-xl border border-border bg-card px-4 text-sm font-bold" data-testid="select-menu">{menus.map((menu) => <option key={menu.menuOid} value={menu.menuOid}>{menu.name}</option>)}</select></div>
        <div className="relative mb-5"><Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search today’s menu" className="h-12 w-full rounded-xl border border-border bg-card pl-11 pr-4 text-sm outline-none focus:border-primary" data-testid="input-search-menu" /></div>
        {error && <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-destructive"><CircleAlert size={15} />{error}</p>}
        {itemsLoading ? <LoadingState label="Loading menu" /> : visibleItems.length ? <div className="space-y-2">{visibleItems.map((item) => <ItemRow key={item.detailOid} item={item} selected={components.some((component) => component.detailOid === item.detailOid)} onAdd={add} />)}</div> : <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center"><Search className="mx-auto text-muted-foreground" size={24} /><p className="mt-3 font-bold">No menu items found</p><p className="mt-1 text-sm text-muted-foreground">Try another search or choose a different menu.</p></div>}
      </div>
      <aside className="h-fit rounded-[24px] border border-border bg-card p-5 lg:sticky lg:top-24">
        <div className="mb-5 flex items-center justify-between"><div><p className="text-[11px] font-bold uppercase tracking-[.16em] text-primary">Your plate</p><h2 className="mt-1 font-display text-2xl font-bold tracking-[-.04em]">Review meal</h2></div><span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-primary">{components.length} items</span></div>
         {components.length ? <div className="mb-5 space-y-3">{components.map((item) => <div key={item.detailOid} className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-bold">{item.name}</p><p className="text-xs text-muted-foreground">{displayNum(item.nutrition?.calories)} kcal each</p></div><div className="flex items-center gap-1 rounded-lg bg-muted p-1"><button onClick={() => adjust(item.detailOid!, -0.25)} className="rounded-md p-1.5 hover:bg-card" data-testid={`button-decrease-${item.detailOid}`} aria-label="Decrease serving"><Minus size={13} /></button><input type="number" min="0.01" step="0.01" value={item.quantity} onChange={(event) => setQuantity(item.detailOid!, event.target.value)} className="w-14 bg-transparent text-center text-xs font-bold outline-none" aria-label={`Serving quantity for ${item.name}`} data-testid={`input-quantity-${item.detailOid}`} /><button onClick={() => adjust(item.detailOid!, 0.25)} className="rounded-md p-1.5 hover:bg-card" data-testid={`button-increase-${item.detailOid}`} aria-label="Increase serving"><Plus size={13} /></button></div></div>)}</div> : <div className="mb-5 rounded-xl bg-muted/70 p-5 text-center text-sm text-muted-foreground">Tap an item to start your plate.</div>}
        <TotalsStrip totals={totals} compact /><button disabled={!components.length} onClick={save} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40" data-testid="button-log-meal"><Check size={17} /> Log this meal</button>
      </aside>
    </div>
  </div>;
}

function Receipt() {
  const [file, setFile] = useState<File | null>(null);
  const [matches, setMatches] = useState<any[]>([]);
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [logged, setLogged] = useState(false);
  const [error, setError] = useState('');
  const onFile = async (event: ChangeEvent<HTMLInputElement>) => { const next = event.target.files?.[0]; if (!next) return; setFile(next); setLoading(true); setError(''); setLogged(false); try { const payload: any = await parseReceipt(next); const list = Array.isArray(payload) ? payload : payload?.matches ?? payload?.items ?? payload?.candidates ?? []; setMatches(list.map((item: any) => ({ ...item, name: item.name ?? item.itemName ?? item.matchedName ?? 'Unrecognized item', confidence: totalNumber(item.confidence ?? item.score), detailOid: item.detailOid ?? item.detail_oid ?? item.oid, nutrition: item.nutrition }))); setSelected(Object.fromEntries(list.map((_: any, index: number) => [index, true]))); } catch { setError('We could not read that receipt. Try a clearer photo or add items manually.'); } finally { setLoading(false); } };
  const selectedItems: MealComponent[] = matches.filter((_, index) => selected[index]).map((item) => ({ ...item, quantity: 1, ...(item.detailOid ? { detailOid: String(item.detailOid) } : {}) }));
  const confirm = async () => { if (!selectedItems.length) return; await logMeal(selectedItems, 'Receipt meal', new Date().toISOString()); setLogged(true); };
  return <div className="page-in">
    <SectionHeading eyebrow="Receipt check" title="Bring in a receipt" detail="We’ll suggest matches from Duke dining, then you stay in control before anything reaches your log." />
    {!matches.length && !loading && <label className="group flex cursor-pointer flex-col items-center rounded-[28px] border-2 border-dashed border-primary/25 bg-secondary/30 px-6 py-14 text-center transition hover:border-primary/60" data-testid="label-upload-receipt"><input type="file" accept="image/*" onChange={onFile} className="sr-only" data-testid="input-receipt-file" /><span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-[5px_5px_0_hsl(var(--accent))] transition group-hover:-translate-y-1"><FileUp size={28} /></span><p className="mt-6 font-display text-xl font-bold">Drop a receipt here</p><p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">A clear photo works best. JPG, PNG, or HEIC up to 10 MB.</p><span className="mt-6 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground">Choose photo</span></label>}
    {loading && <LoadingState label="Reading your receipt" />}
    {error && <div className="mt-4"><ErrorState message={error} onRetry={() => setFile(null)} /></div>}
    {matches.length > 0 && <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div><div className="mb-4 flex items-center justify-between"><div><p className="font-display text-xl font-bold">Check the matches</p><p className="text-sm text-muted-foreground">{file?.name} · {matches.length} suggestions</p></div><button onClick={() => { setMatches([]); setFile(null); }} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-bold text-muted-foreground hover:bg-muted" data-testid="button-replace-receipt"><X size={15} /> Replace</button></div>
        <div className="space-y-2">{matches.map((item, index) => <button key={`${item.name}-${index}`} onClick={() => setSelected({ ...selected, [index]: !selected[index] })} className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition ${selected[index] ? 'border-primary bg-secondary/35' : 'border-border bg-card opacity-60'}`} data-testid={`button-receipt-match-${index}`}><div className="flex min-w-0 items-center gap-3"><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${selected[index] ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{selected[index] ? <Check size={15} /> : <X size={15} />}</span><div className="min-w-0"><p className="truncate font-bold">{item.name}</p><p className="mt-1 text-xs text-muted-foreground">{item.confidence ? `${Math.round(item.confidence * (item.confidence <= 1 ? 100 : 1))}% match` : 'Needs your review'}</p></div></div><span className="text-xs font-bold text-muted-foreground">{displayNum(item.nutrition?.calories)} kcal</span></button>)}</div>
      </div>
      <aside className="h-fit rounded-[24px] border border-border bg-card p-5 lg:sticky lg:top-24"><p className="text-[11px] font-bold uppercase tracking-[.16em] text-primary">Before you log</p><h2 className="mt-2 font-display text-2xl font-bold tracking-[-.04em]">Looks right?</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Only selected matches will be added. Uncertain items are left out until you approve them.</p><div className="my-5 rounded-xl bg-muted p-4"><p className="text-xs font-bold uppercase tracking-[.1em] text-muted-foreground">Selected</p><p className="mt-1 font-display text-2xl font-bold">{selectedItems.length}<span className="ml-1 text-sm font-medium text-muted-foreground">items</span></p></div><button onClick={confirm} disabled={!selectedItems.length || logged} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50" data-testid="button-confirm-receipt">{logged ? <><Check size={17} /> Added to your log</> : <><Zap size={16} /> Confirm and log</>}</button>{logged && <Link href="/" className="mt-3 block text-center text-sm font-bold text-primary underline" data-testid="link-view-receipt-log">View today’s log</Link>}</aside>
    </div>}
  </div>;
}

function Manual() {
  const [name, setName] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [checking, setChecking] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [message, setMessage] = useState('');
  const manualFields: { label: string; unit: string; value: string; setter: (value: string) => void; testId: string }[] = [
    { label: 'Calories', unit: 'kcal', value: calories, setter: setCalories, testId: 'input-manual-calories' },
    { label: 'Protein', unit: 'g', value: protein, setter: setProtein, testId: 'input-manual-protein' },
    { label: 'Carbs', unit: 'g', value: carbs, setter: setCarbs, testId: 'input-manual-carbs' },
    { label: 'Fat', unit: 'g', value: fat, setter: setFat, testId: 'input-manual-fat' },
  ];
  const submit = async (event: FormEvent) => { event.preventDefault(); if (!name.trim()) return; setChecking(true); setMessage(''); try { const result = await lookupFood(name); if (result?.found && result?.item) { setMessage('We found a covered item. You can still use your manual numbers below, or build it from the menu.'); } else setFallback(true); } catch { setFallback(true); } finally { setChecking(false); } };
  const save = async (event: FormEvent) => { event.preventDefault(); if (!name.trim()) return; await logMeal([{ manualName: name.trim(), name: name.trim(), quantity: 1, calories: totalNumber(calories), proteinG: totalNumber(protein), totalCarbG: totalNumber(carbs), totalFatG: totalNumber(fat), nutrition: { calories: totalNumber(calories), proteinG: totalNumber(protein), totalCarbG: totalNumber(carbs), totalFatG: totalNumber(fat) } } as MealComponent], 'Manual entry', new Date().toISOString()); setMessage('Added to your food journal.'); setFallback(false); };
  return <div className="page-in max-w-3xl">
    <SectionHeading eyebrow="Off the menu" title="Add food manually" detail="For groceries, restaurants, and everything else that doesn’t have a Duke dining match." />
    <div className="rounded-[26px] border border-border bg-card p-5 sm:p-8">
      <form onSubmit={submit} className="space-y-5">
        <div><label className="mb-2 block text-sm font-bold" htmlFor="food-name">What did you eat?</label><div className="relative"><Utensils className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={17} /><input id="food-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Turkey sandwich" className="h-13 w-full rounded-xl border border-border bg-background pl-11 pr-4 text-sm font-semibold outline-none focus:border-primary" data-testid="input-manual-name" /></div></div>
        <button type="submit" disabled={!name.trim() || checking} className="flex h-11 items-center justify-center gap-2 rounded-xl border border-primary px-5 text-sm font-bold text-primary disabled:opacity-45" data-testid="button-check-covered">{checking ? 'Checking Duke dining…' : 'Check Duke dining first'} <ArrowRight size={15} /></button>
        {(fallback || message) && <div className={`rounded-xl p-4 text-sm ${fallback ? 'bg-amber-50 text-amber-900' : 'bg-secondary text-primary'}`} data-testid="status-manual-lookup"><p className="font-bold">{fallback ? 'Not covered by dining data' : 'One more thought'}</p><p className="mt-1 leading-6">{fallback ? 'No problem. Add the nutrition from the label or your best estimate below.' : message}</p></div>}
        <div className="border-t border-border pt-5"><p className="mb-4 text-sm font-bold">Nutrition per serving <span className="font-normal text-muted-foreground">(optional but helpful)</span></p><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{manualFields.map((field) => <label key={field.label} className="relative"><span className="mb-2 block text-xs font-bold text-muted-foreground">{field.label}</span><input type="number" min="0" value={field.value} onChange={(event) => field.setter(event.target.value)} placeholder="0" className="h-12 w-full rounded-xl border border-border bg-background px-3 pr-8 text-sm font-bold outline-none focus:border-primary" data-testid={field.testId} /><span className="absolute bottom-3 right-3 text-xs font-semibold text-muted-foreground">{field.unit}</span></label>)}</div></div>
        <button onClick={save} type="button" disabled={!name.trim()} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-40" data-testid="button-log-manual"><Check size={17} /> Add to today’s log</button>
      </form>
    </div>
    <div className="mt-5 flex items-start gap-3 rounded-2xl bg-secondary/60 p-4 text-sm text-primary"><CircleAlert className="mt-0.5 shrink-0" size={17} /><p className="leading-6">Manual entries stay clearly labeled in your journal, so you always know which numbers came from a package or your own estimate.</p></div>
  </div>;
}

function NotFound() {
  return <div className="flex min-h-[60vh] flex-col items-center justify-center text-center"><p className="font-display text-6xl font-bold text-primary">404</p><h1 className="mt-3 font-display text-2xl font-bold">This page took a wrong turn.</h1><Link href="/" className="mt-5 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">Back to today</Link></div>;
}

function Router() {
  return <Switch><Route path="/" component={Home} /><Route path="/build" component={Build} /><Route path="/receipt" component={Receipt} /><Route path="/manual" component={Manual} /><Route component={NotFound} /></Switch>;
}

export default function App() {
  return <AppShell><Router /></AppShell>;
}