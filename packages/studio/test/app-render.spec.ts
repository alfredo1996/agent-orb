import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.tsx';
import { ProjectSelect } from '../src/kit.tsx';
import { groupProjects, pickerOf } from '../src/project-choice.ts';

// The studio's frame, rendered to markup (#16): the top bar, its six views, the route in the hash. Effects do not run here, so the stream has not spoken: the empty states are what shows.
const read = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
const at = (hash: string) => {
  vi.stubGlobal('location', { hash, host: '127.0.0.1:4040' });
  return renderToStaticMarkup(createElement(App));
};

let error: ReturnType<typeof vi.spyOn>, warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  expect(error).not.toHaveBeenCalled();
  expect(warn).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the studio frame', () => {
  it('the top bar links the six views in order and the brand', () => {
    const html = at('');
    expect(html).toContain('<div class="brand"><span class="orb" aria-hidden="true"></span>agent-orb</div>');
    expect([...html.matchAll(/<a href="([^"]*)"/g)].map((m) => m[1])).toEqual(['#/', '#/live', '#/ledger', '#/pipeline', '#/factory', '#/analysis']);
    expect(read(html.match(/<nav.*<\/nav>/s)![0])).toBe('Home Live Ledger Pipeline Factory Analysis');
  });

  it.each([
    ['', 'Home', 'home'], ['#/', 'Home', 'home'], ['#/home', 'Home', 'home'], ['#/live', 'Live', 'live'], ['#/live?session=s-1&project=mobile-app', 'Live', 'live'], ['#/ledger', 'Ledger', 'ledger'], ['#/pipeline', 'Pipeline', 'pipeline'], ['#/factory', 'Factory', 'factory'], ['#/analysis', 'Analysis', 'patterns'],
  ])('at %j the current page is %s, and only it, and its view is the one drawn', (hash, name, main) => {
    const html = at(hash);
    const current = [...html.matchAll(/<a href="[^"]*" aria-current="page">(.*?)<\/a>/g)].map((m) => m[1]);
    expect(current).toEqual([name]);
    expect(html).toContain(`<main class="${main}"`);
  });

  it('an unknown hash falls back to Home; the query after ? does not change the view', () => {
    expect(at('#/nowhere')).toContain('aria-current="page">Home');
    expect(at('#/ledger?project=garden-app')).toContain('aria-current="page">Ledger');
  });

  it('the connection shows the host and is reconnecting before the stream opens', () => {
    const html = at('');
    expect(read(html)).toContain('Reconnecting… · 127.0.0.1:4040');
    expect(html).toContain('class="conn dropped"');
  });

  it('the menu button starts closed and controls the views', () => {
    const html = at('');
    expect(html).toContain('<button type="button" class="btn menu" aria-expanded="false" aria-controls="views">Menu</button>');
    expect(html).toContain('id="views"');
    expect(html).not.toContain('class="open"');
  });

  it('the Analysis route opens on Patterns, with Reports one tap away and not yet loaded', () => {
    const html = at('#/analysis');
    expect(html).toContain('<h1>Analysis</h1>');
    expect([...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(Patterns|Reports)</g)].map((m) => [m[2], m[1]])).toEqual([['Patterns', 'true'], ['Reports', 'false']]);
    expect(html).not.toContain('New analysis');
  });

  it('the Office is gone (#89): an old #/office link opens Home, as any unknown route does', () => {
    const html = at('#/office');
    expect([...html.matchAll(/<a href="[^"]*" aria-current="page">(.*?)<\/a>/g)].map((m) => m[1])).toEqual(['Home']);
    expect(html).toContain('<main class="home"');
    expect(read(html)).not.toContain('The floor is empty.');
  });
});

// #128: the project picker is in the top bar, once, on every route.
describe('the project picker in the top bar', () => {
  const selects = (html: string) => [...html.matchAll(/<select aria-label="Project"/g)].length;
  const bar = (html: string) => html.slice(html.indexOf('<header class="topbar"'), html.indexOf('</header>'));
  const options = (html: string) => [...bar(html).matchAll(/<option value="([^"]*)"( selected="")?>([^<]*)</g)].map((m) => [m[1], !!m[2], m[3]]);

  it.each(['', '#/live', '#/ledger', '#/pipeline', '#/factory', '#/analysis', '#/issue?project=mobile-app&issue=409'])('at %j there is exactly one, in the bar and in no page', (hash) => {
    const html = at(hash);
    expect(selects(html)).toBe(1);
    expect(selects(bar(html))).toBe(1);
    expect(html.slice(html.indexOf('<main'))).not.toContain('aria-label="Project"');
    expect(bar(html)).toMatch(/<label class="proj[^"]*"><span>Project<\/span><select aria-label="Project"/);
  });

  it('the picker sits after the brand and before the views', () => {
    const b = bar(at(''));
    expect(b.indexOf('class="brand"')).toBeLessThan(b.indexOf('aria-label="Project"'));
    expect(b.indexOf('aria-label="Project"')).toBeLessThan(b.indexOf('<nav'));
  });

  it.each(['', '#/live'])('at %j it reads "All projects", the first option, selected', (hash) => {
    expect(options(at(hash))[0]).toEqual(['', true, 'All projects']);
  });

  it('on Factory it names the URL\'s project and offers no "All projects"; on Ledger\'s Totals it offers it', () => {
    expect(options(at('#/factory?project=mobile-app'))).toEqual([['mobile-app', true, 'mobile-app']]);
    expect(bar(at('#/factory?project=mobile-app'))).not.toContain('All projects');
    expect(options(at('#/ledger'))[0]).toEqual(['', true, 'All projects']);
  });

  it('a link that holds all=1 with a project still reads that project on Factory, which never shows all', () => {
    expect(options(at('#/factory?project=mobile-app&all=1'))).toEqual([['mobile-app', true, 'mobile-app']]);
    expect(bar(at('#/factory?project=mobile-app&all=1'))).not.toContain('All projects');
  });

  it('the issue page reads the project it shows', () => {
    expect(options(at('#/issue?project=mobile-app&issue=409'))).toEqual([['mobile-app', true, 'mobile-app']]);
    expect(bar(at('#/issue?project=mobile-app&issue=409'))).not.toContain('All projects');
  });

  it('with the card names known the list is two groups, in order, names inside; the first group is the names Home gives', () => {
    const groups = groupProjects(['mobile-app', 'docs-site', 'field-notes', 'checkout-api'], ['field-notes', 'mobile-app'], 'mobile-app');
    const html = renderToStaticMarkup(createElement(ProjectSelect, { picker: pickerOf('factory', false, { all: false, single: 'mobile-app' }, ['mobile-app']), groups, onPick: () => {} }));
    expect([...html.matchAll(/<optgroup label="([^"]*)">(.*?)<\/optgroup>/g)].map((m) => [m[1], [...m[2]!.matchAll(/<option value="([^"]*)"/g)].map((o) => o[1])])).toEqual([
      ['With a card on Home', ['field-notes', 'mobile-app']],
      ['Other projects, by name', ['checkout-api', 'docs-site']],
    ]);
  });

  it('a stored choice is the one a page with none in its hash reads', () => {
    vi.stubGlobal('localStorage', { getItem: () => '{"all":false,"single":"docs-site"}', setItem: () => {} });
    expect(options(at('#/factory'))).toEqual([['docs-site', true, 'docs-site']]);
    expect(options(at('#/factory?project=mobile-app'))).toEqual([['mobile-app', true, 'mobile-app']]); // a link wins
  });

  it('a storage that throws still renders the frame, with no error', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(selects(at('#/factory'))).toBe(1);
  });
});
