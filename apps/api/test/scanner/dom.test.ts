import { describe, expect, it } from 'vitest';
import {
  DOM_LIMITS,
  PageTooComplexError,
  attr,
  parseHtml,
  select,
  textOf,
} from '../../src/scanner/checks/dom';
import { runHtmlChecks } from '../../src/scanner/checks/html-checks';

const nested = (tag: string, n: number, inner = '') =>
  `${`<${tag}>`.repeat(n)}${inner}${`</${tag}>`.repeat(n)}`;

describe('parseHtml', () => {
  it('reads elements in document order, with their attributes and text', () => {
    const doc = parseHtml('<title>A &amp; <b></title><a href="/1">x</a><p><a href="/2">y</a></p>');
    expect(textOf(select(doc, 'title')[0])).toBe('A & <b>');
    expect(select(doc, 'a[href]').map((a) => attr(a, 'href'))).toEqual(['/1', '/2']);
    expect(attr(undefined, 'href')).toBeUndefined();
  });

  it('includes shadow DOM content, but not inert templates', () => {
    const doc = parseHtml(
      '<h1>1</h1><my-menu><template shadowrootmode="open"><h2>2</h2></template></my-menu>' +
        '<template><h2>inert</h2></template><h3>3</h3>',
    );
    expect(select(doc, 'h1, h2, h3').map(textOf)).toEqual(['1', '2', '3']);
  });

  it('accepts a page nested far deeper than real ones', () => {
    const doc = parseHtml(nested('div', DOM_LIMITS.depth - 10, '<h1>Deep</h1>'));
    expect(textOf(select(doc, 'h1')[0])).toBe('Deep');
  });

  it('counts open elements only, not how many the page has in total', () => {
    const doc = parseHtml('<div><p>one<p>two</div>'.repeat(5000));
    expect(select(doc, 'p')).toHaveLength(10_000);
  });

  it('rejects a page with too many elements', () => {
    expect(() => parseHtml('<br>'.repeat(DOM_LIMITS.elements + 1))).toThrow(PageTooComplexError);
  });

  // Each of these kept the scanner busy for many seconds, or minutes, before the limits.
  it.each([
    ['nested blocks', '<div>'.repeat(1_000_000)],
    ['nested formatting', '<h1>' + '<b>'.repeat(1_600_000)],
    ['nested svg title', '<svg><title>' + '<g>'.repeat(1_600_000)],
    ['nested tables', '<table><tr><td>'.repeat(330_000)],
    ['formatting reopened in every paragraph', '<b><p>'.repeat(800_000)],
    [
      'misnested formatting',
      Array.from({ length: 200_000 }, (_, i) => `<b a=${i}>`).join('') +
        '<div></b>'.repeat(200_000),
    ],
  ])('gives up quickly on a hostile page: %s', (_, html) => {
    const started = performance.now();
    expect(() =>
      runHtmlChecks({
        finalUrl: 'https://a.example/',
        chain: ['https://a.example/'],
        headers: {},
        html,
        bytes: html.length,
      }),
    ).toThrow(PageTooComplexError);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
