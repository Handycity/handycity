// The HTML parser treats a closing script tag as markup even inside a JSON
// string. Escape the opening delimiter and let JSON.parse restore it.
export function embeddedJson(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}
