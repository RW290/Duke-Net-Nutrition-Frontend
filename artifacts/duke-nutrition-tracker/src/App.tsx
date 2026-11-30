import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Route, Switch, useLocation } from 'wouter';
import {
  ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown, CircleAlert, Clock3,
  Flame, Home as HomeIcon, Pencil, Plus, RefreshCw, Search, Settings2, Trash2, UserRound, Utensils,
} from 'lucide-react';
import {
  computeMeal, deleteLogEntry, getDirectItems, getLog, getMenuDishes,
  getMenuItems, getMenus, getNutrition, getUnitDishes, getUnits, logMeal,
  lookupFood, getApiErrorMessage, type DayLog,
  type DataWarning, type Dish, type DishMenu, type FoodItem, type FoodTypeSection, type LogEntry, type MealComponent, type MealTotals, type MenuDay, type Unit,
} from '@/lib/api';
import { getStoredNetId, normalizeNetId, saveNetId, validateNetId } from '@/lib/netid';

const today = () => new Date().toISOString().slice(0, 10);
const calendarDate = (value: string) => {
  const parsed = new Date(`${value}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
const prettyDate = (value: string) => {
  const parsed = calendarDate(value);
  return parsed ? new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(parsed) : 'Selected day';
};
const shortDate = (value: string) => {
  const parsed = calendarDate(value);
  return parsed ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(parsed) : 'Choose date';
};
const blankTotals: MealTotals = { calories: 0, proteinG: 0, totalFatG: 0, totalCarbG: 0 };
const totalNumber = (v: unknown) => Number.isFinite(Number(v)) ? Number(v) : 0;
const displayNum = (v: unknown) => v == null ? '—' : Math.round(totalNumber(v));
const componentKey = (item: MealComponent) => item.detailOid ?? `manual:${item.name}`;
const warningSuggestedQuantity = (warning?: DataWarning) => {
  const quantity = Number(warning?.suggestedQuantity);
  return Number.isFinite(quantity) && quantity > 0 ? quantity : undefined;
};
const formatQuantity = (quantity: number) => quantity < 0.01 ? quantity.toPrecision(4).replace(/0+$/, '').replace(/\.$/, '') : String(quantity);
const positiveNumber = (value: unknown) => {
  const result = value == null || value === '' ? NaN : Number(value);
  return Number.isFinite(result) && result > 0 ? result : null;
};
const formatGrams = (grams: number) => `${grams >= 10 ? Math.round(grams) : Number(grams.toFixed(1))} g`;
const cleanServingText = (value: unknown) => {
  const text = typeof value === 'string' ? value.replace(/\s*\(\s*[\d.]+\s*g\s*\)/i, '').trim() : '';
  return text.replace(/^([\d./]+\s*(?:oz|lb|g))\s+(?:portions?|servings?)$/i, '$1');
};
type ServingSource = { servingSizeText?: unknown; servingSizeGrams?: unknown } | null | undefined;
type Serving = { text: string; grams: number | null };
const servingOf = (...sources: ServingSource[]): Serving => {
  let text = '';
  let grams: number | null = null;
  sources.forEach((source) => {
    if (!source) return;
    if (!text) text = cleanServingText(source.servingSizeText);
    if (grams == null) grams = positiveNumber(source.servingSizeGrams);
  });
  return { text, grams };
};
const servingLabel = ({ text, grams }: Serving) => {
  if (grams == null) return text || '—';
  if (!text || /^[\d.]+\s*g$/i.test(text)) return formatGrams(grams);
  return `${text} · ${formatGrams(grams)}`;
};
const warningComponentMatch = (warning: DataWarning, item: MealComponent) => {
  const warningDetailOid = warning.detailOid ?? warning.detail_oid;
  const warningName = String(warning.itemName ?? warning.item_name ?? warning.name ?? '').trim().toLowerCase();
  return (warningDetailOid != null && String(warningDetailOid) === String(item.detailOid))
    || Boolean(warningName && warningName === item.name.trim().toLowerCase());
};
const componentDataWarning = (item: MealComponent, computed?: DataWarning) => computed ?? item.dataWarning ?? item.nutrition?.dataWarning;

type WarningTarget = { key: string; warning: DataWarning; component?: MealComponent };

function AppShell({ children, netId }: { children: ReactNode; netId: string }) {
  const [location] = useLocation();
  const nav = [
    { href: '/', label: 'Today', icon: HomeIcon },
    { href: '/build', label: 'Build', icon: Utensils },
    { href: '/manual', label: 'Manual', icon: Plus },
    { href: '/settings', label: 'Settings', icon: Settings2 },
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
            <Link href="/settings" className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-bold text-primary" data-testid="link-settings-header">@{netId}</Link>
            <Link href="/manual" className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-bold text-primary transition hover:-translate-y-0.5" data-testid="link-manual-header">Add food</Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-28 pt-7 sm:px-8 sm:pb-12 sm:pt-10">{children}</main>
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 px-3 pt-2 backdrop-blur-md sm:hidden">
        <div className="mx-auto grid max-w-md grid-cols-4 place-items-center">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? location === '/' : location.startsWith(href);
            return <Link key={href} href={href} className={`flex w-full flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-center text-[11px] font-bold transition ${active ? 'text-primary' : 'text-muted-foreground'}`} data-testid={`link-nav-${label.toLowerCase()}`}>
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

function NutritionWarningNotice({ target, confirmed = false, onApply, quantity, onQuantityChange, onAcknowledge }: {
  target: WarningTarget;
  confirmed?: boolean;
  onApply?: (quantity: number) => void;
  quantity?: number;
  onQuantityChange?: (quantity: number) => void;
  onAcknowledge?: () => void;
}) {
  const suggestedQuantity = warningSuggestedQuantity(target.warning);
  const [manualQuantity, setManualQuantity] = useState(quantity == null ? '' : String(quantity));
  useEffect(() => {
    setManualQuantity(quantity == null ? '' : String(quantity));
  }, [quantity]);
  return <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" data-testid={`nutrition-warning-${target.key}`}>
    <div className="flex items-start gap-2"><CircleAlert className="mt-0.5 shrink-0 text-amber-700" size={16} /><div className="min-w-0">
      <p className="font-bold">Nutrition data needs a quantity check</p>
      <p className="mt-1 leading-5">{target.warning.message}</p>
      {suggestedQuantity && target.component && onApply ? <button type="button" onClick={() => onApply(suggestedQuantity)} className="mt-3 rounded-lg bg-amber-800 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-amber-900" data-testid={`button-apply-suggested-quantity-${target.key}`}>
        Use suggested quantity ×{formatQuantity(suggestedQuantity)}
      </button> : null}
      {target.component && onQuantityChange && typeof quantity === 'number' ? <label className="mt-3 block text-xs font-bold text-amber-950">
        Or enter a quantity by hand
        <input type="number" min="0.000001" step="0.000001" value={manualQuantity} onChange={(event) => {
          const nextValue = event.target.value;
          setManualQuantity(nextValue);
          const nextQuantity = Number(nextValue);
          if (nextValue.trim() && Number.isFinite(nextQuantity) && nextQuantity > 0) onQuantityChange(nextQuantity);
        }} className="mt-1 block h-9 w-full rounded-lg border border-amber-300 bg-white px-2 text-sm font-bold text-amber-950 outline-none focus:border-amber-700" aria-label={`Warning quantity for ${target.component.name}`} data-testid={`input-warning-quantity-${target.key}`} />
      </label> : null}
      {!target.component && onAcknowledge ? <button type="button" onClick={onAcknowledge} className="mt-3 rounded-lg border border-amber-400 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-950 transition hover:bg-amber-100" data-testid={`button-acknowledge-warning-${target.key}`}>I understand — log the total as shown</button> : null}
      <p className="mt-2 text-xs leading-4 text-amber-900">{confirmed ? target.component ? 'Quantity confirmed. The warning remains visible so you can review it.' : 'Warning acknowledged. The warning remains visible so you can review it.' : target.component ? 'Choose the suggested quantity or adjust the serving quantity by hand before logging.' : 'This warning could not be tied to one ingredient. Acknowledge it to explicitly log the server total as shown.'}</p>
    </div></div>
  </div>;
}

function TotalsStrip({ totals, compact = false }: { totals: MealTotals; compact?: boolean }) {
  const stats = [
    { label: 'Calories', value: displayNum(totals.calories), unit: 'kcal', color: 'text-primary' },
    { label: 'Protein', value: displayNum(totals.proteinG), unit: 'g', color: 'text-emerald-700' },
    { label: 'Carbs', value: displayNum(totals.totalCarbG), unit: 'g', color: 'text-amber-700' },
    { label: 'Fat', value: displayNum(totals.totalFatG), unit: 'g', color: 'text-orange-700' },
  ];
  return <div className={`rounded-2xl border border-border bg-card ${compact ? 'p-3' : 'p-4'}`}>
    <div className="grid grid-cols-4 divide-x divide-border">{stats.map((stat) => <div key={stat.label} className="px-2 first:pl-0 last:pr-0 sm:px-4">
      <p className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">{stat.label}</p>
      <p className={`mt-1 font-display text-xl font-bold tracking-[-.04em] ${stat.color}`}>{stat.value}<span className="ml-0.5 text-[11px] font-semibold text-muted-foreground">{stat.unit}</span></p>
    </div>)}</div>
    {totals.incomplete?.length ? <p className="mt-3 border-t border-border pt-3 text-[11px] leading-4 text-muted-foreground">Some nutrition data is unavailable: {totals.incomplete.join(', ')}.</p> : null}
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

function Home({ netId }: { netId: string }) {
  const [date, setDate] = useState(today());
  const [log, setLog] = useState<DayLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = () => { setLoading(true); setError(''); getLog(date).then(setLog).catch((cause) => setError(getApiErrorMessage(cause, 'We could not load this food log.'))).finally(() => setLoading(false)); };
  useEffect(load, [date, netId]);
  const changeDate = (days: number) => {
    const next = new Date(`${date}T12:00:00`); next.setDate(next.getDate() + days); setDate(next.toISOString().slice(0, 10));
  };
  const remove = async (entry: LogEntry) => {
    const id = entry.id ?? entry.entryId;
    if (id == null) return;
    if (!window.confirm('Remove this meal from your daily log?')) return;
    try {
      await deleteLogEntry(id);
      load();
    } catch (cause) {
      setError(getApiErrorMessage(cause, 'We could not remove that meal.'));
    }
  };
  return <div className="page-in">
    <div className="mb-9 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
      <div>
        <SectionHeading eyebrow="Your food, in focus" title={date === today() ? 'Today at a glance' : prettyDate(date)} detail="A quiet place to keep track of what fuels your day." />
        <Link href="/settings" className="-mt-3 inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-bold text-primary" data-testid="link-active-netid"><UserRound size={13} /> Log for @{netId}</Link>
      </div>
      <div className="flex items-center gap-1 rounded-2xl border border-border bg-card p-1.5 shadow-sm">
        <button onClick={() => changeDate(-1)} className="rounded-xl p-2 text-muted-foreground hover:bg-muted hover:text-foreground" data-testid="button-previous-day"><ArrowLeft size={16} /></button>
        <label className="relative flex items-center gap-2 px-2 text-sm font-bold"><CalendarDays size={16} className="text-primary" /><input type="date" value={date} onChange={(event) => { const nextDate = event.target.value; if (calendarDate(nextDate)) setDate(nextDate); }} className="absolute inset-0 cursor-pointer opacity-0" data-testid="input-log-date" /><span>{shortDate(date)}</span></label>
        <button onClick={() => changeDate(1)} className="rounded-xl p-2 text-muted-foreground hover:bg-muted hover:text-foreground" data-testid="button-next-day"><ArrowRight size={16} /></button>
      </div>
    </div>
    {loading ? <LoadingState /> : error ? <ErrorState onRetry={load} message={error} /> : <div className="space-y-5">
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
          <div><p className="text-xs font-bold uppercase tracking-[.16em] text-muted-foreground">Keep going</p><h2 className="mt-3 font-display text-2xl font-bold tracking-[-.04em]">What did you eat?</h2><p className="mt-2 max-w-xs text-sm leading-6 text-muted-foreground">Build from a Duke dining hall or add something from off campus.</p></div>
          <div className="mt-6 flex flex-wrap gap-2"><Link href="/build" className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition hover:-translate-y-0.5" data-testid="link-build-meal">Build a meal <ArrowRight size={15} /></Link><Link href="/manual" className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-foreground hover:bg-muted" data-testid="link-manual-food">Add manually</Link></div>
        </div>
      </div>
      <section className="pt-4">
        <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-xl font-bold tracking-[-.03em]">Logged meals</h2><span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold text-primary">{log?.entries.length ?? 0} {log?.entries.length === 1 ? 'entry' : 'entries'}</span></div>
        {log?.entries.length ? <div className="space-y-3">{log.entries.map((entry, index) => {
          const total = entry.total ?? (entry as any).dayTotal ?? blankTotals;
           const servingLines = entry.components?.map((component) => {
             const serving = servingOf(component);
             const eaten = positiveNumber(component.totalGrams) ?? (serving.grams != null && positiveNumber(component.quantity) != null ? serving.grams * component.quantity : null);
             return { name: component.name || component.manualName || 'Unnamed item', label: servingLabel(serving), eaten: component.quantity !== 1 && eaten != null ? formatGrams(eaten) : '' };
           }) ?? [];
           const itemSummary = entry.components?.map((component) => `${component.quantity !== 1 ? `${component.quantity}× ` : ''}${component.name || component.manualName || component.detailOid || 'Unnamed item'}`) ?? [];
            const entryId = entry.id ?? entry.entryId;
            const editLabel = (entry.label ?? itemSummary.join(', ')) || 'logged meal';
           return <div key={String(entry.id ?? entry.entryId ?? index)} className="group flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 transition hover:border-primary/30" data-testid={`row-log-entry-${entry.id ?? index}`}>
             <div className="flex min-w-0 items-center gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary"><Utensils size={18} /></div><div className="min-w-0"><p className="font-bold">{itemSummary.join(' · ') || entry.label || 'Logged meal'}</p>{entry.label && !['Duke dining meal', 'Manual entry'].includes(entry.label) && <p className="mt-1 text-xs font-semibold text-muted-foreground">{entry.label}</p>}{servingLines.length > 0 && <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground" data-testid={`list-log-servings-${entry.id ?? index}`}>{servingLines.map((line, lineIndex) => <li key={`${line.name}-${lineIndex}`}><span className="font-semibold text-foreground/75">{line.name}</span> · {line.label}{line.eaten ? ` · ${line.eaten} eaten` : ''}</li>)}</ul>}<p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Clock3 size={12} />{entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Logged meal'} · {entry.components?.length ?? 0} items</p></div></div>
             <div className="flex shrink-0 flex-col items-end gap-1.5"><p className="font-display text-lg font-bold">{displayNum(total.calories)}<span className="ml-1 text-xs font-medium text-muted-foreground">kcal</span></p><div className="flex items-center gap-1">{entryId != null && <Link href={`/build?edit=${encodeURIComponent(String(entryId))}&date=${encodeURIComponent(date)}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-secondary px-2.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" data-testid={`button-edit-log-${entryId}`} aria-label={`Edit meal: ${editLabel}`}><Pencil size={14} /> Edit meal</Link>}<button onClick={() => remove(entry)} className="inline-flex min-h-9 items-center justify-center rounded-lg p-2 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive focus-visible:ring-offset-2" data-testid={`button-delete-log-${entry.id ?? index}`} aria-label="Delete meal"><Trash2 size={15} /></button></div></div>
          </div>;
        })}</div> : <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center" data-testid="empty-log"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-primary"><Utensils size={21} /></div><p className="mt-4 font-bold">Your day starts here</p><p className="mt-1 text-sm text-muted-foreground">Nothing logged for {date === today() ? 'today' : shortDate(date)} yet.</p></div>}
      </section>
    </div>}
  </div>;
}

function ItemRow({ item, onAdd, selected }: { item: FoodItem; onAdd: (item: FoodItem) => void; selected?: boolean }) {
  const warning = item.dataWarning ?? item.nutrition?.dataWarning;
  return <button onClick={() => onAdd(item)} className={`flex w-full items-center justify-between gap-3 rounded-2xl border bg-card p-4 text-left transition hover:-translate-y-0.5 hover:border-primary/40 ${selected ? 'border-primary bg-secondary/40' : 'border-border'}`} data-testid={`button-add-item-${item.detailOid}`}>
    <div className="min-w-0"><p className="truncate font-bold">{item.name}</p><p className="mt-1 text-xs font-semibold text-foreground/75" data-testid={`text-serving-${item.detailOid}`}>{servingLabel(servingOf(item.nutrition, item))}</p><p className="mt-0.5 text-xs text-muted-foreground">{item.station || item.category || 'Dining selection'}{item.nutrition?.calories ? ` · ${displayNum(item.nutrition.calories)} kcal` : ''}</p>{warning ? <p className="mt-2 text-xs font-bold text-amber-800">Nutrition warning — review quantity after adding.</p> : null}</div><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${selected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-primary'}`}>{selected ? <Check size={16} /> : <Plus size={17} />}</span>
  </button>;
}

function QuantityControls({ item, quantity, onChange, review = false, grams = null }: { item: FoodItem; quantity: number; onChange: (quantity: number) => void; review?: boolean; grams?: number | null }) {
  const testIdPrefix = review ? 'review-' : '';
  const labelPrefix = review ? 'Review ' : '';
  const totalGrams = grams != null && Number.isFinite(quantity) ? quantity * grams : null;
  const gramsValue = totalGrams == null ? '' : String(Number(totalGrams.toFixed(1)));
  const [gramsText, setGramsText] = useState(gramsValue);
  const editingGrams = useRef(false);
  useEffect(() => {
    if (!editingGrams.current) setGramsText(gramsValue);
  }, [gramsValue]);
  return <div className="mt-2 flex flex-wrap items-center gap-1.5">
    {[0.5, 1, 1.5, 2].map((value) => <button key={value} onClick={() => onChange(value)} className={`rounded-md px-2 py-1 text-[10px] font-bold ${quantity === value ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-secondary hover:text-primary'}`} data-testid={`button-${testIdPrefix}quick-quantity-${item.detailOid}-${value}`}>{value === 0.5 ? '½' : value === 1.5 ? '1½' : value}</button>)}
    <input type="number" min="0.000001" step="0.000001" value={quantity} onChange={(event) => onChange(Number(event.target.value))} className="h-7 w-16 rounded-md border border-border bg-card px-1 text-center text-[11px] font-bold outline-none focus:border-primary" aria-label={`${labelPrefix}serving quantity for ${item.name}`} data-testid={`input-${testIdPrefix}quantity-${item.detailOid}`} />
    {grams != null && totalGrams != null ? <label className="flex items-center gap-1 text-[11px] font-bold text-muted-foreground">
      <span aria-hidden="true">=</span>
      <input type="number" inputMode="decimal" min="0.1" step="any" value={gramsText} onFocus={() => { editingGrams.current = true; }} onBlur={() => { editingGrams.current = false; setGramsText(gramsValue); }} onChange={(event) => {
        const nextValue = event.target.value;
        setGramsText(nextValue);
        const nextGrams = Number(nextValue);
        if (nextValue.trim() && Number.isFinite(nextGrams) && nextGrams > 0) onChange(nextGrams / grams);
      }} className="h-7 w-16 rounded-md border border-border bg-card px-1 text-center text-[11px] font-bold text-foreground outline-none focus:border-primary" aria-label={`${labelPrefix}amount in grams for ${item.name}`} data-testid={`input-${testIdPrefix}grams-${item.detailOid}`} />
      <span>g</span>
    </label> : null}
  </div>;
}

function FoodTypeSections({ sections, isSelected, onAdd }: { sections: FoodTypeSection[]; isSelected: (item: FoodItem) => boolean; onAdd: (item: FoodItem) => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>(() => sections.length ? { [sections[0].foodType]: true } : {});
  return <div className="space-y-2">{sections.map((section) => {
    const expanded = Boolean(open[section.foodType]);
    const slug = section.foodType.replace(/\s+/g, '-').toLowerCase();
    return <section key={section.foodType} className="rounded-2xl border border-border bg-card" data-testid={`section-food-type-${slug}`}>
      <button type="button" aria-expanded={expanded} onClick={() => setOpen((current) => ({ ...current, [section.foodType]: !expanded }))} className="flex w-full items-center justify-between gap-3 p-4 text-left" data-testid={`button-food-type-${slug}`}>
        <span className="font-bold">{section.foodType}</span>
        <span className="flex shrink-0 items-center gap-2"><span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-primary" data-testid={`text-food-type-count-${slug}`}>{section.itemCount} {section.itemCount === 1 ? 'item' : 'items'}</span><ChevronDown size={17} className={`text-muted-foreground transition-transform ${expanded ? 'rotate-180' : ''}`} /></span>
      </button>
      {expanded ? <div className="space-y-2 border-t border-border p-3">{section.items.map((item) => <ItemRow key={item.detailOid} item={item} selected={isSelected(item)} onAdd={onAdd} />)}</div> : null}
    </section>;
  })}</div>;
}

function DishCard({ dish, onOpen }: { dish: Dish; onOpen: (dish: Dish) => void }) {
  return <button onClick={() => onOpen(dish)} className="w-full rounded-2xl border border-border bg-card p-4 text-left transition hover:-translate-y-0.5 hover:border-primary/40" data-testid={`button-open-dish-${dish.dishName.replace(/\s+/g, '-').toLowerCase()}`}>
    <div className="flex items-center justify-between gap-3"><div><p className="font-bold">{dish.dishName}</p><p className="mt-1 text-xs text-muted-foreground">{dish.sections.length} sections · customize your portions</p></div><ArrowRight size={17} className="shrink-0 text-primary" /></div>
  </button>;
}

function Build() {
  const [location] = useLocation();
  const editParams = useMemo(() => new URLSearchParams(window.location.search), [location]);
  const editEntryId = editParams.get('edit');
  const editDate = editParams.get('date') ?? today();
  const [units, setUnits] = useState<Unit[]>([]);
  const [unitId, setUnitId] = useState('');
  const [menus, setMenus] = useState<MenuDay[]>([]);
  const [menuDate, setMenuDate] = useState('');
  const [menuOid, setMenuOid] = useState('');
  const [items, setItems] = useState<FoodItem[]>([]);
  const [dishMenu, setDishMenu] = useState<DishMenu>({ dishes: [], standalone: [], allItems: [] });
  const [selectedDish, setSelectedDish] = useState<Dish | null>(null);
  const [activePreset, setActivePreset] = useState('');
  const [components, setComponents] = useState<MealComponent[]>([]);
  const [scaledMacros, setScaledMacros] = useState<Record<string, any>>({});
  const [totals, setTotals] = useState<MealTotals>(blankTotals);
  const [totalsPending, setTotalsPending] = useState(false);
  const [warningDecisions, setWarningDecisions] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [ingredientQuery, setIngredientQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [editEntry, setEditEntry] = useState<LogEntry | null>(null);
  const [editLoading, setEditLoading] = useState(Boolean(editEntryId));
  const [forceRefresh, setForceRefresh] = useState(false);
  const [draftSeed] = useState<{ unitId?: string | number; menuKey?: string } | null>(() => {
    try { return JSON.parse(localStorage.getItem('blue-plate-draft') ?? 'null'); } catch { return null; }
  });
  const restoredDraftKey = useRef<string | null>(null);
  const hydratedEdit = useRef<string | null>(null);
  const plateIsActive = useRef(false);
  const mealComputeRequest = useRef(0);
  const selectDefaultMenuDay = (days: MenuDay[]) => {
    const selectedDay = days.find((day) => day.date === today()) ?? days[0];
    setMenus(days);
    setMenuDate(selectedDay?.date ?? '');
    setMenuOid(selectedDay?.periods[0]?.menuOid ?? '');
  };
  useEffect(() => {
    if (!editEntryId) {
      setEditLoading(false);
      return;
    }
    setEditLoading(true);
    getLog(editDate).then((day) => {
      const entry = day.entries.find((candidate) => String(candidate.id ?? candidate.entryId) === editEntryId);
      setEditEntry(entry ?? null);
      if (!entry) setError('That logged meal is no longer available to edit.');
    }).catch(() => setError('We could not load that logged meal.')).finally(() => setEditLoading(false));
  }, [editDate, editEntryId]);
  const pickDefaultUnit = async (list: Unit[]) => {
    const draftUnitId = draftSeed?.unitId ?? draftSeed?.menuKey?.split(':')[0];
    const savedUnit = list.find((unit) => String(unit.id) === String(draftUnitId));
    if (savedUnit) {
      setUnitId(String(savedUnit.id));
      return;
    }
    const menuChecks = await Promise.allSettled(list.map(async (unit) => ({ unit, menus: await getMenus(unit.id) })));
    const availableUnit = menuChecks.find((result): result is PromiseFulfilledResult<{ unit: Unit; menus: any[] }> => result.status === 'fulfilled' && result.value.menus.length > 0)?.value.unit;
    if (availableUnit ?? list[0]) setUnitId(String((availableUnit ?? list[0]).id));
  };
  useEffect(() => {
    getUnits().then(async (list) => {
      setUnits(list);
      if (editEntryId) return;
      await pickDefaultUnit(list);
    }).catch(() => setError('Dining halls are taking a moment to answer.')).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!editEntryId || editLoading || unitId || !units.length) return;
    const seedUnitId = editEntry?.components?.find((component) => component.unitId != null)?.unitId;
    if (seedUnitId != null) setUnitId(String(seedUnitId));
    else void pickDefaultUnit(units);
  }, [editEntryId, editLoading, editEntry, units, unitId]);
  useEffect(() => { if (!unitId) return; plateIsActive.current = false; setError(''); setItems([]); setDishMenu({ dishes: [], standalone: [], allItems: [] }); setSelectedDish(null); setComponents([]); setWarningDecisions({}); setMenus([]); setMenuDate(''); setMenuOid(''); getMenus(unitId).then(selectDefaultMenuDay).catch(() => setError('Menus are not available right now.')); }, [unitId]);
  useEffect(() => {
    if (!menuOid || !unitId) return;
    const selectedDay = menus.find((day) => day.date === menuDate);
    const selectedMenu = selectedDay?.periods.find((period) => period.menuOid === menuOid);
    if (!selectedMenu) return;
    let cancelled = false;
    setItemsLoading(true);
    const itemRequest = selectedMenu?.direct ? getDirectItems(unitId, forceRefresh) : getMenuItems(menuOid, unitId, forceRefresh);
    const dishRequest = selectedMenu?.direct ? getUnitDishes(unitId, forceRefresh) : getMenuDishes(menuOid, unitId, forceRefresh);
    Promise.allSettled([itemRequest, dishRequest]).then(([menuResult, dishResult]) => {
      if (cancelled) return;
      const menuItems = menuResult.status === 'fulfilled' ? menuResult.value : [];
      const structured = dishResult.status === 'fulfilled' ? dishResult.value : null;
      const map = new Map([...menuItems, ...(structured?.allItems ?? [])].map((item) => [item.detailOid, item]));
      setItems([...map.values()]);
      setDishMenu(structured?.allItems.length ? structured : { dishes: [], standalone: [{ header: 'Menu items', items: menuItems }], allItems: menuItems });
      if (!map.size) setError('We could not load this menu.');
      else setError('');
    }).finally(() => {
      if (!cancelled) {
        setItemsLoading(false);
        setForceRefresh(false);
      }
    });
    return () => { cancelled = true; };
  }, [menuDate, menuOid, unitId, menus]);
  useEffect(() => {
    if (editEntryId || !unitId || !menuOid || !dishMenu.allItems.length) return;
    const key = `${unitId}:${menuOid}`;
    if (restoredDraftKey.current === key || plateIsActive.current) return;
    restoredDraftKey.current = key;
    try {
      const draft = JSON.parse(localStorage.getItem('blue-plate-draft') ?? 'null');
      if (draft?.menuKey !== key || !Array.isArray(draft?.components)) return;
      const availableByName = new Map(dishMenu.allItems.map((item) => [item.name.toLowerCase(), item]));
      const restored = draft.components.flatMap((savedItem: { name?: string; quantity?: number }) => {
        const item = availableByName.get(savedItem.name?.toLowerCase() ?? '');
        return item ? [{ ...item, quantity: Number(savedItem.quantity) || 1 }] : [];
      });
      if (restored.length) {
        plateIsActive.current = true;
        setComponents(restored);
        setWarningDecisions({});
        const dish = dishMenu.dishes.find((entry) => entry.dishName === draft.selectedDish);
        if (dish) setSelectedDish(dish);
        if (typeof draft.activePreset === 'string') setActivePreset(draft.activePreset);
      }
    } catch {}
  }, [dishMenu, menuOid, unitId]);
  useEffect(() => {
    if (!editEntryId || !editEntry || !dishMenu.allItems.length || hydratedEdit.current === editEntryId) return;
    hydratedEdit.current = editEntryId;
    const liveByName = new Map(dishMenu.allItems.map((item) => [item.name.toLowerCase(), item]));
    const restored = (editEntry.components ?? []).map((component) => {
      const liveItem = liveByName.get(component.name.toLowerCase());
      if (liveItem) return { ...liveItem, quantity: component.quantity };
      return { ...component, detailOid: undefined, manualName: component.manualName ?? component.name, name: component.name };
    });
    plateIsActive.current = true;
    setComponents(restored);
    setWarningDecisions({});
    const [dishName, presetName] = (editEntry.label ?? '').split(' · ');
    const dish = dishMenu.dishes.find((candidate) => candidate.dishName === dishName);
    if (dish) {
      setSelectedDish(dish);
      setActivePreset(presetName ?? '');
    }
  }, [dishMenu, editEntry, editEntryId]);
  useEffect(() => {
    if (editEntryId || !unitId || !menuOid || !components.length) return;
    try {
      localStorage.setItem('blue-plate-draft', JSON.stringify({
        unitId,
        menuKey: `${unitId}:${menuOid}`,
        selectedDish: selectedDish?.dishName,
        activePreset,
        components: components.map((item) => ({ name: item.name, quantity: item.quantity })),
      }));
    } catch {}
  }, [activePreset, components, menuOid, selectedDish, unitId]);
  useEffect(() => {
    const requestId = ++mealComputeRequest.current;
    let cancelled = false;
    if (!components.length) {
      setTotals(blankTotals);
      setScaledMacros({});
      setTotalsPending(false);
      return () => { cancelled = true; };
    }
    setTotalsPending(true);
    const timer = window.setTimeout(() => {
      computeMeal(components).then((result) => {
        if (cancelled || mealComputeRequest.current !== requestId) return;
        setTotals(result.totals);
        setScaledMacros(result.components);
      }).catch(() => {}).finally(() => {
        if (!cancelled && mealComputeRequest.current === requestId) setTotalsPending(false);
      });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [components]);
  const visibleItems = useMemo(() => items.filter((item) => item.name.toLowerCase().includes(query.toLowerCase())), [items, query]);
  const visibleIngredients = useMemo(() => dishMenu.allItems.filter((item) => item.name.toLowerCase().includes(ingredientQuery.toLowerCase())), [dishMenu.allItems, ingredientQuery]);
  const selectedMenuDay = useMemo(() => menus.find((day) => day.date === menuDate), [menuDate, menus]);
  const warningTargets = useMemo<WarningTarget[]>(() => {
    const targets: WarningTarget[] = [];
    const addTarget = (warning: DataWarning, component?: MealComponent) => {
      const key = component ? componentKey(component) : `total:${String(warning.detailOid ?? warning.detail_oid ?? warning.itemName ?? warning.item_name ?? warning.message)}`;
      if (!targets.some((target) => target.key === key)) targets.push({ key, warning, component });
    };
    components.forEach((component) => {
      const warning = componentDataWarning(component, scaledMacros[componentKey(component)]?.dataWarning);
      if (warning) addTarget(warning, component);
    });
    totals.dataWarnings?.forEach((warning) => {
      const component = components.find((item) => warningComponentMatch(warning, item)) ?? (components.length === 1 ? components[0] : undefined);
      addTarget(warning, component);
    });
    return targets;
  }, [components, scaledMacros, totals.dataWarnings]);
  const unresolvedWarnings = warningTargets.filter((target) => warningDecisions[target.key] == null);
  const enrichItem = async (item: FoodItem) => {
    if (item.nutrition) return item;
    try { return { ...item, nutrition: await getNutrition(item.detailOid) }; } catch { return item; }
  };
  const add = (item: FoodItem) => {
    plateIsActive.current = true;
    setComponents((current) => {
      const existing = current.find((component) => component.detailOid === item.detailOid);
      if (existing) {
        setWarningDecisions((currentDecisions) => ({ ...currentDecisions, [componentKey(existing)]: existing.quantity + 1 }));
        return current.map((component) => component.detailOid === item.detailOid ? { ...component, quantity: component.quantity + 1 } : component);
      }
      return [...current, { ...item, quantity: 1 }];
    });
    if (!item.nutrition) {
      void getNutrition(item.detailOid).then((nutrition) => {
        setComponents((current) => current.map((component) => component.detailOid === item.detailOid
          ? { ...component, nutrition, ...(nutrition.dataWarning ? { dataWarning: nutrition.dataWarning } : {}) }
          : component));
      }).catch(() => {});
    }
  };
  const toggleDishItem = async (item: FoodItem) => {
    if (components.some((component) => component.detailOid === item.detailOid)) {
      setComponents((current) => current.filter((component) => component.detailOid !== item.detailOid));
      setWarningDecisions((current) => {
        const { [item.detailOid]: _removed, ...remaining } = current;
        return remaining;
      });
    } else await add(item);
  };
  const updateQuantity = (componentKey: string, quantity: number) => {
    plateIsActive.current = true;
    const matches = (item: MealComponent) => (item.detailOid ?? `manual:${item.name}`) === componentKey;
    setWarningDecisions((current) => {
      if (!Number.isFinite(quantity) || quantity <= 0) {
        const { [componentKey]: _removed, ...remaining } = current;
        return remaining;
      }
      return { ...current, [componentKey]: quantity };
    });
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setComponents((current) => current.filter((item) => !matches(item)));
      return;
    }
    setComponents((current) => current.map((item) => matches(item) ? { ...item, quantity: Number(quantity.toFixed(6)) } : item));
  };
  const removeComponent = (component: MealComponent) => {
    plateIsActive.current = true;
    setComponents((current) => current.filter((item) => item !== component));
    setWarningDecisions((current) => {
      const { [componentKey(component)]: _removed, ...remaining } = current;
      return remaining;
    });
  };
  const clearAllComponents = () => {
    plateIsActive.current = true;
    setComponents([]);
    setWarningDecisions({});
    setSelectedDish(null);
    setActivePreset('');
    setSaved(false);
    try { localStorage.removeItem('blue-plate-draft'); } catch { /* Storage may be disabled. */ }
  };
  const baseSections = (dish: Dish) => dish.sections.filter((section) => (section.role ?? section.header ?? '').toLowerCase().includes('base'));
  const presetSections = (dish: Dish) => dish.sections.filter((section) => !baseSections(dish).includes(section));
  const setAsServed = async (dish: Dish, presetName: string) => {
    plateIsActive.current = true;
    const defaults = [
      ...baseSections(dish).flatMap((section) => section.selectionHint === 'pick_one' ? section.items.slice(0, 1) : section.items),
      ...presetSections(dish).filter((section) => (section.role ?? section.header) === presetName).flatMap((section) => section.items),
    ];
    const enriched = await Promise.all(defaults.map(enrichItem));
    setComponents(enriched.map((item) => ({ ...item, quantity: 1 })));
    setWarningDecisions({});
  };
  const openDish = async (dish: Dish) => {
    const firstPreset = presetSections(dish)[0];
    const presetName = firstPreset?.role ?? firstPreset?.header ?? '';
    setActivePreset(presetName);
    await setAsServed(dish, presetName);
    setSelectedDish(dish);
  };
  const refreshMenu = async () => {
    if (!unitId || itemsLoading) return;
    setError('');
    setItems([]);
    setDishMenu({ dishes: [], standalone: [], allItems: [] });
    setSelectedDish(null);
    setItemsLoading(true);
    setForceRefresh(true);
    try {
      const list = await getMenus(unitId, true);
      selectDefaultMenuDay(list);
    } catch {
      setError('We could not refresh this menu. Please try again shortly.');
      setItemsLoading(false);
      setForceRefresh(false);
    }
  };
  const save = async () => {
    if (!components.length || totalsPending || unresolvedWarnings.length) return;
    const label = selectedDish ? `${selectedDish.dishName}${activePreset ? ` · ${activePreset}` : ''}` : editEntry?.label ?? 'Duke dining meal';
    try {
      await logMeal(components, label, editEntry?.timestamp ?? new Date().toISOString());
      if (editEntryId) await deleteLogEntry(editEntryId);
      try { localStorage.removeItem('blue-plate-draft'); } catch { /* Storage may be disabled. */ }
      setSaved(true);
      setComponents([]);
      setTotals(blankTotals);
    } catch (cause) {
      setError(getApiErrorMessage(cause, 'We could not save this meal.'));
    }
  };
  if (loading) return <LoadingState label="Finding your dining halls" />;
  if (error && !units.length) return <ErrorState message={error} onRetry={() => window.location.reload()} />;
  return <div className="page-in">
    <SectionHeading eyebrow={editEntryId ? 'Edit your logged meal' : 'Build your plate'} title={editEntryId ? 'Update a meal' : 'Make a meal'} detail={editEntryId ? 'Adjust servings or ingredients, then save to replace the original entry.' : 'Choose from today’s dining data. Add servings, review the numbers, then log it in one tap.'} />
    {saved && <div className="mb-5 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800" data-testid="status-meal-saved"><span className="flex items-center gap-2"><Check size={17} /> {editEntryId ? 'Meal updated in your day.' : 'Meal added to your day.'}</span><Link href="/" className="underline">View log</Link></div>}
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="min-w-0">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row"><select value={unitId} onChange={(event) => setUnitId(event.target.value)} className="h-12 flex-1 rounded-xl border border-border bg-card px-4 text-sm font-bold" data-testid="select-dining-hall">{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select>{selectedMenuDay?.direct ? <div className="flex h-12 items-center rounded-xl border border-border bg-muted/40 px-4 text-sm font-bold text-muted-foreground">Current menu</div> : <>{menus.length > 1 && <select value={menuDate} onChange={(event) => { const nextDay = menus.find((day) => day.date === event.target.value); setMenuDate(nextDay?.date ?? ''); setMenuOid(nextDay?.periods[0]?.menuOid ?? ''); }} className="h-12 flex-1 rounded-xl border border-border bg-card px-4 text-sm font-bold" data-testid="select-menu-date">{menus.map((day) => <option key={day.date} value={day.date}>{day.label}</option>)}</select>}{(selectedMenuDay?.periods.length ?? 0) > 1 && <select value={menuOid} onChange={(event) => setMenuOid(event.target.value)} className="h-12 flex-1 rounded-xl border border-border bg-card px-4 text-sm font-bold" data-testid="select-menu">{selectedMenuDay?.periods.map((period) => <option key={period.menuOid} value={period.menuOid}>{period.name}</option>)}</select>}</>}<button onClick={refreshMenu} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-bold text-primary hover:bg-secondary disabled:opacity-50" disabled={itemsLoading} data-testid="button-refresh-menu"><RefreshCw size={16} className={itemsLoading ? 'animate-spin' : ''} /> Refresh</button></div>
        <div className="relative mb-5"><Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search today’s menu" className="h-12 w-full rounded-xl border border-border bg-card pl-11 pr-4 text-sm outline-none focus:border-primary" data-testid="input-search-menu" /></div>
        {error && <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-destructive"><CircleAlert size={15} />{error}</p>}
         {itemsLoading ? <LoadingState label="Loading menu" /> : selectedDish ? <div className="space-y-4">
           <button onClick={() => { setSelectedDish(null); setActivePreset(''); }} className="inline-flex items-center gap-2 text-sm font-bold text-primary"><ArrowLeft size={15} /> All dishes</button>
            <div className="rounded-2xl border border-primary/20 bg-secondary/50 p-4"><p className="text-[11px] font-bold uppercase tracking-[.16em] text-primary">Customize dish</p><h2 className="mt-1 font-display text-2xl font-bold">{selectedDish.dishName}</h2></div>
           {presetSections(selectedDish).length > 1 && <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs font-bold uppercase tracking-[.14em] text-muted-foreground">Start as served</p><div className="mt-3 flex flex-wrap gap-2">{presetSections(selectedDish).map((section) => { const presetName = section.role ?? section.header ?? ''; return <button key={presetName} onClick={() => { setActivePreset(presetName); setAsServed(selectedDish, presetName); }} className={`rounded-xl px-3 py-2 text-sm font-bold ${activePreset === presetName ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground hover:bg-secondary'}`}>{presetName}</button>; })}</div><p className="mt-2 text-xs text-muted-foreground">Switching a preset restores its standard ingredients; you can then customize every item.</p></div>}
            {selectedDish.sections.map((section) => <section key={`${section.header}-${section.categoryId ?? ''}`} className="rounded-2xl border border-border bg-card p-4"><div className="mb-3 flex items-start justify-between gap-3"><div><h3 className="font-bold">{section.role || section.header}</h3><p className="text-xs text-muted-foreground">{section.header}{section.selectionHint === 'pick_one' ? ' · choose one' : ''}</p></div><span className="rounded-full bg-muted px-2 py-1 text-[10px] font-bold text-muted-foreground">{section.items.length} items</span></div><div className="max-h-[30rem] space-y-3 overflow-y-auto overscroll-contain pr-1">{section.items.map((item) => { const component = components.find((entry) => entry.detailOid === item.detailOid); const selected = Boolean(component); const scaled = scaledMacros[item.detailOid]; return <div key={item.detailOid} className={`rounded-xl border p-3 transition ${selected ? 'border-primary/30 bg-secondary/30' : 'border-border/70 bg-muted/20'}`}><button onClick={() => toggleDishItem(item)} className="flex w-full items-start justify-between gap-3 text-left"><div className={selected ? '' : 'opacity-60'}><p className={`font-semibold ${!selected ? 'line-through' : ''}`}>{item.name}</p><p className="mt-0.5 text-xs font-semibold text-muted-foreground" data-testid={`text-dish-serving-${item.detailOid}`}>{servingLabel(servingOf(scaled, item.nutrition, item))}</p><div className="mt-1 flex flex-wrap gap-1">{(item.allergens as string[] | undefined)?.map((allergen) => <span key={allergen} className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{allergen}</span>)}</div></div><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{selected ? <Check size={14} /> : <Plus size={15} />}</span></button>{selected && component && <><p className="mt-2 text-xs text-muted-foreground">{displayNum(scaled?.calories ?? item.nutrition?.calories)} kcal · {displayNum(scaled?.proteinG ?? item.nutrition?.proteinG)}g protein · {displayNum(scaled?.totalCarbG ?? item.nutrition?.totalCarbG)}g carbs · {displayNum(scaled?.totalFatG ?? item.nutrition?.totalFatG)}g fat</p><QuantityControls item={item} quantity={component.quantity} grams={servingOf(scaled, component.nutrition, item.nutrition, item).grams} onChange={(quantity) => updateQuantity(item.detailOid, quantity)} /></>}</div>; })}</div></section>)}
            <div className="rounded-2xl border border-dashed border-border p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-bold">Add ingredient</p><p className="mt-1 text-xs text-muted-foreground">Search every section and dish from this hall.</p></div>{ingredientQuery && <span className="shrink-0 rounded-full bg-secondary px-2 py-1 text-[10px] font-bold text-primary">{visibleIngredients.length} matches</span>}</div><div className="relative mt-3"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} /><input value={ingredientQuery} onChange={(event) => setIngredientQuery(event.target.value)} placeholder="Search ingredients, e.g. salmon or broccoli" className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm outline-none focus:border-primary" data-testid="input-search-ingredients" /></div>{ingredientQuery && <div className="mt-3 max-h-80 space-y-2 overflow-y-auto overscroll-contain pr-1">{visibleIngredients.length ? visibleIngredients.map((item) => <ItemRow key={`add-${item.detailOid}`} item={item} selected={components.some((component) => component.detailOid === item.detailOid)} onAdd={add} />) : <p className="rounded-xl bg-muted/60 p-3 text-sm text-muted-foreground">No hall ingredients match that search.</p>}</div>}</div>
         </div> : query.trim() ? (visibleItems.length ? <div className="space-y-2">{visibleItems.map((item) => <ItemRow key={item.detailOid} item={item} selected={components.some((component) => component.detailOid === item.detailOid)} onAdd={add} />)}</div> : <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center"><Search className="mx-auto text-muted-foreground" size={24} /><p className="mt-3 font-bold">No menu items found</p><p className="mt-1 text-sm text-muted-foreground">Try another search or choose a different menu.</p></div>) : dishMenu.dishes.length || dishMenu.standalone.length ? <div className="space-y-5">{dishMenu.dishes.length > 0 && <div><p className="mb-2 text-[11px] font-bold uppercase tracking-[.16em] text-primary">Build a dish</p><div className="space-y-2">{dishMenu.dishes.map((dish) => <DishCard key={dish.dishName} dish={dish} onOpen={openDish} />)}</div></div>}{dishMenu.standalone.length > 0 && <div><p className="mb-2 text-[11px] font-bold uppercase tracking-[.16em] text-primary">Individual items</p>{dishMenu.foodTypeSections?.length ? <FoodTypeSections key={`${unitId}:${menuOid}`} sections={dishMenu.foodTypeSections} isSelected={(item) => components.some((component) => component.detailOid === item.detailOid)} onAdd={add} /> : <div className="space-y-2">{dishMenu.standalone.flatMap((category) => category.items).map((item) => <ItemRow key={item.detailOid} item={item} selected={components.some((component) => component.detailOid === item.detailOid)} onAdd={add} />)}</div>}</div>}</div> : visibleItems.length ? <div className="space-y-2">{visibleItems.map((item) => <ItemRow key={item.detailOid} item={item} selected={components.some((component) => component.detailOid === item.detailOid)} onAdd={add} />)}</div> : <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center"><Search className="mx-auto text-muted-foreground" size={24} /><p className="mt-3 font-bold">No menu items found</p><p className="mt-1 text-sm text-muted-foreground">Try another search or choose a different menu.</p></div>}
      </div>
      <aside className="h-fit rounded-[24px] border border-border bg-card p-5 lg:sticky lg:top-24">
         <div className="mb-5 flex items-start justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[.16em] text-primary">Your plate</p><h2 className="mt-1 font-display text-2xl font-bold tracking-[-.04em]">Review meal</h2></div><div className="flex shrink-0 items-center gap-2"><span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-primary">{components.length} items</span>{components.length > 0 && <button onClick={clearAllComponents} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-destructive/25 px-2 text-xs font-bold text-destructive transition hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive focus-visible:ring-offset-2" data-testid="button-clear-plate" aria-label="Clear all items"><Trash2 size={13} /> Clear all</button>}</div></div>
          {components.length ? <div className="mb-5 space-y-3">{components.map((item) => {
            const key = componentKey(item);
            const warningTarget = warningTargets.find((target) => target.key === key);
            const warning = componentDataWarning(item, scaledMacros[key]?.dataWarning) ?? warningTarget?.warning;
            return <div key={key} className="space-y-2 border-b border-border pb-3 last:border-0 last:pb-0">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{item.name}</p>
                  <p className="text-xs font-semibold text-foreground/75" data-testid={`text-review-serving-${key}`}>{servingLabel(servingOf(scaledMacros[key], item.nutrition, item))}</p>
                  <p className="text-xs text-muted-foreground">{displayNum(scaledMacros[key]?.calories ?? item.nutrition?.calories)} kcal at {item.quantity}×</p>
                  <QuantityControls item={item as FoodItem} quantity={item.quantity} grams={servingOf(scaledMacros[key], item.nutrition, item).grams} onChange={(quantity) => updateQuantity(key, quantity)} review />
                </div>
                <button onClick={() => removeComponent(item)} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-destructive/25 px-2.5 text-xs font-bold text-destructive transition hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive focus-visible:ring-offset-2" data-testid={`button-remove-review-${key}`} aria-label={`Remove ${item.name}`}><Trash2 size={14} /> Remove</button>
              </div>
              {warning && warningTarget ? <NutritionWarningNotice target={warningTarget} confirmed={warningDecisions[key] != null} onApply={(quantity) => updateQuantity(key, quantity)} quantity={item.quantity} onQuantityChange={(quantity) => updateQuantity(key, quantity)} /> : null}
            </div>;
          })}</div> : <div className="mb-5 rounded-xl bg-muted/70 p-5 text-center text-sm text-muted-foreground">Tap a dish or item to start your plate.</div>}
        {totalsPending && <p className="mb-2 text-xs font-semibold text-muted-foreground">Updating totals…</p>}
        <TotalsStrip totals={totals} compact />
        {warningTargets.length > 0 ? <div className="mt-3 space-y-2">
          {warningTargets.filter((target) => !target.component).map((target) => <NutritionWarningNotice key={target.key} target={target} confirmed={warningDecisions[target.key] != null} onAcknowledge={() => setWarningDecisions((current) => ({ ...current, [target.key]: 1 }))} />)}
          {unresolvedWarnings.length > 0 ? <p className="text-xs font-bold text-amber-800" data-testid="status-warning-log-blocked">Review the nutrition warnings and choose a quantity before logging.</p> : null}
        </div> : null}
        <button disabled={!components.length || editLoading || totalsPending || unresolvedWarnings.length > 0} onClick={save} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40" data-testid="button-log-meal"><Check size={17} /> {editEntryId ? 'Update this meal' : 'Log this meal'}</button>
      </aside>
    </div>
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
  const save = async (event: FormEvent) => { event.preventDefault(); if (!name.trim()) return; try { await logMeal([{ manualName: name.trim(), name: name.trim(), quantity: 1, calories: totalNumber(calories), proteinG: totalNumber(protein), totalCarbG: totalNumber(carbs), totalFatG: totalNumber(fat), nutrition: { calories: totalNumber(calories), proteinG: totalNumber(protein), totalCarbG: totalNumber(carbs), totalFatG: totalNumber(fat) } } as MealComponent], 'Manual entry', new Date().toISOString()); setMessage('Added to your food journal.'); setFallback(false); } catch (cause) { setMessage(getApiErrorMessage(cause, 'We could not save this food.')); } };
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

function NetIdField({ initialValue = '', buttonLabel, onSave }: { initialValue?: string; buttonLabel: string; onSave: (netId: string) => void }) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizeNetId(value);
    const validationError = validateNetId(normalized);
    if (validationError) {
      setError(validationError);
      return;
    }
    try {
      onSave(saveNetId(normalized));
    } catch (cause) {
      setError(getApiErrorMessage(cause, 'Your NetID could not be saved.'));
    }
  };
  return <form onSubmit={submit} className="space-y-4">
    <label className="block">
      <span className="mb-2 block text-sm font-bold">Duke NetID</span>
      <input autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={(event) => { setValue(event.target.value); setError(''); }} placeholder="abc123" className="h-13 w-full rounded-xl border border-border bg-background px-4 text-base font-bold lowercase outline-none focus:border-primary" data-testid="input-netid" />
    </label>
    {error && <p className="flex items-start gap-2 rounded-xl bg-destructive/5 p-3 text-sm font-semibold text-destructive" role="alert" data-testid="error-netid"><CircleAlert className="mt-0.5 shrink-0" size={15} />{error}</p>}
    <button type="submit" className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground" data-testid="button-save-netid">{buttonLabel}<ArrowRight size={15} /></button>
  </form>;
}

function NetIdSetup({ onContinue }: { onContinue: (netId: string) => void }) {
  return <main className="flex min-h-[100dvh] items-center justify-center bg-background px-5 py-10 text-foreground">
    <section className="page-in w-full max-w-md rounded-[28px] border border-border bg-card p-6 shadow-[8px_8px_0_hsl(var(--accent))] sm:p-8">
      <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary font-display text-xl font-bold text-primary-foreground">D</div>
      <p className="text-[11px] font-bold uppercase tracking-[.2em] text-primary">Set up your journal</p>
      <h1 className="mt-2 font-display text-3xl font-bold tracking-[-.045em]">What’s your Duke NetID?</h1>
      <p className="mb-6 mt-3 text-sm leading-6 text-muted-foreground">Enter the short handle in your Duke email—for example, <strong className="text-foreground">abc123</strong> from abc123@duke.edu. This only keeps food logs separate; it does not verify identity.</p>
      <NetIdField buttonLabel="Continue" onSave={onContinue} />
    </section>
  </main>;
}

function Settings({ netId, onNetIdChange }: { netId: string; onNetIdChange: (netId: string) => void }) {
  const [, navigate] = useLocation();
  return <div className="page-in max-w-2xl">
    <SectionHeading eyebrow="Your journal" title="Settings" detail="Update which Duke food log this device opens." />
    <section className="rounded-[26px] border border-border bg-card p-5 sm:p-8">
      <div className="mb-6 flex items-start gap-3 rounded-2xl bg-secondary/60 p-4">
        <UserRound className="mt-0.5 shrink-0 text-primary" size={19} />
        <div><p className="font-bold">Active NetID: @{netId}</p><p className="mt-1 text-sm leading-6 text-muted-foreground">Changing it switches to a different food log. It does not verify who you are.</p></div>
      </div>
      <NetIdField initialValue={netId} buttonLabel="Save NetID" onSave={(nextNetId) => { onNetIdChange(nextNetId); navigate('/'); }} />
    </section>
  </div>;
}

function Router({ netId, onNetIdChange }: { netId: string; onNetIdChange: (netId: string) => void }) {
  return <Switch><Route path="/">{() => <Home netId={netId} />}</Route><Route path="/build" component={Build} /><Route path="/manual" component={Manual} /><Route path="/settings">{() => <Settings netId={netId} onNetIdChange={onNetIdChange} />}</Route><Route component={NotFound} /></Switch>;
}

export default function App() {
  const [netId, setNetId] = useState<string | null>(() => getStoredNetId());
  if (!netId) return <NetIdSetup onContinue={setNetId} />;
  return <AppShell netId={netId}><Router netId={netId} onNetIdChange={setNetId} /></AppShell>;
}