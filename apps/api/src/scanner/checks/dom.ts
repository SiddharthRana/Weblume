import { selectAll } from 'css-select';
import { isTag, type AnyNode, type Document, type Element } from 'domhandler';
import * as domutils from 'domutils';
import { parse } from 'parse5';
import { adapter } from 'parse5-htmlparser2-tree-adapter';

export type HtmlDocument = Document;

/**
 * Far beyond any real page (browsers themselves stop nesting at 512 levels). Without these, a small
 * page built to nest very deeply keeps the API busy for minutes, because parsing and searching it
 * happen in one go on the main thread, where the scan timeout cannot interrupt them.
 */
export const DOM_LIMITS = { depth: 512, elements: 200_000 };

export class PageTooComplexError extends Error {
  constructor() {
    super('page_too_complex');
    this.name = 'PageTooComplexError';
  }
}

/**
 * Parses a page the way a browser would. The input is untrusted.
 * @throws PageTooComplexError as soon as the page goes over DOM_LIMITS.
 */
export function parseHtml(html: string): HtmlDocument {
  let depth = 0;
  let elements = 0;
  return parse(html, {
    treeAdapter: {
      ...adapter,
      createElement(...args) {
        if (++elements > DOM_LIMITS.elements) throw new PageTooComplexError();
        return adapter.createElement(...args);
      },
      onItemPush() {
        if (++depth > DOM_LIMITS.depth) throw new PageTooComplexError();
      },
      onItemPop() {
        depth--;
      },
    },
  });
}

/**
 * Selectors skip what is inside a `<template>`, as browsers do: it is not part of the page. The
 * exception is a declarative shadow root, whose content browsers do show, so it must not look like one.
 */
const isShadowRoot = (node: AnyNode): boolean =>
  isTag(node) && node.name === 'template' && node.attribs.shadowrootmode !== undefined;

const selectorAdapter = {
  ...domutils,
  isTag,
  getName: (el: Element) => (isShadowRoot(el) ? 'shadow-root' : el.name),
  // The parser puts a template's content in a document of its own, one level down.
  getChildren: (node: AnyNode) =>
    domutils.getChildren(isShadowRoot(node) ? ((node as Element).children[0] ?? node) : node),
};

/** All elements matching a CSS selector, in document order. */
export const select = (doc: HtmlDocument, selector: string): Element[] =>
  selectAll<AnyNode, Element>(selector, doc, { adapter: selectorAdapter });

export const attr = (el: Element | undefined, name: string): string | undefined =>
  el?.attribs[name];

export const textOf = (el: Element | undefined): string | undefined =>
  el && domutils.textContent(el);
