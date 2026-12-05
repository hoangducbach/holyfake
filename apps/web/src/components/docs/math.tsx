import { createElement, type ReactNode } from "react";

// Native MathML, written as small functions so a formula reads like its own source.
// JSX has no types for MathML tags, so each tag is made with createElement.

type Node = ReactNode;

const tag =
  (name: string) =>
  (...children: Node[]) =>
    createElement(name, null, ...children);

/** A variable or a function name. Letters of one character slant, longer names stand upright. */
export const mi = tag("mi");
export const mn = tag("mn");
export const mo = tag("mo");
/** Words inside a formula. */
export const mtext = tag("mtext");
export const row = tag("mrow");
export const frac = (top: Node, bottom: Node) => createElement("mfrac", null, top, bottom);
export const sub = (base: Node, below: Node) => createElement("msub", null, base, below);
export const sup = (base: Node, above: Node) => createElement("msup", null, base, above);
export const sumOver = (below: Node, above?: Node) =>
  above === undefined
    ? createElement("munder", null, mo("∑"), below)
    : createElement("munderover", null, mo("∑"), below, above);

/** `qᵢ`, `hⱼ`: a one-letter variable with a one-letter index. */
export const v = (name: string, index?: string) => (index ? sub(mi(name), mi(index)) : mi(name));
/** `f(x)` */
export const call = (name: string, ...args: Node[]) => row(mi(name), mo("("), ...args, mo(")"));
/** `(x)` */
export const paren = (...inner: Node[]) => row(mo("("), ...inner, mo(")"));

/**
 * One formula, centred, with a plain-words label for screen readers. It scrolls inside its own box
 * if it is wider than the screen, so the page never scrolls sideways.
 */
export function Formula({ label, children }: { label: string; children: Node }) {
  return (
    <div className="overflow-x-auto rounded-lg bg-surface-secondary px-4 py-4">
      {createElement(
        "math",
        {
          display: "block",
          role: "math",
          "aria-label": label,
          className: "min-w-max text-center text-xl text-foreground",
        },
        children,
      )}
    </div>
  );
}
