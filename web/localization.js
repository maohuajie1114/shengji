'use strict';

// Localize only the initial document, before any player input or match data is
// displayed. Plain scripts keep the offline table usable from a file URL.
function localizeShell(root, translations) {
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (nodes.nextNode()) {
    const node = nodes.currentNode;
    if (node.parentElement.matches('script,style')) continue;
    const key = node.data.trim();
    if (Object.hasOwn(translations, key)) node.data = node.data.replace(key, translations[key]);
  }
  for (const attribute of ['title', 'aria-label']) {
    for (const element of root.querySelectorAll('[' + attribute + ']')) {
      const key = element.getAttribute(attribute);
      if (Object.hasOwn(translations, key)) element.setAttribute(attribute, translations[key]);
    }
  }
}

function message(pattern, values) {
  return pattern.replace(/\{(\w+)\}/g, (_, key) => values[key]);
}

function uiError(message) {
  if (Object.hasOwn(SiteText.errors, message)) return SiteText.errors[message];
  return SiteText.unknownError;
}

localizeShell(document.documentElement, SiteText.shell);
