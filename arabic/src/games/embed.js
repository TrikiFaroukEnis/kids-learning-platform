const ID_REFERENCES = ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns'];

function prefixIds(fragment, prefix) {
  for (const element of fragment.querySelectorAll('[id]')) {
    element.id = `${prefix}${element.id}`;
  }
  for (const attribute of ID_REFERENCES) {
    for (const element of fragment.querySelectorAll(`[${attribute}]`)) {
      element.setAttribute(attribute, element.getAttribute(attribute)
        .split(/\s+/).filter(Boolean).map(token => `${prefix}${token}`).join(' '));
    }
  }
  for (const link of fragment.querySelectorAll('a[href^="#"]')) {
    link.setAttribute('href', `#${prefix}${link.getAttribute('href').slice(1)}`);
  }
}

/**
 * Imports the content of another page's `<main>` so a game can run inside the host page.
 * Ids are prefixed to keep the host page free of duplicate ids.
 */
export async function importSection(url, { prefix, document = globalThis.document } = {}) {
  const response = await fetch(new URL(url, document.baseURI), { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Unable to load ${url} (${response.status})`);
  const parsed = new DOMParser().parseFromString(await response.text(), 'text/html');
  const source = parsed.querySelector('main');
  if (!source) throw new Error(`Unable to read ${url}`);
  const fragment = document.createDocumentFragment();
  for (const child of source.children) fragment.append(document.importNode(child, true));
  [...fragment.children].find(child => child.classList.contains('intro'))?.remove();
  prefixIds(fragment, prefix);
  return fragment;
}

/**
 * Restricts the element lookups of an embedded game to its own subtree, so the unmodified
 * game modules keep working when several pages share one document.
 */
export function scopeDocument(root, prefix) {
  const document = root.ownerDocument;
  return {
    getElementById: id => root.querySelector(`#${prefix}${id}`),
    querySelector: selector => root.querySelector(selector),
    querySelectorAll: selector => root.querySelectorAll(selector),
    createElement: (tag, options) => document.createElement(tag, options),
    createTextNode: text => document.createTextNode(text),
    createRange: () => document.createRange(),
    addEventListener: (type, listener, options) => root.addEventListener(type, listener, options),
    removeEventListener: (type, listener, options) => root.removeEventListener(type, listener, options),
    get defaultView() { return document.defaultView; },
    get fonts() { return document.fonts; }
  };
}

/**
 * Keeps links to other standalone game pages inside the workspace instead of reloading it.
 * `onPage` receives the target page name (`play`, `pictures`).
 */
export function embedNavigation(root, onPage) {
  root.addEventListener('click', event => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link || !root.contains(link)) return;
    const target = new URL(link.getAttribute('href'), root.ownerDocument.baseURI);
    if (target.origin !== location.origin) return;
    const page = {
      'quick-preview.html': 'play', 'picture-game.html': 'pictures', 'index.html': 'home'
    }[target.pathname.split('/').pop()];
    if (!page) return;
    event.preventDefault();
    onPage(page);
  });
}
