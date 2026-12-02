import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The top bar's first row at every width (#128, review F2): the brand, the links (or Menu) and the connection stay on it, and only the picker may take a line of its own at 1100px and under.
// The studio cannot lay a page out, so this pins what the layout rests on: the rules that let the connection give way, and the arithmetic of the narrowest frame above 1100px, from widths measured
// in Chrome on 2 Dec 2026 (the built studio over the fake API, the frame set from 320 to 1440px with a 12-character and a 38-character host: no wrap, no sideways scroll, the select 200px above 1100px).
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rule = (selector: string, from = 0) => css.slice(from).match(new RegExp(`(?:^|\\n)${esc(selector)} \\{([^}]*)\\}`))![1]!;
const blockAt = (max: number) => css.slice(css.indexOf(`@container (max-width: ${max}px) {`));

describe('the top bar keeps its first row', () => {
  it('at 1100px and under only the picker has its own line: the connection takes what the row leaves, with a basis of 0, so it never forces a wrap', () => {
    const block = blockAt(1100).split('\n}')[0]!;
    expect(block).toMatch(/\.conn \{ flex: 1 1 0;/);
    expect(block).toMatch(/\.proj \{ order: 9; flex: 1 1 100%;/); // the picker alone is full width, on the line after
    expect(block).not.toMatch(/\.(brand|nav|menu)[^{]*\{[^}]*order/); // and nothing else is moved
  });

  it('above 1100px the picker keeps its size: it does not shrink, so the host gives way before the select does', () => {
    expect(rule('.proj')).toMatch(/flex: none;/);
    expect(rule('.proj select')).toMatch(/width: 200px;/);
    expect(rule('.conn .addr')).toMatch(/min-width: 0;[^}]*overflow: hidden; text-overflow: ellipsis;/);
  });

  it('at 1101px the row holds the brand, the picker at 200px, the six links and the connection without its host, with room over', () => {
    const select = Number(rule('.proj select').match(/width: (\d+)px/)![1]);
    const side = Number(rule('.proj').match(/padding-left: (\d+)px/)![1]) + 1; // the picker's left padding and its 1px border
    const gap = Number(rule('.proj').match(/gap: (\d+)px/)![1]);
    const bar = Number(rule('.topbar').match(/gap: (\d+)px/)![1]);
    const padX = Number(rule('.topbar').match(/padding: 0 (\d+)px/)![1]);
    const MEASURED = { brand: 110, label: 41, links: 442, connection: 96 }; // "Project", the six links and "Quiet for 12d", in px, in Chrome
    const picker = MEASURED.label + gap + side + select;
    const row = 2 * padX + MEASURED.brand + picker + MEASURED.links + MEASURED.connection + 3 * bar; // three gaps between four items
    const frame = Number(blockAt(1100).match(/@container \(max-width: (\d+)px\)/)![1]) + 1;
    expect(picker).toBe(270);
    expect(row).toBe(1030);
    expect(frame - row).toBeGreaterThanOrEqual(0); // 71px over at 1101: the host keeps that much, and gives it up first
  });

  it('the picker\'s line sits right under the first row at every width it wraps: no later rule of the bar resets the row gap the 1100px block sets to 0', () => {
    const wraps = blockAt(1100);
    expect(wraps.split('\n}')[0]).toMatch(/\.topbar \{[^}]*row-gap: 0;/);
    // `gap` is the shorthand for both: a narrower block that set it would put 12 or 16px between the row and the picker, as the first build did (the bar was 123px on a phone, 111px in the mockup)
    const later = [...wraps.matchAll(/\n\s*\.topbar \{([^}]*)\}/g)].map((m) => m[1]!);
    expect(later.length).toBeGreaterThanOrEqual(3); // the 1100px block's own, then 900px and 700px
    for (const body of later) expect(body).not.toMatch(/(^|[;\s])gap:/);
  });

  it('on a phone the row is the brand, the connection and Menu: 288px at 320px holds the brand, Menu and 88px for the connection, whose longest text overflows into a gap and not onto a neighbour', () => {
    const phone = css.slice(css.indexOf('@container (max-width: 700px) {'));
    const padX = Number(phone.match(/\.topbar \{ padding: 0 (\d+)px; column-gap: (\d+)px;/)![1]);
    const gap = Number(phone.match(/\.topbar \{ padding: 0 \d+px; column-gap: (\d+)px;/)![1]);
    const MEASURED = { brand: 110, menu: 66, connectionLongest: 93 }; // "Quiet for 12d" and its dot
    const left = 320 - 2 * padX - MEASURED.brand - MEASURED.menu - 2 * gap;
    expect(left).toBe(88);
    expect(MEASURED.connectionLongest - left).toBeLessThanOrEqual(gap); // what spills over lands in the gap beside it
  });
});
