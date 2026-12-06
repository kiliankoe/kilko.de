// HTML scrubber for content coming from external networks, applied once at
// import time so templates can render the stored HTML as-is.

import { Parser } from "htmlparser2";
import sanitize from "sanitize-html";

const OPTIONS: sanitize.IOptions = {
  allowedTags: [...sanitize.defaults.allowedTags, "img", "del"],
  allowedAttributes: {
    a: ["href", "rel", "class"],
    img: ["src", "alt", "loading"],
    span: ["class"],
  },
  allowedSchemes: ["http", "https"],
  transformTags: {
    // Only absolute http(s) links survive; relative ones would resolve
    // against kilko.de instead of the origin network.
    a: (tagName, { href, ...attribs }) => ({
      tagName,
      attribs:
        href && /^https?:\/\//i.test(href)
          ? { href, ...attribs, rel: "nofollow noopener" }
          : attribs,
    }),
  },
};

export function sanitizeHtml(html: string): string {
  return sanitize(html, OPTIONS);
}

// Unlike sanitize-html with no allowed tags, this decodes entities, so the
// result is plain text rather than escaped HTML.
export function stripHtml(html: string): string {
  let text = "";
  const parser = new Parser({ ontext: (chunk) => (text += chunk) });
  parser.end(html);
  return text;
}
