/**
 * Finds an element that index.html is supposed to contain, and checks it is
 * the right kind. Throws a clear error if the page and the code have drifted
 * apart, instead of failing later with "cannot read properties of null".
 */
export function requireElement<T extends HTMLElement>(
  doc: Document,
  id: string,
  type: new () => T,
): T {
  const element = doc.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`index.html must contain a ${type.name} with id "${id}".`);
  }
  return element;
}

/** Writes text into an element, but only touches the page when the text changes. */
export interface TextSlot {
  set(text: string): void;
}

export function textSlot(element: HTMLElement): TextSlot {
  let current = element.textContent;
  return {
    set(text) {
      if (text === current) return;
      element.textContent = text;
      current = text;
    },
  };
}
