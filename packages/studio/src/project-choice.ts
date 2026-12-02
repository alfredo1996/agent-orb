// The project every view reads (#101, design/v0.3-readable.html, the Header board): chosen once above the views, and kept in the URL hash so a reload keeps it. Pure, for tests.

/**
 * `all`: "All projects" is what was picked last. `single`: the last single project picked ('' until there is one). A view that needs one project shows `single` and never offers
 * "All projects"; the choice of all waits behind it, so Totals brings "All projects" back unless a project was picked on the way.
 */
export type Choice = { all: boolean; single: string };
export const FIRST: Choice = { all: true, single: '' };

/** What a picker gave: '' is "All projects". */
export const choose = (c: Choice, name: string): Choice => (name ? { all: false, single: name } : { ...c, all: true });

/**
 * The project a view shows, '' for all of them. `one`: the view needs a single project. Until the list has loaded the URL's project is trusted; after it, a project the list does
 * not hold gives way to the first one (the most recent).
 */
export function shown(c: Choice, one: boolean, projects?: string[]): string {
  if (!one && c.all) return '';
  if (!projects) return c.single;
  return projects.includes(c.single) ? c.single : (projects[0] ?? '');
}

/** The choice a hash holds: `#/ledger?project=docs-site&all=1`. None is the first one: all projects. */
export function readChoice(hash: string): Choice {
  const q = new URLSearchParams(hash.split('?')[1] ?? '');
  const single = q.get('project') ?? '';
  return { all: !single || q.get('all') === '1', single };
}

/** The session a Live link names (`#/live?session=<id>&project=<name>`, from the Factory board, #32): the card to bring into view. None when the hash names no session. */
export function readSession(hash: string): string | null {
  return new URLSearchParams(hash.split('?')[1] ?? '').get('session') || null;
}

/** The hash's query for a choice; nothing for the first one, so the plain routes stay plain. */
export function choiceQuery(c: Choice): string {
  const q = new URLSearchParams();
  if (c.single) q.set('project', c.single);
  if (c.single && c.all) q.set('all', '1');
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** The issue an issue page's hash names (`#/issue?project=<name>&issue=409`); none when it names no positive whole number. */
export function readIssue(hash: string): number | null {
  const n = Number(new URLSearchParams(hash.split('?')[1] ?? '').get('issue'));
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * The hash with some parameters of its query set (a value) or removed (undefined), the others kept in their place: the project choice, Factory's view and milestone (#106) and the issue page's
 * issue share one query, and each writes its own without dropping the rest.
 */
export function hashWith(hash: string, set: Record<string, string | undefined>): string {
  const [path = '', query = ''] = hash.split('?');
  const q = new URLSearchParams(query);
  for (const [k, v] of Object.entries(set)) (v === undefined ? q.delete(k) : q.set(k, v));
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** The hash with the project choice written into it, as `choiceQuery` says it, and every other parameter kept. */
export const withChoice = (hash: string, c: Choice) => hashWith(hash, { project: c.single || undefined, all: c.single && c.all ? '1' : undefined });

/** The hash the App writes back: a route's own gets the project choice (the rest of its query stays), any other hash (Live's, an unknown one) is left as it is. */
export const routedHash = (hash: string, routed: boolean, c: Choice) => (routed ? withChoice(hash, c) : hash);

/** The hash Factory writes back: `view=map` for the Map, and the milestone picked when it was picked in this project; the Board, and the server's own choice, leave both out. */
export const factoryHash = (hash: string, view: 'board' | 'map', chosen: { project: string; milestone: string } | undefined, project: string) =>
  hashWith(hash, { view: view === 'map' ? 'map' : undefined, milestone: chosen?.project === project ? chosen.milestone : undefined });

/** What Factory's hash holds besides the project: `view=map` for the Map (the Board otherwise) and the milestone picked (`milestone=v2.3+Offline`), so a link or a reload lands where it was. */
export function readFactory(hash: string): { view: 'board' | 'map'; milestone?: string } {
  const q = new URLSearchParams(hash.split('?')[1] ?? '');
  return { view: q.get('view') === 'map' ? 'map' : 'board', ...(q.get('milestone') ? { milestone: q.get('milestone')! } : {}) };
}

// The picker in the top bar (#128, design/home-project.html): what it shows on each page, how its list is ordered, and the choice kept in this browser. Pure, for tests.

export type RouteView = 'home' | 'live' | 'ledger' | 'pipeline' | 'factory' | 'analysis' | 'issue';
/** `value`: the select's value ('' is "All projects"). `all`: "All projects" is offered. `opens`: a pick opens that project's board (Home, Live, the issue page) instead of setting the choice. */
export type Picker = { value: string; all: boolean; opens: boolean };

/**
 * What the picker reads on a page. Home and Live show every project, so they read "All projects". The issue page reads the project it shows. Every other page reads the choice;
 * `canAll`: the view on show can show every project (Ledger's Totals), so "All projects" is offered there and nowhere else.
 */
export function pickerOf(view: RouteView, canAll: boolean, c: Choice, projects?: string[]): Picker {
  if (view === 'home' || view === 'live') return { value: '', all: true, opens: true };
  if (view === 'issue') return { value: shown(c, true, projects), all: false, opens: true };
  return { value: shown(c, !canAll, projects), all: canAll, opens: false };
}

/** The hash of a project's board, for a pick on a page that has none of its own. A name with `&` or a space is escaped. */
export const openBoard = (name: string) => hashWith('#/factory', { project: name });

/** The picker's options in groups: the projects with a card on Home in Home's order, then the others by name; unknown cards give one flat list by name. The current `value` is always an option. */
export function groupProjects(projects: string[] | undefined, cards: string[] | undefined, value: string): { label?: string; names: string[] }[] {
  const names = projects ?? (value ? [value] : []); // before the list loads, the URL's project is the one option
  const all = value && !names.includes(value) ? [...names, value] : names;
  if (!cards) return all.length ? [{ names: [...all].sort((a, b) => a.localeCompare(b)) }] : [];
  const first = [...new Set(cards)].filter((n) => all.includes(n));
  const rest = all.filter((n) => !first.includes(n)).sort((a, b) => a.localeCompare(b));
  return [...(first.length ? [{ label: 'With a card on Home', names: first }] : []), ...(rest.length ? [{ label: 'Other projects, by name', names: rest }] : [])];
}

const KEY = 'orb.project';
/** The choice stored text holds; anything else (missing, unparsable, the wrong shape) is the first choice. */
export function parseChoice(text: string | null | undefined): Choice {
  try {
    const v = JSON.parse(text ?? '') as Partial<Choice> | null;
    return v && typeof v.all === 'boolean' && typeof v.single === 'string' && v.single ? { all: v.all, single: v.single } : FIRST;
  } catch {
    return FIRST;
  }
}
export const serializeChoice = (c: Choice) => JSON.stringify({ all: c.all, single: c.single });

const store = () => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // blocked storage
  }
};
/** The choice kept in this browser; the first choice when the storage is missing, blocked or holds nothing usable. */
export function loadChoice(storage: Storage | undefined = store()): Choice {
  try {
    return parseChoice(storage?.getItem(KEY));
  } catch {
    return FIRST;
  }
}
/** Keeps the choice. A storage that throws loses it on a reload, and the page goes on. */
export function saveChoice(c: Choice, storage: Storage | undefined = store()) {
  try {
    storage?.setItem(KEY, serializeChoice(c));
  } catch {
    // the choice then lives in the page only
  }
}

/**
 * The choice after a hash arrives, at the start and on every hash change: the hash's when it names a project (a link wins), else the one held. A query with no project (`?view=map`, `?issue=4`)
 * is not a choice, so it never wipes the one held.
 */
export const adoptChoice = (hash: string, held: Choice): Choice => (readChoice(hash).single ? readChoice(hash) : held);

/** What a pick on the top bar does: open a board (`open`, a hash), set the choice (`set`, '' is "All projects"), or nothing. "All projects" where a pick opens a board is already what is shown. */
export function pickAction(picker: Picker, name: string): { open: string } | { set: string } | undefined {
  if (!picker.opens) return { set: name };
  return name ? { open: openBoard(name) } : undefined;
}

/** Whether the App asks /api/home for the names of the cards: off Home, until they are known. Home reports its own, and once they are known the App never asks again. */
export const askCards = (view: RouteView, cards: string[] | undefined) => view !== 'home' && !cards;

/** The link to a session's card in Live (`#/live?session=<id>&project=<name>`, #32): what the issue page and Home's Waits on you card use. */
export const liveHref = (session: string, project: string) => `#/live?session=${encodeURIComponent(session)}&project=${encodeURIComponent(project)}`;
