/** The console message type the inspect script reports a picked element with. */
export const INSPECT_MESSAGE_TYPE = "yishan-inspect-element";

/** Computed styles the picked element reports (CSS property names). */
const REPORTED_STYLES = [
  "display",
  "position",
  "box-sizing",
  "width",
  "height",
  "margin",
  "padding",
  "border",
  "border-radius",
  "color",
  "background-color",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "text-align",
  "flex-direction",
  "align-items",
  "justify-content",
  "gap",
  "overflow",
  "z-index",
  "opacity",
];

/** Longest outerHTML and text the page sends. */
const MAX_HTML_LENGTH = 3000;
const MAX_TEXT_LENGTH = 300;

/**
 * Turns on picking in the page: hovering outlines an element, a click reports
 * it on the console as JSON (see `PickedElement`), Escape stops.
 */
export const INSPECT_SCRIPT = `
(function() {
  if (window.__yishanInspectActive) return;
  window.__yishanInspectActive = true;

  var style = document.createElement('style');
  style.id = '__yishan-inspect-style';
  style.textContent = [
    '* { cursor: crosshair !important; }',
    '.__yishan-inspect-hover {',
    '  outline: 2px solid #4285f4 !important;',
    '  background-color: rgba(66, 133, 244, 0.1) !important;',
    '}',
  ].join('\\n');
  document.head.appendChild(style);

  var lastElement = null;

  function getXPath(element) {
    var parts = [];
    while (element && element.nodeType === Node.ELEMENT_NODE) {
      var tagName = element.nodeName.toLowerCase();
      if (element.id) {
        parts.unshift(tagName + '[@id="' + element.id + '"]');
        break;
      }
      var index = 1;
      var sibling = element.previousElementSibling;
      while (sibling) {
        if (sibling.nodeName === element.nodeName) index++;
        sibling = sibling.previousElementSibling;
      }
      var hasFollowing = false;
      sibling = element.nextElementSibling;
      while (sibling) {
        if (sibling.nodeName === element.nodeName) { hasFollowing = true; break; }
        sibling = sibling.nextElementSibling;
      }
      parts.unshift(tagName + ((index > 1 || hasFollowing) ? '[' + index + ']' : ''));
      element = element.parentNode;
    }
    return '/' + parts.join('/');
  }

  function ownClasses(element) {
    return Array.prototype.filter.call(element.classList, function(name) {
      return name !== '__yishan-inspect-hover';
    });
  }

  function getSelector(element) {
    var parts = [];
    while (element && element.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
      if (element.id) {
        parts.unshift('#' + CSS.escape(element.id));
        break;
      }
      var part = element.nodeName.toLowerCase();
      var classes = ownClasses(element).slice(0, 2);
      if (classes.length) part += '.' + classes.map(CSS.escape).join('.');
      var parent = element.parentElement;
      if (parent) {
        var same = Array.prototype.filter.call(parent.children, function(child) {
          return child.nodeName === element.nodeName;
        });
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(element) + 1) + ')';
      }
      parts.unshift(part);
      if (element === document.body) break;
      element = parent;
    }
    return parts.join(' > ');
  }

  function getStyles(element) {
    var computed = getComputedStyle(element);
    var styles = {};
    ${JSON.stringify(REPORTED_STYLES)}.forEach(function(name) {
      var value = computed.getPropertyValue(name);
      if (value) styles[name] = value;
    });
    return styles;
  }

  function clip(text, max) {
    return text.length > max ? text.slice(0, max) + '…' : text;
  }

  function onMouseOver(e) {
    e.stopPropagation();
    if (lastElement) lastElement.classList.remove('__yishan-inspect-hover');
    var el = e.target;
    if (!el || el === document.documentElement || el === document.body) return;
    lastElement = el;
    el.classList.add('__yishan-inspect-hover');
  }

  function onClick(e) {
    e.stopPropagation();
    e.preventDefault();
    var el = e.target;
    if (!el) return;
    el.classList.remove('__yishan-inspect-hover');
    var rect = el.getBoundingClientRect();
    console.log(JSON.stringify({
      type: "${INSPECT_MESSAGE_TYPE}",
      tag: el.nodeName.toLowerCase(),
      id: el.id || '',
      classes: ownClasses(el),
      xpath: getXPath(el),
      selector: getSelector(el),
      text: clip((el.innerText || el.textContent || '').trim().replace(/\\s+/g, ' '), ${MAX_TEXT_LENGTH}),
      html: clip(el.outerHTML.replace(/ class=""/g, ''), ${MAX_HTML_LENGTH}),
      styles: getStyles(el),
      rect: {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      viewport: { width: window.innerWidth, height: window.innerHeight },
    }));
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      cleanup();
    }
  }

  function cleanup() {
    window.__yishanInspectActive = false;
    document.removeEventListener('mouseover', onMouseOver, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    if (lastElement) lastElement.classList.remove('__yishan-inspect-hover');
    var s = document.getElementById('__yishan-inspect-style');
    if (s) s.remove();
  }

  document.addEventListener('mouseover', onMouseOver, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);

  window.__yishanStopInspect = cleanup;
})();
`;

/** Turns picking off. */
export const STOP_SCRIPT = `
(function() {
  if (window.__yishanStopInspect) {
    window.__yishanStopInspect();
    window.__yishanStopInspect = undefined;
  }
})();
`;
