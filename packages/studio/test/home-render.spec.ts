import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeError, HomeView, type HomeData, type HomeProject, type HomeRow } from '../src/Home.tsx';
import { homeSentence, waitsOn } from '../src/home-view.ts';
import type { Agent, Session } from '../src/Live.tsx';

// Home (v0.5 slice 3, #107; design/home-issue.html, the Home board): a card per project with a session in the past 30 days, the rows in flight worst first, and one sentence counted from them.
// The studio has no DOM library, so the page is rendered to markup; the projects and issues are the mockup's, invented.
const plain = (html: string) => html.replace(/<\/?(b|code)>/g, '').replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const MIN = 60_000;
const DAY = 86_400_000;
const NOW = Date.parse('2026-11-10T12:00:00Z');

const row = (number: number, over: Partial<HomeRow> = {}): HomeRow => ({
  number, title: `Issue ${number}`, milestone: 'v2.3 Offline', outside: false, stage: 'building', pr: null, ready: null, reason: null, sessions: [], sessionCount: 0, shares: [], ...over,
});
const sess = (id: string) => ({ id, at: NOW - 5 * MIN });
const project = (name: string, over: Partial<HomeProject> = {}): HomeProject => ({
  name, last: NOW - MIN, milestone: 'v1.1 Export', content: 'full', counts: { merged: 0, flight: 0, queued: 0, outside: 0 }, rows: [], readAt: NOW - 2 * MIN,
  notOnIssue: { count: 0, sessions: [] }, month: '2026-11', goal: null, spent: 0, costPartial: false, ...over,
});
const MOBILE = project('mobile-app', {
  milestone: 'v2.3 Offline', counts: { merged: 1, flight: 5, queued: 2, outside: 1 }, goal: 2500, spent: 1870, readAt: NOW - 2 * MIN,
  notOnIssue: { count: 4, sessions: [{ id: 's-main', branch: 'main', at: NOW - 3 * MIN }, { id: 's-old', branch: 'chore/deps', at: NOW - 9 * DAY }] },
  rows: [
    row(412, { stage: 'ready', pr: { number: 418, head: 'fix/412', merged: false }, ready: true, sessions: [], shares: [{ issue: 407, together: true }, { issue: 409, together: true }] }),
    row(398, { stage: 'reviewing', outside: true, milestone: 'v2.2.1', pr: { number: 411, head: 'fix/398', merged: false }, ready: false, reason: 'No findings reported yet', sessions: [sess('s-398')], sessionCount: 1, shares: [{ issue: 409, together: false }] }),
    row(407, { stage: 'gate', pr: { number: 414, head: 'fix/407', merged: false }, ready: false, reason: 'UNSTABLE: a check is not passing', budget: { usd: 96, budget: 80, mark: 'at100', partial: false }, shares: [{ issue: 412, together: true }] }),
    row(411, { stage: 'reviewing', pr: { number: 420, head: 'fix/411', merged: false }, ready: false, reason: '1 finding open: 1 major', openFindings: true }),
    row(409, { stage: 'fixing', pr: { number: 416, head: 'fix/409', merged: false }, ready: false, reason: '2 findings open: 1 major, 1 minor', openFindings: true, sessions: [sess('s-409')], sessionCount: 1, shares: [{ issue: 398, together: false }, { issue: 412, together: true }] }),
    row(415, { stage: 'building', branch: 'fix/415-sync-dialog', sessions: [sess('s-415')], sessionCount: 1 }),
  ],
});
const FIELD = project('field-notes', { counts: { merged: 1, flight: 1, queued: 3, outside: 0 }, month: '2026-11', spent: 412, rows: [row(86, { milestone: 'v1.1 Export', pr: { number: 91, head: 'feat/86', merged: false }, sessions: [sess('s-86')], sessionCount: 1 })] });
const BILLING = project('billing-db', { milestone: 'v0.9 Invoices', counts: { merged: 2, flight: 0, queued: 4, outside: 0 }, readAt: NOW - 2 * DAY, goal: 300, spent: 96 });
const DATA: HomeData = { projects: [MOBILE, FIELD, BILLING], rest: [{ name: 'docs-site', last: Date.parse('2026-10-03T12:00:00Z') }, { name: 'infra-scripts', last: Date.parse('2026-09-21T12:00:00Z') }] };

const agent = (id: string, over: Partial<Agent> = {}): Agent => ({ id, type: id, depth: 1, state: 'working', startedAt: NOW - 30 * MIN, lastTs: NOW - MIN, tasks: [], tokens: 0, cost: 0, skills: [], calls: 0, failed: 0, ...over });
const live = (id: string, projectName: string, agents: Agent[], over: Partial<Session> = {}): Session => ({ id, project: projectName, host: 'mbp', startedAt: NOW - 30 * MIN, lastTs: NOW - MIN, tokens: 0, cost: 0, costPartial: false, agents, ...over });
const SESSIONS: Session[] = [
  live('s-415', 'mobile-app', [agent('implementer', { model: 'claude-sonnet-5-5', state: 'stalled', lastTs: NOW - 22 * MIN, tool: { name: 'Bash', id: 't1', since: NOW - 22 * MIN, waiting: false } })]),
  live('s-409', 'mobile-app', [agent('fixer', { model: 'claude-sonnet-5-5', state: 'waiting', waitingFor: 'permission', tool: { name: 'Bash', id: 't2', since: NOW - 2 * MIN, waiting: true } })]),
  live('s-398', 'mobile-app', [agent('reviewer', { model: 'claude-opus-5-5' })]),
  live('s-main', 'mobile-app', [agent('main', { model: 'claude-opus-5-5', depth: 0, state: 'waiting', waitingFor: 'prompt' })]),
  live('s-86', 'field-notes', [agent('implementer', { model: 'claude-sonnet-5-5' })]),
  live('s-403', 'mobile-app', [agent('main')], { endedAt: NOW - 3 * MIN }), // ended: not running
];

let error: ReturnType<typeof vi.spyOn>, warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  expect(error).not.toHaveBeenCalled();
  expect(warn).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});
const homeError = (message: string) => renderToStaticMarkup(createElement(HomeError, { message }));
const page = (data: HomeData = DATA, sessions: Session[] = SESSIONS) => renderToStaticMarkup(createElement(HomeView, { data, sessions, now: NOW }));
const card = (html: string, name: string) => html.split('<section class="card board home-card"').slice(1).find((c) => c.includes(`aria-label="${name}"`))!;
const rowsOf = (html: string) => html.split('<div class="brow hm-row" data-issue="').slice(1).map((r) => plain(r.split('</section>')[0]!.split('<div class="hm-also">')[0]!.split('<div class="hm-foot">')[0]!.replace(/^\d+">/, '')));

describe('the sentence on top, counted from the rows and the stream', () => {
  const sentence = (data: HomeData, sessions: Session[]) => plain(page(data, sessions).match(/<section class="card said".*?<\/section>/s)![0]);

  it('says how many sessions run and where, and how many things wait on you: every row that is not just working or idle, and a session on no issue that is stalled or waits for you', () => {
    // 415 stalled, 409 waits for your OK, 411 open findings, 407 over budget, 412 ready, and the session on main waiting for its next prompt; 398 is only working
    expect(sentence(DATA, SESSIONS)).toBe('5 sessions are running, 4 on mobile-app and 1 on field-notes. 6 things wait on you. Counted from the rows below. No model writes this.');
  });

  it("the mockup's own case reads five: a stalled one, open findings with an agent editing, over budget, a ready PR and a session on main waiting for its next prompt", () => {
    const rows = ['415', '409', '407', '412', '398'].map((n) => MOBILE.rows.find((r) => r.number === Number(n))!);
    const data = { projects: [{ ...MOBILE, rows }, FIELD], rest: [] };
    const sessions = SESSIONS.map((x) => (x.id === 's-409' ? live('s-409', 'mobile-app', [agent('fixer', { model: 'claude-sonnet-5-5' })]) : x));
    expect(sentence(data, sessions)).toBe('5 sessions are running, 4 on mobile-app and 1 on field-notes. 5 things wait on you. Counted from the rows below. No model writes this.');
  });

  it('counts the rows and the sessions on no issue the server names, and not a stalled agent of a session that is on no row and is not named', () => {
    const ghost = live('s-ghost', 'field-notes', [agent('implementer', { state: 'stalled', lastTs: NOW - 40 * MIN })]);
    expect(sentence(DATA, [...SESSIONS, ghost])).toBe('6 sessions are running, 4 on mobile-app and 2 on field-notes. 6 things wait on you. Counted from the rows below. No model writes this.');
  });

  it('one session and nothing waiting; and no session at all', () => {
    const one = { projects: [FIELD], rest: [] };
    expect(sentence(one, [SESSIONS[4]!])).toBe('1 session is running, on field-notes. Nothing waits on you. Counted from the rows below. No model writes this.');
    expect(homeSentence(one.projects, [])).toEqual(['No session is running. ', 'Nothing waits on you.']);
  });

  it('one thing waits, said in the singular', () => {
    expect(homeSentence([{ ...MOBILE, rows: [MOBILE.rows[5]!] }], [SESSIONS[0]!])).toEqual([{ b: '1 session is running' }, ', on mobile-app. 1 thing waits on you.']);
  });
});

describe('a project card', () => {
  it('names the project and its milestone, with the bar and its legend counted from the server\'s counts', () => {
    const c = card(page(), 'mobile-app');
    expect(plain(c.match(/<h2.*?<\/h2>/s)![0])).toBe('mobile-app v2.3 Offline');
    expect(plain(c.match(/<span class="asof[^"]*">.*?<\/span>/s)![0])).toBe('GitHub data 2 min old');
    expect([...c.matchAll(/<i class="(m|f|q)"/g)].map((m) => m[1]).join('')).toBe('mfffffqq'); // 1 merged, 5 in flight, 2 queued
    expect(plain(c.match(/<div class="hm-legend">.*?<\/div><\/div>/s)![0])).toBe('1 of 8 merged 5 in flight 2 queued 1 more in flight outside it');
  });

  it('rows are worst first, as the mockup orders them: stalled, waits on you, open findings, over budget, ready, working', () => {
    const c = card(page(), 'mobile-app');
    expect([...c.matchAll(/<span class="state (\w+)">([^<]*)<\/span>/g)].map((m) => m[2])).toEqual(['Stalled', 'Waits on you', 'Open findings', 'Over budget', 'Ready', 'Working']);
    expect([...c.matchAll(/data-issue="(\d+)"/g)].map((m) => Number(m[1]))).toEqual([415, 409, 411, 407, 412, 398]);
  });

  it('each row: its issue and title, its PR or that it is outside the milestone, the files it shares, its stage, who is on it and what it is doing, and its state', () => {
    const rows = rowsOf(card(page(), 'mobile-app'));
    expect(rows).toEqual([
      '#415 Issue 415 fix/415-sync-dialog Building Now implementer · Sonnet Bash, no answer Stalled',
      '#409 Issue 409 PR #416 Same files as #398 and #412 Fixing Now fixer · Sonnet Needs your OK to run Bash · 2 findings open: 1 major, 1 minor Waits on you',
      '#411 Issue 411 PR #420 Reviewing Now No session is on it. 1 finding open: 1 major Open findings',
      '#407 Issue 407 PR #414 Same files as #412 Gate Now No session is on it. UNSTABLE: a check is not passing · $96.00 of $80.00 Over budget',
      '#412 Issue 412 PR #418 Same files as #407 and #409 Ready Now No session is on it. Ready for your ok. Ready',
      '#398 Issue 398 PR #411 · outside this milestone, v2.2.1 Same files as #409 Reviewing Now reviewer · Opus Thinking… · No findings reported yet Working',
    ]);
  });

  it('a shared file is amber for the partner that is in flight together with the row, and plain for one that is not', () => {
    const c = card(page(), 'mobile-app');
    expect(c).toContain('<span class="hm-with">Same files as <span>#398</span> and <span class="together">#412</span></span>');
    expect(c).toContain('<span class="hm-with">Same files as <span>#409</span></span>');
    expect(c).toContain('<span class="hm-with">Same files as <span class="together">#407</span> and <span class="together">#409</span></span>');
  });

  it("a stalled row's track is red, and says stalled; another row's is not", () => {
    const rows = card(page(), 'mobile-app').split('<div class="brow hm-row"').slice(1);
    expect(rows[0]).toContain('<span class="trk bad" role="img" aria-label="Stage 2 of 7: Building, stalled">');
    expect(rows[1]).toContain('<span class="trk" role="img" aria-label="Stage 4 of 7: Fixing">');
  });

  it('an agent that waits for the next prompt is not Working, and one between steps is not either', () => {
    const wait = (over: Partial<Agent>) => [live('s-415', 'mobile-app', [agent('implementer', { model: 'claude-sonnet-5-5', state: 'waiting', ...over })])];
    const data = { projects: [project('mobile-app', { rows: [row(415, { sessions: [sess('s-415')], sessionCount: 1 })] })], rest: [] };
    const state = (sessions: Session[]) => card(page(data, sessions), 'mobile-app').match(/<span class="state (\w+)">([^<]*)<\/span>/)!.slice(1);
    expect(state(wait({ waitingFor: 'prompt' }))).toEqual(['waiting', 'Waits on you']);
    expect(state(wait({}))).toEqual(['done', 'Idle']);
    expect(state([live('s-415', 'mobile-app', [agent('implementer')])])).toEqual(['working', 'Working']);
  });

  it("a delegating agent is not described by another session's agents: the agents of two sessions are both called main", () => {
    const delegating = (id: string, kids: Agent[], project = 'mobile-app') => live(id, project, [agent('main', { id: 'main', depth: 0, tool: { name: 'Task', id: `t-${id}`, since: NOW - MIN, waiting: false } }), ...kids]);
    const kid = (id: string) => agent(id, { parent: 'main' });
    const data = { projects: [project('mobile-app', { rows: [row(415, { sessions: [sess('s-415')], sessionCount: 1 })] })], rest: [] };
    const sessions = [delegating('s-415', [agent('done-kid', { parent: 'main', state: 'done' })]), delegating('s-other', [kid('a'), kid('b'), kid('c')])];
    const c = card(page(data, sessions), 'mobile-app');
    expect(plain(c)).toContain('Dispatching an agent');
    expect(plain(c)).not.toContain('Waiting on the');
  });

  it('a row links to its issue\'s page, with the project', () => {
    expect(card(page(), 'mobile-app')).toContain('<a class="open" href="#/issue?project=mobile-app&amp;issue=409" aria-label="Issue #409: open its page">');
  });

  it('one line for the queued issues and one for the merged, counts only', () => {
    const lines = [...card(page(), 'mobile-app').matchAll(/<div class="hm-also">(.*?)<\/div>/gs)].map((m) => plain(m[1]!));
    expect(lines).toContain('Queued 2 issues');
    expect(lines).toContain('Merged 1 issue');
  });

  it('Not on an issue names the running sessions by agent and branch and the ended ones by branch and day, then how many more of the past 30 days', () => {
    const lines = [...card(page(), 'mobile-app').matchAll(/<div class="hm-also">(.*?)<\/div>/gs)].map((m) => plain(m[1]!));
    expect(lines).toContain('Not on an issue main · Opus on main, waiting for your next prompt on chore/deps, 1 Nov 2 more in the past 30 days');
  });

  it('with no session running, Not on an issue still gives the branches, and a session of another year says the year', () => {
    const none = project('scratch', { notOnIssue: { count: 3, sessions: [{ id: 'a', branch: 'main', at: NOW - 20 * MIN }, { id: 'b', branch: null, at: Date.parse('2025-12-30T12:00:00Z') }] } });
    const line = card(page({ projects: [none], rest: [] }, []), 'scratch').match(/<div class="hm-also"><b>Not on an issue.*?<\/div>/s)![0];
    expect(plain(line)).toBe('Not on an issue on main, 20m ago on no branch, 30 Dec 2025 1 more in the past 30 days');
    expect(line.match(/<code>[^<]*<\/code>/g)).toEqual(['<code>main</code>']); // a branch is code; "no branch" is words, not a branch named "no branch"
  });

  it('this month against the goal, or no goal set', () => {
    expect(plain(card(page(), 'mobile-app').match(/<span class="hm-spend"><span>.*?<\/span>/s)![0])).toBe('This month $1870.00 of $2500.00 goal');
    expect(plain(card(page(), 'field-notes').match(/<span class="hm-spend"><span>.*?<\/span>/s)![0])).toBe('This month $412.00, no goal set');
  });

  it('links to the milestone\'s Map and its board, with the project and the milestone', () => {
    const c = card(page(), 'mobile-app');
    expect(c).toContain('<a class="hm-lnk" href="#/factory?project=mobile-app&amp;view=map&amp;milestone=v2.3+Offline">Open the map</a>');
    expect(c).toContain('<a class="hm-lnk" href="#/factory?project=mobile-app&amp;milestone=v2.3+Offline">Open the board</a>');
  });
});

describe('what is missing, said in words', () => {
  it('a project with no running session says how old its GitHub data is, and one with a session running does not say so', () => {
    expect(plain(card(page(), 'billing-db').match(/<span class="asof[^"]*">.*?<\/span>/s)![0])).toBe('GitHub data 2 days old: no session runs here');
    expect(card(page(), 'billing-db')).toContain('<span class="asof stale">');
    expect(card(page(), 'field-notes')).toContain('<span class="asof">GitHub data 2 min old</span>');
  });

  it('a project with nothing read yet says so', () => {
    expect(plain(card(page({ projects: [project('x', { readAt: null })], rest: [] }, []), 'x').match(/<span class="asof[^"]*">.*?<\/span>/s)![0])).toBe('No GitHub data yet: no session runs here');
  });

  it('a project with nothing in flight says so', () => {
    expect(plain(card(page(), 'billing-db'))).toContain('Nothing is in flight.');
  });

  it('data a day old says days, and under a day says hours', () => {
    const age = (ms: number) => plain(card(page({ projects: [project('x', { readAt: NOW - ms })], rest: [] }, [live('s', 'x', [agent('a')])]), 'x').match(/<span class="asof[^"]*">.*?<\/span>/s)![0]);
    expect(age(23 * 60 * MIN)).toBe('GitHub data 23 h old');
    expect(age(24 * 60 * MIN)).toBe('GitHub data 1 day old');
    expect(age(3 * DAY + 5 * 60 * MIN)).toBe('GitHub data 3 days old');
  });

  it('the note on how old the data is is not part of the heading', () => {
    expect(plain(card(page(), 'billing-db').match(/<h2.*?<\/h2>/s)![0])).toBe('billing-db v0.9 Invoices');
  });

  it('a project with no milestone says so and lists its issues in flight, without a bar', () => {
    const none = project('scratch', { milestone: null, counts: { merged: 0, flight: 0, queued: 0, outside: 1 }, rows: [row(7, { outside: true, milestone: null, sessions: [sess('s-7')] })] });
    const c = card(page({ projects: [none], rest: [] }, [live('s-7', 'scratch', [agent('implementer')])]), 'scratch');
    expect(plain(c)).toContain('No milestone has open issues.');
    expect(rowsOf(card(page({ projects: [none], rest: [] }, []), 'scratch'))).toEqual(['#7 Issue 7 No PR · in flight Building Now No session is on it. Idle']);
    expect(c).not.toContain('hm-bar');
  });

  it('an excluded project says why it has no milestone and no titles, in Factory\'s words, and not that no milestone has open issues', () => {
    const { title: _t, ...bare } = row(86, { outside: true, milestone: undefined });
    const x = project('x', { milestone: null, content: 'excluded', counts: { merged: 0, flight: 0, queued: 0, outside: 1 }, rows: [bare] });
    const c = card(page({ projects: [x], rest: [] }, []), 'x');
    expect(plain(c)).toContain('This project is in excludeProjects, so the plugin sends no milestones: nothing to follow here but the issues a session is working on.');
    expect(plain(c)).not.toContain('No milestone has open issues');
    expect(rowsOf(c)[0]).toMatch(/^#86 No PR/);
  });

  it('a project whose Content is not on full says why its issues have no title', () => {
    const { title: _t, ...bare } = row(86);
    const off = project('x', { content: 'off', counts: { merged: 0, flight: 1, queued: 0, outside: 0 }, rows: [bare] });
    expect(plain(card(page({ projects: [off], rest: [] }, []), 'x'))).toContain('Issue titles show with Content on full.');
    expect(plain(card(page({ projects: [project('y', { rows: [row(86)] })], rest: [] }, []), 'y'))).not.toContain('Content on full');
  });

  it('the error is an alert', () => {
    // Home itself fetches; its error block is rendered by it, so the markup is read from the source of truth: the component with no data
    expect(homeError('The server answered 500.')).toContain('role="alert"');
  });
});

const waitsCard = (html: string) => html.match(/<section class="card hm-waits" aria-label="Waits on you">.*?<\/section>/s)?.[0];
const waitLines = (html: string) => (waitsCard(html) ?? '').split('<div class="wt-row">').slice(1).map((l) => plain(l));

describe('what waits on you, the list the sentence counts (#129)', () => {
  const list = (data: HomeData = DATA, sessions: Session[] = SESSIONS) => waitsOn(data.projects, sessions).map((w) => [w.project.name, w.key, 'row' in w ? w.row.number : w.session.id]);

  it('is the worst first by state, a loose session waiting for a prompt ranking as waits: stalled, waits, that session, open findings, over budget, ready; a working row and an idle one are not in it', () => {
    expect(list()).toEqual([
      ['mobile-app', 'stalled', 415], ['mobile-app', 'waits', 409], ['mobile-app', 'waits', 's-main'], ['mobile-app', 'findings', 411], ['mobile-app', 'over', 407], ['mobile-app', 'ready', 412],
    ]);
    const keys = list().map((w) => w[2]);
    expect(keys).not.toContain(398); // working
    const idle = project('field-notes', { rows: [row(86)] }); // no session on it
    expect(waitsOn([idle], [])).toEqual([]);
  });

  it('a stalled session on no issue ranks as stalled, ahead of a row that waits', () => {
    const ghost = live('s-main', 'mobile-app', [agent('main', { depth: 0, state: 'stalled', lastTs: NOW - 40 * MIN })]);
    const only = { ...MOBILE, rows: [MOBILE.rows[4]!] };
    expect(waitsOn([only], [SESSIONS[1]!, ghost]).map((w) => w.key)).toEqual(['stalled', 'waits']);
  });

  it('two of one rank are in project name order, ignoring case, then in the card\'s order', () => {
    const stalled = (name: string, ...numbers: number[]) => project(name, { rows: numbers.map((n) => row(n, { sessions: [sess(`s-${n}`)], sessionCount: 1 })) });
    const sessions = [1, 2, 3].map((n) => live(`s-${n}`, n === 1 ? 'Zeta' : 'alpha', [agent('implementer', { state: 'stalled', lastTs: NOW - 40 * MIN })]));
    expect(waitsOn([stalled('Zeta', 1), stalled('alpha', 2, 3)], sessions).map((w) => [w.project.name, 'row' in w ? w.row.number : 0])).toEqual([['alpha', 2], ['alpha', 3], ['Zeta', 1]]);
  });

  it("the sentence's number is the list's length, and follows a row that changes state", () => {
    const count = (data: HomeData, sessions: Session[]) => Number(plain(page(data, sessions).match(/<section class="card said".*?<\/section>/s)![0]).match(/(\d+) things? waits?/)![1]);
    expect(count(DATA, SESSIONS)).toBe(waitsOn(DATA.projects, SESSIONS).length);
    const calmer = SESSIONS.map((x) => (x.id === 's-415' ? live('s-415', 'mobile-app', [agent('implementer', { model: 'claude-sonnet-5-5' })]) : x)); // 415 stalled, now working
    expect(waitsOn(DATA.projects, calmer)).toHaveLength(5);
    expect(count(DATA, calmer)).toBe(5);
  });
});

describe('the Waits on you card (#129)', () => {
  it('has a line for each thing the sentence counts, worst first, each with its pill, project, link and why', () => {
    const lines = waitLines(page());
    expect(lines).toEqual([
      'Stalled mobile-app #415 Issue 415 Bash, no answer',
      'Waits on you mobile-app #409 Issue 409 Needs your OK to run Bash · 2 findings open: 1 major, 1 minor',
      'Waits on you mobile-app main · Opus on main Waiting for your next prompt',
      'Open findings mobile-app #411 Issue 411 No session is on it. 1 finding open: 1 major',
      'Over budget mobile-app #407 Issue 407 No session is on it. UNSTABLE: a check is not passing · $96.00 of $80.00',
      'Ready mobile-app #412 Issue 412 No session is on it. Ready for your ok.',
    ]);
    expect(plain(waitsCard(page())!.match(/<div class="hm-head">.*?<\/div>/s)![0])).toBe('Waits on you 6 things, the worst first');
  });

  it('a line is in the same pill as the card\'s row, links an issue to its page and a loose session to Live', () => {
    const html = waitsCard(page())!;
    expect(html).toContain('<span class="state stalled">Stalled</span>');
    expect(html).toContain('<span class="state ready">Ready</span>');
    expect(html).toContain('<a class="wt-open" href="#/issue?project=mobile-app&amp;issue=409" aria-label="mobile-app, #409 Issue 409: open its page">#409 Issue 409</a>');
    expect(html).toContain('<a class="wt-open" href="#/live?session=s-main&amp;project=mobile-app" aria-label="mobile-app, main · Opus on main">');
  });

  it('a link keeps its words together: one child holds them, so a flex link on a phone does not drop the space before the branch (F1)', () => {
    const link = waitsCard(page())!.match(/<a class="wt-open" href="#\/live[^>]*>(.*?)<\/a>/s)![1]!;
    expect(link).toBe('<span>main · Opus on <code>main</code></span>');
  });

  it("a link's name carries its project and the visible words, so two issues numbered alike in two projects read apart (F5)", () => {
    const data = { projects: [MOBILE, project('field-notes', { rows: [row(409, { title: 'Another', sessions: [sess('s-86')], sessionCount: 1, pr: { number: 3, head: 'x', merged: false }, ready: true })] })], rest: [] };
    const names = [...waitsCard(page(data))!.matchAll(/<a class="wt-open"[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]);
    expect(names).toContain('mobile-app, #409 Issue 409: open its page');
    expect(names).toContain('field-notes, #409 Another: open its page');
    expect(new Set(names).size).toBe(names.length);
    for (const w of ['#409 Issue 409', 'main · Opus on main']) expect(names.some((n) => n!.includes(w))).toBe(true); // the visible text is inside the name
  });

  it('says the number alone when the issue has no title, and "1 thing" for one', () => {
    const { title: _t, ...bare } = row(415, { sessions: [sess('s-415')], sessionCount: 1 });
    const data = { projects: [project('mobile-app', { rows: [bare] })], rest: [] };
    const html = page(data, [SESSIONS[0]!]);
    expect(waitsCard(html)).toContain('>#415</a>');
    expect(waitsCard(html)).toContain('aria-label="mobile-app, #415: open its page"');
    expect(plain(waitsCard(html)!.match(/<div class="hm-head">.*?<\/div>/s)![0])).toBe('Waits on you 1 thing, the worst first');
  });

  it('with nothing waiting no card is drawn and the sentence says so', () => {
    const calm = { projects: [FIELD], rest: [] };
    const html = page(calm, [SESSIONS[4]!]);
    expect(html).not.toContain('Waits on you');
    expect(html).not.toContain('hm-waits');
    expect(plain(html.match(/<section class="card said".*?<\/section>/s)![0])).toContain('Nothing waits on you.');
  });
});

describe('the fold of the projects with nothing in flight (#129)', () => {
  const rest30 = Array.from({ length: 30 }, (_, i) => ({ name: `p-${String(i).padStart(2, '0')}`, last: NOW - (i + 1) * DAY, milestone: 'v1.0', queued: i, readAt: NOW - DAY, spent: i, costPartial: false }));
  const fold = (html: string) => html.match(/<details class="card hm-quiet hm-rest">.*?<\/details>/s)![0];

  it('two cards and thirty lines draw two cards and one fold, each line to its board, and the summary counts them', () => {
    const html = page({ projects: [MOBILE, FIELD], rest: rest30 }, SESSIONS);
    expect(html.match(/<section class="card board home-card"/g)).toHaveLength(2);
    const f = fold(html);
    expect(plain(f.match(/<summary>.*?<\/summary>/s)![0])).toBe('30 more projects, with nothing in flight');
    expect(f.match(/<div class="hm-also">/g)).toHaveLength(30);
    expect(f).toContain('<a class="hm-lnk" href="#/factory?project=p-07&amp;milestone=v1.0" aria-label="Open the board: p-07">Open the board</a>'); // F5: no thirty links all named alike
    expect(html.endsWith('</details></div></div>')).toBe(true); // at the foot of the cards' column
    expect(html.lastIndexOf('hm-rest')).toBeGreaterThan(html.lastIndexOf('home-card'));
  });

  it('one more project is said in the singular', () => {
    expect(plain(fold(page({ projects: [FIELD], rest: [rest30[0]!] })).match(/<summary>.*?<\/summary>/s)![0])).toBe('1 more project, with nothing in flight');
  });

  it('a line: a milestone with its queued count, a project never read, one read with no milestone, and one with no session in 30 days, none saying None or $0 for a figure not sent', () => {
    const lines = fold(page({
      projects: [FIELD], rest: [
        { name: 'billing-db', last: NOW - 2 * DAY, milestone: 'v0.9 Invoices', queued: 4, readAt: NOW - DAY, spent: 96, costPartial: false },
        { name: 'scratch-7f3a', last: NOW - 3 * MIN, milestone: null, queued: 0, readAt: null, spent: 4.5, costPartial: true },
        { name: 'docs-site', last: NOW - 5 * DAY, milestone: null, queued: 0, readAt: NOW - DAY, spent: 0, costPartial: false },
        { name: 'infra-scripts', last: Date.parse('2026-09-21T12:00:00Z') },
        { name: 'old-site', last: Date.parse('2025-12-14T12:00:00Z') },
        { name: 'api-gateway', last: NOW - DAY, milestone: 'v4.2', queued: 2, readAt: NOW, spent: 12, costPartial: false },
      ],
    })).split('<div class="hm-also">').slice(1).map(plain);
    expect(lines).toEqual([
      'billing-db v0.9 Invoices, 4 queued last session 2 days ago $96.00 this month Open the board',
      'scratch-7f3a No GitHub data yet last session today ≥ $4.50 this month Open the board',
      'docs-site last session 5 days ago $0.00 this month Open the board',
      'infra-scripts last session on 21 Sep Open the board',
      'old-site last session on 14 Dec 2025 Open the board',
      'api-gateway v4.2, 2 queued last session yesterday $12.00 this month Open the board',
    ]);
    for (const l of lines) expect(l).not.toMatch(/None|NaN|undefined/);
    expect(lines[3]).not.toContain('$');
    expect(lines[3]).not.toMatch(/\d{4}/); // F6: this year's date has no year, last year's has it (the line after)
    expect(lines[4]).toContain('14 Dec 2025');
  });

  it('a line with no milestone or no figure still holds its cell, which the phone layout does not lay out (F7)', () => {
    const f = fold(page({ projects: [FIELD], rest: [{ name: 'infra-scripts', last: Date.parse('2026-09-21T12:00:00Z') }] }));
    expect(f).toContain('<b>infra-scripts</b><span></span><span>last session on 21 Sep</span><span></span><a');
  });

  it('with projects and no card, one line says nothing is in flight and no session runs, above the fold; with no project at all, the old empty state', () => {
    const html = page({ projects: [], rest: rest30 }, []);
    expect(html).not.toContain('home-card');
    expect(plain(html)).toContain('Nothing is in flight and no session is running.');
    expect(html.indexOf('Nothing is in flight and no session')).toBeLessThan(html.indexOf('hm-rest'));
    expect(plain(page({ projects: [], rest: [] }, []))).toContain('No session in the past 30 days.');
    expect(plain(page({ projects: [], rest: [] }, []))).not.toContain('Nothing is in flight and no session');
    expect(plain(page({ projects: [FIELD], rest: [] }))).not.toContain('Nothing is in flight and no session');
  });

  it('none, no fold', () => {
    expect(page({ ...DATA, rest: [] })).not.toContain('hm-rest');
  });
});
