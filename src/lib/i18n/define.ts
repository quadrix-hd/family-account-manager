/**
 * Message definitions. Every area file exports `defineMessages({ de: {...}, en: {...} })`.
 * German is the reference shape; TypeScript enforces that English has exactly the same keys
 * and the same function signatures. Values are strings or functions returning strings
 * (for interpolation / plurals), e.g. `count: (n: number) => \`${n} accounts\``.
 */
type Leaf = string | ((...args: never[]) => string);
export type MessageTree = { [key: string]: Leaf | MessageTree };

/** Same keys, same function signatures – but any string literal. */
export type Shape<T> = {
  [K in keyof T]: T[K] extends string ? string : T[K] extends (...args: infer A) => string ? (...args: A) => string : Shape<T[K]>;
};

export function defineMessages<const D extends MessageTree>(m: { de: D; en: Shape<D> }): { de: Shape<D>; en: Shape<D> } {
  return m as unknown as { de: Shape<D>; en: Shape<D> };
}
