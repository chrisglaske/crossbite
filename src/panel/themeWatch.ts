/** Attributes sites flip on <html>/<body> when they switch between light and dark. */
const THEME_ATTRS = ['class', 'style', 'data-theme', 'data-color-scheme'];

/**
 * Call `onChange` (debounced) when the page may have switched light/dark: the OS preference changed, or a theme
 * attribute changed on <html> or <body>. Returns a function that stops watching.
 */
export function watchTheme(doc: Document, win: Pick<Window, 'matchMedia'>, onChange: () => void, debounceMs = 150): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fire = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      onChange();
    }, debounceMs);
  };

  const mql = typeof win.matchMedia === 'function' ? win.matchMedia('(prefers-color-scheme: dark)') : null;
  mql?.addEventListener?.('change', fire);

  const MO = doc.defaultView?.MutationObserver ?? (typeof MutationObserver === 'undefined' ? undefined : MutationObserver);
  const observer = MO ? new MO(fire) : null;
  for (const el of [doc.documentElement, doc.body]) {
    if (el) observer?.observe(el, { attributes: true, attributeFilter: THEME_ATTRS });
  }

  return () => {
    clearTimeout(timer);
    timer = undefined;
    mql?.removeEventListener?.('change', fire);
    observer?.disconnect();
  };
}
