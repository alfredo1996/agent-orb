import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.tsx';
import { Analysis } from '../src/Analysis.tsx';
import { Home } from '../src/Home.tsx';
import { Ledger } from '../src/Ledger.tsx';
import { Patterns } from '../src/Patterns.tsx';

// What the pages tell the top bar (#128), through the two effects that do it. The studio has no DOM, so React's hooks are replaced as in since-home.spec.ts: state kept between calls, an effect run
// when its deps change and cleaned up before it runs again or when the page leaves. useContext gives a project context whose two reporters are spies.
const h = vi.hoisted(() => ({ slots: [] as unknown[], i: 0, e: 0, queued: [] as { n: number; fn: () => unknown; deps?: unknown[] }[], prev: [] as (unknown[] | undefined)[], cleanup: [] as unknown[], ctx: {} as Record<string, unknown> }));
vi.mock('react', async (orig) => {
  const r = await orig<typeof import('react')>();
  return {
    ...r,
    useState: (init: unknown) => {
      const k = h.i++;
      if (!(k in h.slots)) h.slots[k] = typeof init === 'function' ? (init as () => unknown)() : init;
      return [h.slots[k], (v: unknown) => void (h.slots[k] = typeof v === 'function' ? (v as (x: unknown) => unknown)(h.slots[k]) : v)];
    },
    useEffect: (fn: () => unknown, deps?: unknown[]) => void h.queued.push({ n: h.e++, fn, deps }),
    useContext: () => h.ctx,
  };
});

const render = (component: () => ReactElement): ReactElement => {
  h.i = 0;
  h.e = 0;
  h.queued = [];
  const tree = component();
  for (const { n, fn, deps } of h.queued) {
    const before = h.prev[n];
    if (before && deps && before.length === deps.length && deps.every((d, k) => Object.is(d, before[k]))) continue;
    if (typeof h.cleanup[n] === 'function') (h.cleanup[n] as () => void)();
    h.prev[n] = deps;
    h.cleanup[n] = fn();
  }
  return tree;
};
const leave = () => {
  for (const c of h.cleanup) if (typeof c === 'function') c();
  h.cleanup = [];
};
const find = (n: ReactNode, test: (p: Record<string, unknown>) => boolean): ReactElement | undefined => {
  if (Array.isArray(n)) return n.map((x) => find(x, test)).find(Boolean);
  if (!isValidElement(n)) return undefined;
  const p = (n as ReactElement<Record<string, unknown>>).props;
  return test(p) ? (n as ReactElement) : find(p.children as ReactNode, test);
};

const setCanAll = vi.fn();
const setCards = vi.fn();
beforeEach(() => {
  h.slots = [];
  h.prev = [];
  h.cleanup = [];
  h.ctx = { setCanAll, setCards };
  setCanAll.mockClear();
  setCards.mockClear();
});
afterEach(() => {
  leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Ledger tells the top bar which tab is on show', () => {
  const ledger = () => render(Ledger as () => ReactElement);
  const switchTo = (tree: ReactElement, tab: string) => ((find(tree, (p) => 'views' in p)!.props as { views: unknown }).views as ReactElement<{ onChange: (v: string) => void }>).props.onChange(tab); // the Seg every tab is given

  it('opens on Totals, where "All projects" is offered', () => {
    ledger();
    expect(setCanAll.mock.calls).toEqual([[true]]);
  });

  it('Trends and Worth say it is not, and Totals again says it is', () => {
    let tree = ledger();
    switchTo(tree, 'trends');
    tree = ledger();
    expect(setCanAll.mock.lastCall).toEqual([false]);
    switchTo(tree, 'worth');
    tree = ledger();
    expect(setCanAll.mock.lastCall).toEqual([false]);
    switchTo(tree, 'totals');
    ledger();
    expect(setCanAll.mock.lastCall).toEqual([true]);
  });

  it('leaving Ledger on Trends resets the tab to the one the next Ledger opens on, so no other page inherits the Trends list', () => {
    const tree = ledger();
    switchTo(tree, 'trends');
    ledger();
    expect(setCanAll.mock.lastCall).toEqual([false]);
    leave();
    expect(setCanAll.mock.lastCall).toEqual([true]);
  });
});

describe('Home reports the names of its cards', () => {
  const T0 = Date.parse('2026-11-10T11:48:00Z');
  const home = () => render(() => Home({ now: T0, sessions: [] }) as ReactElement);

  it('each time its read answers, in the order it gives them, and not before', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    let names = ['field-notes', 'mobile-app'];
    vi.stubGlobal('fetch', async (url: string) => ({ ok: true, status: 200, json: async () => (url.startsWith('/api/home') ? { projects: names.map((name) => ({ name })), quiet: [] } : { changes: [], total: 0 }) }));
    home();
    expect(setCards).not.toHaveBeenCalled(); // nothing has answered
    await vi.advanceTimersByTimeAsync(0);
    home();
    expect(setCards.mock.calls).toEqual([[['field-notes', 'mobile-app']]]);
    names = ['mobile-app', 'docs-site', 'field-notes'];
    await vi.advanceTimersByTimeAsync(30_000); // the next read
    home();
    expect(setCards.mock.lastCall).toEqual([['mobile-app', 'docs-site', 'field-notes']]);
  });
});

// The top bar's own wiring: what App does with a pick. App is called as a function with no effect run (no stream, no fetch), so the picker's `onPick` is the one App built.
describe('a pick on the top bar', () => {
  const app = (hash: string) => {
    const location = { hash, host: 'x' };
    vi.stubGlobal('location', location);
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    h.i = 0;
    const tree = App() as ReactElement;
    const select = find(tree, (p) => 'onPick' in p)!.props as { picker: { value: string }; onPick: (n: string) => void };
    return { location, select, again: () => ((h.i = 0), (find(App() as ReactElement, (p) => 'onPick' in p)!.props as typeof select)) };
  };

  it('on Home, Live and the issue page it opens that project\'s board and leaves the choice alone', () => {
    for (const hash of ['#/home', '#/live', '#/issue?project=mobile-app&issue=4']) {
      h.slots = [];
      const { location, select, again } = app(hash);
      select.onPick('docs-site');
      expect(location.hash, hash).toBe('#/factory?project=docs-site');
      expect(again().picker.value, hash).not.toBe('docs-site'); // the choice was not set here: the page the hash change opens sets it
    }
  });

  it('"All projects" where it is already shown does nothing', () => {
    for (const hash of ['#/home', '#/live']) {
      h.slots = [];
      const { location, select } = app(hash);
      select.onPick('');
      expect(location.hash, hash).toBe(hash);
    }
  });

  it('on any other page it sets the choice and leaves the hash to the effect that writes it back', () => {
    h.slots = [];
    const { location, select, again } = app('#/factory');
    select.onPick('docs-site');
    expect(location.hash).toBe('#/factory');
    expect(again().picker.value).toBe('docs-site');
  });
});

// Patterns and Reports name no project in their markup, so the pick shows in what they ask the server for.
describe('a project picked once is the one Patterns and Reports ask about (#128)', () => {
  const asked = (page: () => ReactElement, choice: { all: boolean; single: string }) => {
    h.slots = [];
    h.ctx = { projects: ['mobile-app', 'docs-site'], choice, pick: () => {} };
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (urls.push(url), { ok: true, status: 200, json: async () => [] }));
    render(page);
    return urls;
  };
  // Analysis returns Patterns and Reports as elements; Reports is the one on show (hidden false), and is called as the function it is.
  const reports = () => {
    const el = find(Analysis({ initial: 'reports' }) as ReactElement, (p) => p.hidden === false)!;
    return (el.type as (p: unknown) => ReactElement)(el.props);
  };
  it('Patterns asks for the picked project\'s history', () => {
    expect(asked(() => Patterns({ views: null, hidden: false }) as ReactElement, { all: false, single: 'docs-site' })).toEqual(['/api/patterns?project=docs-site']);
    expect(asked(() => Patterns({ views: null, hidden: false }) as ReactElement, { all: true, single: '' })).toEqual(['/api/patterns?project=mobile-app']); // none picked: the first
  });
  it('Reports ask for the picked project\'s sessions', () => {
    expect(asked(reports, { all: false, single: 'docs-site' })).toContain('/api/sessions?project=docs-site');
    expect(asked(reports, { all: true, single: '' })).toContain('/api/sessions?project=mobile-app');
  });
});
