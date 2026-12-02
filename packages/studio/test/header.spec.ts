import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Analysis } from '../src/Analysis.tsx';
import { PageHeader, ProjectContext, type Projects } from '../src/kit.tsx';
import { Chart, Ledger } from '../src/Ledger.tsx';
import { Pipeline } from '../src/Pipeline.tsx';
import { choiceQuery, choose, FIRST, readChoice, readSession, shown, type Choice } from '../src/project-choice.ts';

// One header on every page with views (#101, design/v0.3-readable.html, the Header board). The views are rendered to markup, which runs no effects: the header is drawn
// before anything loads, which is what has to hold still.
const PROJECTS = ['mobile-app', 'docs-site', 'field-notes'];
const page = (el: ReturnType<typeof createElement>, choice: Choice = FIRST) => {
  const value: Projects = { projects: PROJECTS, choice, pick: () => {} };
  return renderToStaticMarkup(createElement(ProjectContext.Provider, { value }, el));
};
const mainsOf = (html: string) => html.split('<main ').slice(1).map((m) => `<main ${m}`);
/** The header's slots in the order they sit in the markup. */
const slots = (html: string) => {
  const head = html.slice(html.indexOf('class="pagehead"'), html.indexOf('class="ph-period"') + 20);
  return [...head.matchAll(/<h1>|class="sub[ "]|class="ph-(views|period)"/g)].map((m) => (m[0] === '<h1>' ? 'title' : m[0].startsWith('class="sub') ? 'sub' : m[1]));
};
const options = (main: string, label: string) => {
  const select = new RegExp(`<select aria-label="${label}"[^>]*>(.*?)</select>`, 's').exec(main)?.[1] ?? '';
  return [...select.matchAll(/<option value="([^"]*)"( selected="")?>/g)].map((m) => [m[1], !!m[2]]);
};

describe('the header is one shape on every view', () => {
  const ledger = mainsOf(page(createElement(Ledger)));
  const reports = mainsOf(page(createElement(Analysis, { initial: 'reports' })));
  const pipeline = mainsOf(page(createElement(Pipeline, { now: 0 })));

  it('Totals, Trends, Worth, Patterns, Reports and the Pipeline render the same slots in the same order: title, sub, views, period (the project is in the top bar, #128)', () => {
    const all = [...ledger, ...reports, ...pipeline];
    expect(all).toHaveLength(6);
    for (const main of all) expect(slots(main)).toEqual(['title', 'sub', 'views', 'period']);
  });

  it('no page draws a project picker of its own (#128)', () => {
    for (const main of [...ledger, ...reports, ...pipeline]) expect(main).not.toMatch(/aria-label="Project"|ph-project/);
  });

  it('the switch names its page, and sits in the same slot as the pickers do: the page title comes from the page, the views from the switch', () => {
    expect(ledger.map((m) => /<h1>(.*?)<\/h1>/.exec(m)![1])).toEqual(['Ledger', 'Ledger', 'Ledger']);
    expect(reports.map((m) => /<h1>(.*?)<\/h1>/.exec(m)![1])).toEqual(['Analysis', 'Analysis']);
    expect(pipeline.map((m) => /<h1>(.*?)<\/h1>/.exec(m)![1])).toEqual(['Pipeline']);
    for (const [main, view] of [[ledger[0], 'Ledger view'], [reports[0], 'Analysis view'], [pipeline[0], 'Pipeline view']] as const) expect(main).toContain(`aria-label="${view}"`);
  });

  it('every sub-line says what its view answers, in one line, and none carries a project or a period (those are the pickers)', () => {
    const subs = [...ledger, ...reports, ...pipeline].map((m) => /<div class="sub line" title="[^"]*">(.*?)<\/div>/.exec(m)![1]);
    expect(subs).toEqual([
      'What your agents used, and what it would cost', 'What a day costs, and what each change did to it', 'What the agents saved you, and what you paid',
      'What keeps failing, and the rule to stop it', 'Claude reads a week and suggests what to change', 'Who delegates to whom, and what each role costs',
    ]);
  });

  it('the period slot holds a picker (or Worth\'s month, stepped) with the same label on every view', () => {
    for (const main of [...ledger, ...reports, ...pipeline]) expect(main).toMatch(/aria-label="Period"/);
    expect(options(ledger[0]!, 'Period').map((o) => o[0])).toEqual(['today', '7d', '30d']);
    expect(options(ledger[1]!, 'Period').map((o) => o[0])).toEqual(['week', 'day']);
    expect(options(reports[0]!, 'Period')).toEqual([['all', true]]); // Patterns: the whole history, nothing to choose
    expect(options(reports[1]!, 'Period').map((o) => o[0])).toEqual(['7d', '30d', 'session']);
    expect(options(pipeline[0]!, 'Period').map((o) => o[0])).toEqual(['week', 'day', 'session']);
  });

  it('Totals\' Day, Week and Month are in the chart\'s own card, not in the header', () => {
    expect(ledger[0]).not.toMatch(/>Day<|>Week<|>Month</);
    const series = [{ bucket: '2026-10-26', tokens: 4.9e6, cost: 1.34, byModel: { 'claude-opus-5-5': 4.9e6 } }];
    const chart = renderToStaticMarkup(createElement(Chart, { series, unit: 'week', onUnit: () => {}, total: { tokens: 4.9e6, cost: 1.34, costPartial: false } }));
    expect(chart).toMatch(/<div class="chead"><h2>Tokens per week, by model.*<\/h2><span class="seg" role="group" aria-label="Group by"><button type="button" aria-pressed="false">Day<\/button><button type="button" aria-pressed="true">Week<\/button><button type="button" aria-pressed="false">Month<\/button>/);
  });

  it('Reports\' project and period are in the header; the New analysis card keeps the model', () => {
    const [patterns, analysis] = reports;
    const card = /<section class="card" aria-label="New analysis">.*?<\/section>/s.exec(analysis!)![0];
    expect(card).toContain('<label>Model');
    expect(card).not.toMatch(/<label>Project|<label>Period|aria-label="Project"|aria-label="Period"/);
    expect(slots(analysis!)).toEqual(slots(patterns!));
  });

  it('a page with no views has the title and its line and no second row; one with views always has all its slots, even with nothing in them', () => {
    expect(renderToStaticMarkup(createElement(PageHeader, { title: 'Live', sub: 'x' }))).not.toContain('ph-2');
    expect(slots(renderToStaticMarkup(createElement(PageHeader, { title: 'Ledger', sub: 'x', views: createElement('i') })))).toEqual(['title', 'sub', 'views', 'period']);
  });
});

describe('the choice carried across views', () => {
  it('Totals -> Trends -> Totals brings "All projects" back; a project picked on the way is kept instead', () => {
    let c = FIRST;
    expect(shown(c, false, PROJECTS)).toBe(''); // Totals
    expect(shown(c, true, PROJECTS)).toBe('mobile-app'); // Trends: no All, the first project
    expect(shown(c, false, PROJECTS)).toBe(''); // Totals again
    c = choose(c, 'field-notes'); // a pick on Trends
    expect(shown(c, true, PROJECTS)).toBe('field-notes');
    expect(shown(c, false, PROJECTS)).toBe('field-notes'); // it is the choice now, on Totals too
    c = choose(c, ''); // All, on Totals
    expect(shown(c, false, PROJECTS)).toBe('');
    expect(shown(c, true, PROJECTS)).toBe('field-notes'); // and the last single project is still there for Trends
  });

  it('a project the list does not hold gives way to the first one, once the list has loaded', () => {
    expect(shown({ all: false, single: 'gone' }, true, PROJECTS)).toBe('mobile-app');
    expect(shown({ all: false, single: 'gone' }, true, undefined)).toBe('gone'); // not loaded yet: the URL's project is trusted
    expect(shown(FIRST, true, [])).toBe(''); // no project at all
  });
});

describe('a project picked once is the one every view reads (#128, was #101)', () => {
  // No page draws a picker now, so the pick shows where each page says what it is reading: the loading line names the project. Patterns and Reports name none in their markup; top-bar-wiring.spec.ts reads their requests.
  const picked: Choice = { all: false, single: 'docs-site' };
  const reading = (el: ReturnType<typeof createElement>, c: Choice) => [...page(el, c).matchAll(/Reading [^<]*…/g)].map((m) => m[0]);

  it('Totals, Trends and Worth read the picked project, and the Pipeline too', () => {
    expect(reading(createElement(Ledger), picked)).toEqual(['Reading the last 7 days for docs-site…', 'Reading the last 12 weeks for docs-site…', expect.stringMatching(/^Reading the PRs merged in .* for docs-site…$/)]);
    expect(reading(createElement(Pipeline, { now: 0 }), picked)).toEqual(['Reading who delegated to whom in docs-site…']);
  });

  it('the same pages with no pick read the first project (Totals: all of them), so the pick above is what moved them', () => {
    expect(reading(createElement(Ledger), FIRST)).toEqual([expect.stringMatching(/^Reading the last 7 days/), 'Reading the last 12 weeks for mobile-app…', expect.stringMatching(/ for mobile-app…$/)]);
    expect(reading(createElement(Ledger), FIRST)[0]).not.toContain('docs-site');
    expect(reading(createElement(Pipeline, { now: 0 }), FIRST)).toEqual(['Reading who delegated to whom in mobile-app…']);
  });
});

describe('the choice in the URL hash', () => {
  it('survives a reload: what choiceQuery writes, readChoice reads back', () => {
    for (const c of [FIRST, { all: false, single: 'docs-site' }, { all: true, single: 'docs-site' }, { all: false, single: 'a b&c=d?e' }]) {
      expect(readChoice(`#/ledger${choiceQuery(c)}`)).toEqual(c);
    }
  });

  it('the first choice leaves the route plain; a hash with no query, or none at all, is that first choice', () => {
    expect(choiceQuery(FIRST)).toBe('');
    expect(readChoice('#/ledger')).toEqual(FIRST);
    expect(readChoice('')).toEqual(FIRST);
    expect(choiceQuery({ all: false, single: 'docs-site' })).toBe('?project=docs-site');
    expect(choiceQuery({ all: true, single: 'docs-site' })).toBe('?project=docs-site&all=1');
  });
});

describe('the session a Live link names (the Factory board, #32)', () => {
  it('is read out of the hash, with the project beside it still read as the choice', () => {
    const hash = '#/live?session=3f9a1c77-aaaa&project=my%20app%2Fv2';
    expect(readSession(hash)).toBe('3f9a1c77-aaaa');
    expect(readChoice(hash)).toEqual({ all: false, single: 'my app/v2' }); // following the link does not lose the project the Factory page was on
  });

  it('a hash that names none, or an empty one, names no session', () => {
    for (const h of ['', '#/live', '#/live?project=docs-site', '#/factory?session=', '#/']) expect(readSession(h), h).toBeNull();
  });
});

// #106: Factory's hash also carries the milestone and the view, and the issue page its issue; the App writes the project choice into the hash without dropping them.
import { factoryHash, hashWith, readFactory, readIssue, routedHash, withChoice } from '../src/project-choice.ts';
describe('the hash beyond the project (#106)', () => {
  const MAP = '#/factory?project=mobile-app&milestone=v2.3+Offline&view=map';
  it('Factory\'s view and milestone are read from the hash, and the Board is the default', () => {
    expect(readFactory(MAP)).toEqual({ view: 'map', milestone: 'v2.3 Offline' });
    expect(readFactory('#/factory?project=mobile-app')).toEqual({ view: 'board' });
    expect(readFactory('#/factory?view=board&milestone=')).toEqual({ view: 'board' });
  });

  it('they survive the App writing the project choice back (a reload, or a pick of the same project), and a pick of another project keeps them for Factory to clear', () => {
    expect(withChoice(MAP, readChoice(MAP))).toBe(MAP);
    expect(withChoice(MAP, { all: false, single: 'docs-site' })).toBe('#/factory?project=docs-site&milestone=v2.3+Offline&view=map');
    expect(withChoice('#/factory', FIRST)).toBe('#/factory');
    expect(withChoice('#/ledger?project=docs-site&all=1', { all: true, single: 'docs-site' })).toBe('#/ledger?project=docs-site&all=1');
  });

  it('Factory writes its own two back and removes them when they go back to the default', () => {
    expect(hashWith('#/factory?project=a', { view: 'map', milestone: 'v1' })).toBe('#/factory?project=a&view=map&milestone=v1');
    expect(hashWith(MAP, { view: undefined })).toBe('#/factory?project=mobile-app&milestone=v2.3+Offline');
    expect(hashWith('#/factory?view=map', { view: undefined })).toBe('#/factory');
  });

  it('the issue page\'s issue is read from the hash: a positive whole number, else none', () => {
    expect(readIssue('#/issue?project=mobile-app&issue=409')).toBe(409);
    for (const bad of ['#/issue?project=a', '#/issue?issue=0', '#/issue?issue=4.5', '#/issue?issue=abc', '#/issue?issue=-3']) expect(readIssue(bad)).toBeNull();
  });
});

// The two writes back to the hash the components make in an effect, as the pure functions they call: an effect is not run by the markup tests, so these hold what they write.
describe('what the App and Factory write back into the hash (#106)', () => {
  const MAP = '#/factory?project=mobile-app&milestone=v2.3+Offline&view=map';
  it('the App writes the project choice into a route\'s hash and keeps the rest of its query; a hash that is no route is left as it is', () => {
    expect(routedHash(MAP, true, { all: false, single: 'docs-site' })).toBe('#/factory?project=docs-site&milestone=v2.3+Offline&view=map');
    expect(routedHash('#/issue?issue=409', true, { all: false, single: 'mobile-app' })).toBe('#/issue?issue=409&project=mobile-app');
    expect(routedHash('#/live?session=s-1&project=a', false, { all: false, single: 'b' })).toBe('#/live?session=s-1&project=a');
  });

  it('Factory writes the Map and the milestone picked for the project they were picked in, and takes both out for the Board and for another project', () => {
    const picked = { project: 'mobile-app', milestone: 'v2.3 Offline' };
    expect(factoryHash('#/factory?project=mobile-app', 'map', picked, 'mobile-app')).toBe('#/factory?project=mobile-app&view=map&milestone=v2.3+Offline');
    expect(factoryHash(MAP, 'board', undefined, 'mobile-app')).toBe('#/factory?project=mobile-app');
    expect(factoryHash('#/factory?project=docs-site&view=map&milestone=v2.3+Offline', 'map', picked, 'docs-site')).toBe('#/factory?project=docs-site&view=map'); // picked in another project
  });
});

// #128: the picker is in the top bar. What it shows on each page, how its list is ordered, and the choice kept in the browser, all pure.
import { adoptChoice, askCards, groupProjects, loadChoice, openBoard, parseChoice, pickAction, pickerOf, saveChoice, serializeChoice } from '../src/project-choice.ts';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m } as unknown as Storage & { m: Map<string, string> };
};
const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } } as unknown as Storage;

describe('the choice kept in the browser (#128)', () => {
  it('a valid choice round-trips', () => {
    for (const c of [FIRST, { all: false, single: 'docs-site' }, { all: true, single: 'docs-site' }, { all: false, single: 'a b&c' }]) expect(parseChoice(serializeChoice(c))).toEqual(c);
  });
  it('null, garbage and the wrong shape give the first choice', () => {
    for (const bad of [null, undefined, '', 'nope', '[]', 'null', '42', '"x"', '{"all":"yes","single":"a"}', '{"all":true,"single":4}', '{"all":true}', '{"all":false,"single":""}']) expect(parseChoice(bad), String(bad)).toEqual(FIRST);
  });
  it('is stored under orb.project, and loaded back', () => {
    const s = store();
    saveChoice({ all: false, single: 'docs-site' }, s);
    expect(s.m.get('orb.project')).toBe('{"all":false,"single":"docs-site"}');
    expect(loadChoice(s)).toEqual({ all: false, single: 'docs-site' });
    expect(loadChoice(store())).toEqual(FIRST); // a missing key
  });
  it('a storage that throws on read or write gives the first choice and no error', () => {
    expect(loadChoice(throwing)).toEqual(FIRST);
    expect(() => saveChoice({ all: false, single: 'a' }, throwing)).not.toThrow();
    expect(loadChoice(undefined)).toEqual(FIRST);
  });
  it('a hash that names a project wins over the one held; a hash with none keeps it, whether it has a query or not', () => {
    const held = { all: false, single: 'docs-site' };
    expect(adoptChoice('#/factory?project=mobile-app', held)).toEqual({ all: false, single: 'mobile-app' });
    expect(adoptChoice('#/factory?project=x', held)).toEqual({ all: false, single: 'x' });
    expect(adoptChoice('#/ledger?project=x&all=1', held)).toEqual({ all: true, single: 'x' });
    for (const h of ['', '#/factory', '#/live', '#/factory?view=map', '#/issue?issue=4', '#/factory?milestone=v1&view=map', '#/ledger?all=1']) expect(adoptChoice(h, held), h).toEqual(held);
  });
});

describe('what the top bar picker shows on each page (#128)', () => {
  const one: Choice = { all: false, single: 'docs-site' };
  it('Home and Live read every project, and a pick opens that project\'s board', () => {
    for (const view of ['home', 'live'] as const) for (const c of [FIRST, one]) expect(pickerOf(view, false, c, PROJECTS), view).toEqual({ value: '', all: true, opens: true });
  });
  it('the issue page reads its project, offers no "All projects", and a pick opens the board', () => {
    expect(pickerOf('issue', false, one, PROJECTS)).toEqual({ value: 'docs-site', all: false, opens: true });
    expect(pickerOf('issue', false, FIRST, PROJECTS)).toEqual({ value: 'mobile-app', all: false, opens: true });
  });
  it('Ledger on Totals offers "All projects": empty when the choice is all, else the single one; a pick sets the choice', () => {
    expect(pickerOf('ledger', true, FIRST, PROJECTS)).toEqual({ value: '', all: true, opens: false });
    expect(pickerOf('ledger', true, one, PROJECTS)).toEqual({ value: 'docs-site', all: true, opens: false });
  });
  it('Ledger on Trends and Worth, Pipeline, Factory and Analysis read one project, never "All projects", and a pick sets the choice', () => {
    for (const view of ['ledger', 'pipeline', 'factory', 'analysis'] as const) {
      expect(pickerOf(view, false, FIRST, PROJECTS), view).toEqual({ value: 'mobile-app', all: false, opens: false });
      expect(pickerOf(view, false, one, PROJECTS), view).toEqual({ value: 'docs-site', all: false, opens: false });
    }
  });
  it('a project the list no longer holds gives way to the first one', () => {
    expect(pickerOf('factory', false, { all: false, single: 'gone' }, PROJECTS).value).toBe('mobile-app');
    expect(pickerOf('factory', false, { all: false, single: 'gone' }, undefined).value).toBe('gone');
  });
  it('the board a pick opens holds a name with a space and an & whole', () => {
    const name = 'my app & more=1?';
    expect(openBoard(name)).toMatch(/^#\/factory\?/);
    expect(readChoice(openBoard(name))).toEqual({ all: false, single: name });
  });
});

describe('the picker\'s list (#128)', () => {
  it('with Home\'s cards known: the cards in Home\'s order, then the others by name; a card the list does not hold is left out', () => {
    expect(groupProjects(['mobile-app', 'docs-site', 'field-notes', 'checkout-api'], ['field-notes', 'ghost', 'mobile-app'], 'mobile-app')).toEqual([
      { label: 'With a card on Home', names: ['field-notes', 'mobile-app'] },
      { label: 'Other projects, by name', names: ['checkout-api', 'docs-site'] },
    ]);
  });
  it('an empty group is not drawn', () => {
    expect(groupProjects(['a', 'b'], ['b', 'a'], 'a')).toEqual([{ label: 'With a card on Home', names: ['b', 'a'] }]);
    expect(groupProjects(['a', 'b'], [], 'a')).toEqual([{ label: 'Other projects, by name', names: ['a', 'b'] }]);
  });
  it('with the cards unknown: one flat list, by name', () => {
    expect(groupProjects(['mobile-app', 'docs-site', 'field-notes'], undefined, 'docs-site')).toEqual([{ names: ['docs-site', 'field-notes', 'mobile-app'] }]);
  });
  it('the current value is always an option, before the list loads and when the list lacks it', () => {
    expect(groupProjects(undefined, undefined, 'docs-site')).toEqual([{ names: ['docs-site'] }]);
    expect(groupProjects(undefined, undefined, '')).toEqual([]);
    expect(groupProjects(['a'], undefined, 'z').flatMap((g) => g.names)).toContain('z');
  });
});

// F1, F3, F4 of #128's review: what a pick does, whether the card names are asked for, and the hash adopted, as the pure functions App runs.
describe('what a pick does (#128)', () => {
  const at = (view: Parameters<typeof pickerOf>[0], canAll = false) => pickerOf(view, canAll, FIRST, PROJECTS);
  it('on Home, Live and the issue page a pick of a project opens that project\'s board, and does not set the choice', () => {
    for (const view of ['home', 'live', 'issue'] as const) expect(pickAction(at(view), 'docs-site'), view).toEqual({ open: openBoard('docs-site') });
  });
  it('"All projects" picked where it is already shown (Home, Live) does nothing; the issue page never offers it', () => {
    for (const view of ['home', 'live', 'issue'] as const) expect(pickAction(at(view), ''), view).toBeUndefined();
  });
  it('on every other page a pick sets the choice, "All projects" included', () => {
    for (const [view, canAll] of [['ledger', true], ['ledger', false], ['pipeline', false], ['factory', false], ['analysis', false]] as const) {
      expect(pickAction(at(view, canAll), 'docs-site'), view).toEqual({ set: 'docs-site' });
      expect(pickAction(at(view, canAll), ''), view).toEqual({ set: '' });
    }
  });
});

describe('when the App asks for the card names (#128)', () => {
  it('off Home while they are unknown, whatever the page was when it started', () => {
    for (const view of ['live', 'ledger', 'pipeline', 'factory', 'analysis', 'issue'] as const) expect(askCards(view, undefined), view).toBe(true);
  });
  it('never on Home (Home reports its own), and never again once they are known', () => {
    expect(askCards('home', undefined)).toBe(false);
    for (const view of ['home', 'live', 'factory'] as const) expect(askCards(view, ['a']), view).toBe(false);
    expect(askCards('factory', [])).toBe(false); // no card at all is an answer too
  });
});
