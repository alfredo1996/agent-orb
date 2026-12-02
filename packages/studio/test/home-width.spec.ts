import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The fold's line on Home does not wrap (#129, O1) and has no empty cell on a phone (F7). The studio cannot lay a page out, so the arithmetic is checked against the stylesheet: the columns' least widths,
// the gaps, padding and border, against the card the cards' column leaves at the frame width the breakpoint names. Text widths are measured at 13px in the studio's font (IBM Plex Sans) in a browser.
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rule = (selector: string, from = 0) => css.slice(from).match(new RegExp(`(?:^|\\n)\\s*${esc(selector)} \\{([^}]*)\\}`))![1]!;
const block = (max: number, from = 0) => { const at = css.indexOf(`@container (max-width: ${max}px) {`, from); return css.slice(at, css.indexOf('\n}', at)); };
const line = rule('.home .hm-rest .hm-also', css.indexOf('The fold\'s line'));
const columns = line.match(/grid-template-columns: ([^;]*);/)![1]!;
const least = [...columns.matchAll(/minmax\((\d+)px|(?<![\d(])(\d+)px/g)].map((m) => Number(m[1] ?? m[2]));
const [NAME, MILESTONE, LAST, MONTH, LINK] = least as [number, number, number, number, number];
const GAP = Number(line.match(/gap: \d+px (\d+)px/)![1]);
const CHROME = 2 * 20 + 2; // the line's padding both sides and the card's border (hm-also: padding 10px 20px; .card: 1px)
const MAIN = 40; // main's padding, both sides: the frame is that much wider than the page
const TEXT = { milestone: 182, last: 141.4, month: 135.1, link: 90.5 }; // "v10.12 Offline, 12 queued", "last session 29 days ago", "$12,345.67 this month", "Open the board"; the longest the fold says in each column

describe("the fold's line holds its text on one line, on a desktop", () => {
  it('reads the stylesheet as the arithmetic expects: five columns, 694px at their least, 758px of line', () => {
    expect(least).toEqual([130, 184, 148, 140, 92]);
    expect(GAP).toBe(16);
    expect(least.reduce((a, b) => a + b) + 4 * GAP).toBe(758);
  });

  it('each column is as wide as its longest text', () => {
    expect(MILESTONE).toBeGreaterThanOrEqual(TEXT.milestone); // at its least the milestone still holds a long one: at 150px "v2.0 Dark mode, 3 queued" wrapped from 1260 to about 1290px
    expect(LAST).toBeGreaterThanOrEqual(TEXT.last);
    expect(MONTH).toBeGreaterThanOrEqual(TEXT.month);
    expect(LINK).toBeGreaterThanOrEqual(TEXT.link);
  });

  it('five columns only where the cards\' column holds a line of them, with the name and the milestone at their least; the figures share a column below that', () => {
    const stack = Number(css.match(/@container \(max-width: (\d+)px\) \{\s*\.home \.hm-rest \.hm-also \{ grid-template-columns: minmax\(130px, 1fr\) minmax\(0, 1\.5fr\) 148px 92px/)![1]);
    const line5 = least.reduce((a, b) => a + b) + 4 * GAP + CHROME;
    const column = (frame: number) => (frame - MAIN - 16) * (1.75 / 2.75); // the cards' column of the two-column page (the side card stays above its 300px)
    expect(column(stack + 1)).toBeGreaterThanOrEqual(line5);
    expect(column(stack)).toBeLessThan(line5); // not given up late: one pixel narrower it does not hold
    expect((stack + 1 - MAIN - 16) / 2.75).toBeGreaterThanOrEqual(300);
    // the stacked line needs the name, the milestone, one column of 148 and the link: at the narrowest page above the phone's 720px
    const room = (card: number) => card - CHROME - (LAST + LINK + 2 * GAP); // what the name and the milestone share
    expect(room(721 - MAIN)).toBeGreaterThanOrEqual(NAME + MILESTONE); // one column page: the card is the page's width
    expect(room(column(1101))).toBeGreaterThanOrEqual(NAME + MILESTONE); // and at the two-column page's narrowest, 1101px
  });

  it('the stacked line puts the last session over the amount in one column, and the link and name across both rows', () => {
    const b = block(1313);
    expect(b).toMatch(/> :nth-child\(3\) \{ grid-column: 3; grid-row: 1; \}/);
    expect(b).toMatch(/> :nth-child\(4\) \{ grid-column: 3; grid-row: 2; \}/);
    expect(b).toMatch(/hm-lnk \{ grid-column: 4; \}/);
  });
});

describe('a fold line on a phone', () => {
  it('lays no empty cell out: a line with no milestone or no figure has no extra gap, and desktop keeps the columns (F7)', () => {
    const phone = block(720, css.indexOf("The fold's line"));
    expect(phone).toContain('.home .hm-rest .hm-also > span:empty { display: none; }');
    expect(css.replace(phone, '')).not.toMatch(/hm-also > span:empty/); // only on the phone
  });
});
