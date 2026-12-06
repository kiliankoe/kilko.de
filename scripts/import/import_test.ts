import assert from "node:assert/strict";
import { test } from "node:test";
import { itemToMarkdown, safeSlug } from "../generate-content.ts";
import { parseRssItems } from "../lib/rss.ts";
import * as bluesky from "./bluesky.ts";
import * as bookwyrm from "./bookwyrm.ts";
import * as github from "./github.ts";
import * as letterboxd from "./letterboxd.ts";
import * as mastodon from "./mastodon.ts";

const mastodonStatus = {
  id: "114882259",
  created_at: "2026-07-25T10:11:12.000Z",
  url: "https://chaos.social/@kilian/114882259",
  visibility: "public",
  content: '<p>Hello <a href="https://example.com">world</a></p>',
  in_reply_to_id: null,
  in_reply_to_account_id: null,
  account: { id: "15760" },
  reblog: null,
  favourites_count: 3,
  reblogs_count: 1,
  replies_count: 2,
  media_attachments: [{ type: "image", url: "https://cdn.example/pic.jpg", description: "a pic" }],
};

test("mastodon mapStatus produces a sanitized feed item", () => {
  const item = mastodon.mapStatus(mastodonStatus);
  assert.deepStrictEqual(item.id, "114882259");
  assert.deepStrictEqual(item.content_text?.trim(), "Hello world");
  assert.deepStrictEqual(item.media, [{ url: "https://cdn.example/pic.jpg", alt: "a pic" }]);
  assert.deepStrictEqual(item.stats, { favs: 3, boosts: 1, replies: 2 });
});

test("mastodon filters replies, boosts, non-public, and loop posts", () => {
  assert.deepStrictEqual(mastodon.isFeedWorthy(mastodonStatus), true);
  assert.deepStrictEqual(
    mastodon.isFeedWorthy({ ...mastodonStatus, visibility: "unlisted" }),
    false,
  );
  // replies to others stay out; self-replies (thread continuations) stay in
  assert.deepStrictEqual(
    mastodon.isFeedWorthy({
      ...mastodonStatus,
      in_reply_to_id: "1",
      in_reply_to_account_id: "someone-else",
    }),
    false,
  );
  assert.deepStrictEqual(
    mastodon.isFeedWorthy({
      ...mastodonStatus,
      in_reply_to_id: "1",
      in_reply_to_account_id: "15760",
    }),
    true,
  );
  assert.deepStrictEqual(mastodon.isFeedWorthy({ ...mastodonStatus, reblog: {} }), false);
  assert.deepStrictEqual(
    mastodon.isFeedWorthy({
      ...mastodonStatus,
      content: '<p>new post <a href="https://kilko.de/feed/posts/x/">x</a></p>',
    }),
    false,
  );
});

const RE_HTML =
  '<p>RE: <a href="https://chaos.social/@kilian/100" rel="nofollow noopener"><span class="invisible">https://</span><span class="ellipsis">chaos.social/@kilian/1</span><span class="invisible">00</span></a></p><p>More thoughts.</p>';

test("mastodon RE-quote detection and prefix stripping", () => {
  assert.deepStrictEqual(mastodon.reQuoteTarget(RE_HTML), "100");
  assert.deepStrictEqual(mastodon.reQuoteTarget("<p>Regular post</p>"), undefined);
  assert.deepStrictEqual(mastodon.stripReQuotePrefix(RE_HTML), "<p>More thoughts.</p>");
});

test("assembleThreads resolves chains, RE-quotes, and guards cycles", () => {
  const item = (
    id: string,
    date: string,
    extra?: Record<string, unknown>,
  ): import("../lib/model.ts").FeedItem => ({
    id,
    date,
    url: `https://chaos.social/@kilian/${id}`,
    extra,
  });
  const items: Record<string, import("../lib/model.ts").FeedItem> = {
    "100": item("100", "2026-07-01"),
    "101": item("101", "2026-07-01", { in_reply_to: "100" }),
    "102": item("102", "2026-07-02", { in_reply_to: "101" }),
    "103": item("103", "2026-07-03", { re_target: "100" }),
    "200": item("200", "2026-07-04"),
    // reply chain pointing at an unknown parent stays standalone
    "300": item("300", "2026-07-05", { in_reply_to: "999" }),
    // artificial cycle must not hang
    "400": item("400", "2026-07-06", { in_reply_to: "401" }),
    "401": item("401", "2026-07-06", { in_reply_to: "400" }),
  };
  mastodon.assembleThreads(items);
  assert.deepStrictEqual(items["101"].thread_root, "100");
  assert.deepStrictEqual(items["102"].thread_root, "100");
  assert.deepStrictEqual(items["103"].thread_root, "100");
  assert.deepStrictEqual(items["100"].thread_root, undefined);
  assert.deepStrictEqual(items["200"].thread_root, undefined);
  assert.deepStrictEqual(items["300"].thread_root, undefined);
});

const bskyPost = {
  uri: "at://did:plc:abc123/app.bsky.feed.post/3kxyz",
  author: { handle: "kilian.io" },
  record: {
    text: "Hello from bsky\nsecond line https://example.com",
    createdAt: "2026-07-25T10:12:00.000Z",
  },
  likeCount: 2,
  repostCount: 1,
  replyCount: 0,
  quoteCount: 1,
};

test("bluesky mapPost converts at-uri, linkifies, and merges quote count", () => {
  const item = bluesky.mapPost(bskyPost);
  assert.deepStrictEqual(item.id, "3kxyz");
  assert.deepStrictEqual(item.url, "https://bsky.app/profile/kilian.io/post/3kxyz");
  assert.deepStrictEqual(item.stats, { likes: 2, reposts: 2, replies: 0 });
  assert.deepStrictEqual(
    item.content_html,
    '<p>Hello from bsky<br>second line <a href="https://example.com" rel="nofollow noopener">https://example.com</a></p>',
  );
});

test("bluesky filters reposts and foreign replies, keeps self-threads", () => {
  assert.deepStrictEqual(bluesky.isFeedWorthy({ post: bskyPost }), true);
  assert.deepStrictEqual(bluesky.isFeedWorthy({ post: bskyPost, reason: {} }), false);
  const foreignReply = {
    ...bskyPost,
    record: {
      ...bskyPost.record,
      reply: {
        root: { uri: "at://did:plc:other/app.bsky.feed.post/r" },
        parent: { uri: "at://did:plc:other/app.bsky.feed.post/r" },
      },
    },
  };
  assert.deepStrictEqual(bluesky.isFeedWorthy({ post: foreignReply }), false);
  const selfReply = {
    ...bskyPost,
    record: {
      ...bskyPost.record,
      reply: {
        root: { uri: "at://did:plc:abc123/app.bsky.feed.post/3root" },
        parent: { uri: "at://did:plc:abc123/app.bsky.feed.post/3root" },
      },
    },
  };
  assert.deepStrictEqual(bluesky.isFeedWorthy({ post: selfReply }), true);
  const mapped = bluesky.mapPost(selfReply);
  assert.deepStrictEqual(mapped.extra?.in_reply_to, "3root");
  assert.deepStrictEqual(mapped.extra?.reply_root, "3root");
});

test("bluesky recordToHtml keeps the original link text when it isn't truncated", () => {
  // "AGENTS.md" got auto-linked by Bluesky — the post never said "https://AGENTS.md"
  const text = "Why did we go with AGENTS.md and not robots.txt?";
  const start = text.indexOf("AGENTS.md");
  const html = bluesky.recordToHtml({
    text,
    createdAt: "2026-07-25T10:00:00Z",
    facets: [
      {
        index: { byteStart: start, byteEnd: start + "AGENTS.md".length },
        features: [{ $type: "app.bsky.richtext.facet#link", uri: "https://AGENTS.md" }],
      },
    ],
  });
  assert.deepStrictEqual(
    html,
    '<p>Why did we go with <a href="https://AGENTS.md" rel="nofollow noopener">AGENTS.md</a> and not robots.txt?</p>',
  );
});

test("bluesky recordToHtml renders full URLs from facets (byte offsets)", () => {
  // "schöne Seite: example.com/foo…" — text shows a truncated link; the facet
  // (with UTF-8 byte offsets shifted by the umlaut) holds the full URL
  const text = "schöne Seite: example.com/foo… #zola";
  const bytes = new TextEncoder().encode(text);
  const linkStart = 15; // "example.com/foo…" starts after the ö shifts bytes
  const linkEnd = linkStart + new TextEncoder().encode("example.com/foo…").length;
  const tagStart = bytes.length - new TextEncoder().encode("#zola").length;
  const html = bluesky.recordToHtml({
    text,
    createdAt: "2026-07-25T10:00:00Z",
    facets: [
      {
        index: { byteStart: tagStart, byteEnd: bytes.length },
        features: [{ $type: "app.bsky.richtext.facet#tag", tag: "zola" }],
      },
      {
        index: { byteStart: linkStart, byteEnd: linkEnd },
        features: [
          { $type: "app.bsky.richtext.facet#link", uri: "https://example.com/foo/very/long/path" },
        ],
      },
    ],
  });
  assert.deepStrictEqual(
    html,
    '<p>schöne Seite: <a href="https://example.com/foo/very/long/path" rel="nofollow noopener">https://example.com/foo/very/long/path</a> <a href="https://bsky.app/hashtag/zola" rel="nofollow noopener">#zola</a></p>',
  );
});

test("bluesky recordToHtml expands links truncated with an ASCII ellipsis", () => {
  const text = "see github.com/nix-communit...";
  const start = text.indexOf("github.com");
  const html = bluesky.recordToHtml({
    text,
    createdAt: "2026-07-25T10:00:00Z",
    facets: [
      {
        index: { byteStart: start, byteEnd: text.length },
        features: [
          {
            $type: "app.bsky.richtext.facet#link",
            uri: "https://github.com/nix-community/nh/pull/395",
          },
        ],
      },
    ],
  });
  assert.deepStrictEqual(
    html,
    '<p>see <a href="https://github.com/nix-community/nh/pull/395" rel="nofollow noopener">https://github.com/nix-community/nh/pull/395</a></p>',
  );
});

test("bluesky externalCard captures link previews, skips kilko.de", () => {
  const withCard = {
    ...bskyPost,
    embed: {
      $type: "app.bsky.embed.external#view",
      external: {
        uri: "https://example.com/article",
        title: "An Article",
        description: "Words",
        thumb: "https://cdn/thumb.jpg",
      },
    },
  };
  assert.deepStrictEqual(bluesky.externalCard(withCard), {
    url: "https://example.com/article",
    title: "An Article",
    description: "Words",
    image: "https://cdn/thumb.jpg",
  });
  const ownCard = {
    ...bskyPost,
    embed: {
      $type: "app.bsky.embed.external#view",
      external: { uri: "https://kilko.de/feed/posts/x/", title: "x" },
    },
  };
  assert.deepStrictEqual(bluesky.externalCard(ownCard), undefined);
  assert.deepStrictEqual(bluesky.externalCard(bskyPost), undefined);
});

test("mastodon captures link preview cards", () => {
  const withCard = {
    ...mastodonStatus,
    card: {
      url: "https://example.com/article",
      title: "An Article",
      description: "Words",
      image: "https://cdn/preview.png",
      type: "link",
    },
  };
  assert.deepStrictEqual(mastodon.mapStatus(withCard).extra?.card, {
    url: "https://example.com/article",
    title: "An Article",
    description: "Words",
    image: "https://cdn/preview.png",
  });
  assert.deepStrictEqual(mastodon.mapStatus(mastodonStatus).extra, undefined);
});

test("bluesky loop guard catches kilko.de in facets and link cards", () => {
  const facetPost = {
    ...bskyPost,
    record: {
      ...bskyPost.record,
      text: "new post!",
      facets: [
        {
          features: [
            { $type: "app.bsky.richtext.facet#link", uri: "https://kilko.de/feed/posts/x/" },
          ],
        },
      ],
    },
  };
  assert.deepStrictEqual(bluesky.isFeedWorthy({ post: facetPost }), false);

  const cardPost = {
    ...bskyPost,
    record: {
      ...bskyPost.record,
      text: "new post!",
      embed: {
        $type: "app.bsky.embed.external",
        external: { uri: "https://kilko.de/feed/posts/x/" },
      },
    },
  };
  assert.deepStrictEqual(bluesky.isFeedWorthy({ post: cardPost }), false);

  const otherCard = {
    ...bskyPost,
    record: {
      ...bskyPost.record,
      text: "interesting link",
      embed: { $type: "app.bsky.embed.external", external: { uri: "https://example.com/" } },
    },
  };
  assert.deepStrictEqual(bluesky.isFeedWorthy({ post: otherCard }), true);
});

test("github mapEvent keeps releases and foreign merged PRs only", () => {
  const release = github.mapEvent({
    id: "1",
    type: "ReleaseEvent",
    created_at: "2026-07-01T00:00:00Z",
    repo: { name: "kiliankoe/dvb" },
    payload: {
      action: "published",
      release: {
        html_url: "https://github.com/kiliankoe/dvb/releases/v1",
        tag_name: "v1.0.0",
        name: null,
        body: "## Changes\n- fixed <a> handling",
      },
    },
  });
  assert.deepStrictEqual(release?.title, "Released kiliankoe/dvb v1.0.0");
  assert.deepStrictEqual(release?.extra?.repo_name, "kiliankoe/dvb");
  assert.deepStrictEqual(release?.content_html, "<p>## Changes<br>- fixed &lt;a&gt; handling</p>");

  const push = github.mapEvent({
    id: "2",
    type: "PushEvent",
    created_at: "2026-07-01T00:00:00Z",
    repo: { name: "kiliankoe/dvb" },
    payload: {},
  });
  assert.deepStrictEqual(push, null);

  const ownPr = github.mapEvent({
    id: "3",
    type: "PullRequestEvent",
    created_at: "2026-07-01T00:00:00Z",
    repo: { name: "kiliankoe/dvb" },
    payload: {
      action: "closed",
      pull_request: { html_url: "https://x", title: "Fix", merged: true },
    },
  });
  assert.deepStrictEqual(ownPr, null);

  const foreignPr = github.mapEvent({
    id: "4",
    type: "PullRequestEvent",
    created_at: "2026-07-01T00:00:00Z",
    repo: { name: "someoneelse/project" },
    payload: {
      action: "closed",
      pull_request: { html_url: "https://x", title: "Fix a bug", merged: true },
    },
  });
  assert.deepStrictEqual(foreignPr?.title, "Merged PR in someoneelse/project: Fix a bug");
});

test("github releaseNotesHtml truncates long notes", () => {
  assert.deepStrictEqual(github.releaseNotesHtml(null), undefined);
  assert.deepStrictEqual(github.releaseNotesHtml("  "), undefined);
  const long = "x".repeat(600);
  const html = github.releaseNotesHtml(long)!;
  assert.deepStrictEqual(html.includes("…"), true);
  assert.deepStrictEqual(html.length < 520, true);
});

function bookwyrmRssItem(id: string, title: string, pubDate: string, description: string): string {
  return `<item>
  <title><![CDATA[${title}]]></title>
  <link>https://bookwyrm.social/user/kilian/review/${id}</link>
  <guid>https://bookwyrm.social/user/kilian/review/${id}</guid>
  <pubDate>${pubDate}</pubDate>
  <description><![CDATA[${description}]]></description>
</item>`;
}

const bookwyrmRss = `<rss><channel>
${bookwyrmRssItem(
  "101",
  'Review of "I Who Have Never Known Men" (4 stars): None',
  "Mon, 06 Jul 2026 20:00:00 GMT",
  'rated <em><a href="https://bookwyrm.social/book/416044">I Who Have Never Known Men</a></em>: 4 stars',
)}
${bookwyrmRssItem(
  "102",
  "Kilian finished reading I Who Have Never Known Men by Jacqueline Harpman",
  "Mon, 06 Jul 2026 19:00:00 GMT",
  'Kilian finished reading <a href="https://bookwyrm.social/book/416044"><i>I Who Have Never Known Men</i></a>',
)}
${bookwyrmRssItem(
  "103",
  "Kilian started reading I Who Have Never Known Men by Jacqueline Harpman",
  "Wed, 24 Jun 2026 10:00:00 GMT",
  'Kilian started reading <a href="https://bookwyrm.social/book/416044"><i>I Who Have Never Known Men</i></a>',
)}
${bookwyrmRssItem(
  "104",
  "Kilian finished reading Compulsory by Martha Wells\n\n\n\n\n\n(The Murderbot Diaries, #0.5)",
  "Mon, 18 May 2026 10:00:00 GMT",
  'Kilian finished reading <a href="https://bookwyrm.social/book/1437644"><i>Compulsory</i></a>',
)}
${bookwyrmRssItem(
  "105",
  'Review of "Actual Review Book" (3 stars): Mixed feelings',
  "Sun, 17 May 2026 10:00:00 GMT",
  "<p>Long form thoughts about the book.</p>",
)}
</channel></rss>`;

const BOOKWYRM_TAGS = ["title", "link", "guid", "pubDate", "description"];

test("bookwyrm maps ratings with clean titles and drops redundant content", () => {
  const items = parseRssItems(bookwyrmRss, BOOKWYRM_TAGS);
  const rating = bookwyrm.mapRssItem(items[0]);
  assert.deepStrictEqual(rating?.id, "101");
  assert.deepStrictEqual(rating?.title, "I Who Have Never Known Men");
  assert.deepStrictEqual(rating?.extra?.rating, 4);
  assert.deepStrictEqual(rating?.extra?.book_id, "416044");
  assert.deepStrictEqual(rating?.content_html, undefined);
});

test("bookwyrm maps finished-reading with normalized title, skips started", () => {
  const items = parseRssItems(bookwyrmRss, BOOKWYRM_TAGS);
  const finished = bookwyrm.mapRssItem(items[1]);
  assert.deepStrictEqual(finished?.title, "I Who Have Never Known Men by Jacqueline Harpman");
  assert.deepStrictEqual(finished?.extra?.book_id, "416044");
  assert.deepStrictEqual(finished?.content_html, undefined);
  assert.deepStrictEqual(bookwyrm.mapRssItem(items[2]), null);
  const series = bookwyrm.mapRssItem(items[3]);
  assert.deepStrictEqual(series?.title, "Compulsory by Martha Wells");
});

test("bookwyrm keeps real review text", () => {
  const items = parseRssItems(bookwyrmRss, BOOKWYRM_TAGS);
  const review = bookwyrm.mapRssItem(items[4]);
  assert.deepStrictEqual(review?.title, "Actual Review Book");
  assert.deepStrictEqual(review?.extra?.rating, 3);
  assert.deepStrictEqual(review?.content_html?.includes("<strong>Mixed feelings</strong>"), true);
  assert.deepStrictEqual(review?.content_html?.includes("Long form thoughts"), true);
});

test("bookwyrm collapses rating + finished-reading of the same book", () => {
  const items = parseRssItems(bookwyrmRss, BOOKWYRM_TAGS)
    .map((item) => bookwyrm.mapRssItem(item))
    .filter((item) => item !== null);
  const byId = Object.fromEntries(items.map((item) => [item.id, item]));
  bookwyrm.collapseFinishedIntoRatings(byId);
  // the finished item is absorbed by the rating, which carries everything
  assert.deepStrictEqual(byId["102"].collapsed_into, "101");
  assert.deepStrictEqual(byId["101"].title, "I Who Have Never Known Men by Jacqueline Harpman");
  // a lone finished item stays untouched
  assert.deepStrictEqual(byId["104"].collapsed_into, undefined);
});

const letterboxdRss = `<rss><channel>
<item>
  <title>Dune: Part Three, 2026 - ★★★★½</title>
  <link>https://letterboxd.com/kiliankoe/film/dune-part-three/</link>
  <guid isPermaLink="false">letterboxd-watch-123456789</guid>
  <pubDate>Sat, 25 Jul 2026 04:00:00 +1200</pubDate>
  <letterboxd:watchedDate>2026-07-24</letterboxd:watchedDate>
  <letterboxd:rewatch>Yes</letterboxd:rewatch>
  <letterboxd:filmTitle>Dune: Part Three</letterboxd:filmTitle>
  <letterboxd:filmYear>2026</letterboxd:filmYear>
  <letterboxd:memberRating>4.5</letterboxd:memberRating>
  <letterboxd:memberLike>Yes</letterboxd:memberLike>
  <tmdb:movieId>1234567</tmdb:movieId>
  <description><![CDATA[<p><img src="https://a.ltrbxd.com/poster.jpg"/></p><p>Stunning.</p>]]></description>
</item>
</channel></rss>`;

test("letterboxd maps diary entries with poster and rating", () => {
  const items = parseRssItems(letterboxdRss, [
    "title",
    "link",
    "guid",
    "pubDate",
    "description",
    "letterboxd:filmTitle",
    "letterboxd:filmYear",
    "letterboxd:memberRating",
    "letterboxd:watchedDate",
    "letterboxd:rewatch",
    "letterboxd:memberLike",
    "tmdb:movieId",
  ]);
  const item = letterboxd.mapRssItem(items[0]);
  assert.deepStrictEqual(item?.title, "Dune: Part Three (2026)");
  assert.deepStrictEqual(item?.extra?.rating, 4.5);
  assert.deepStrictEqual(item?.extra?.rewatch, true);
  assert.deepStrictEqual(item?.extra?.liked, true);
  assert.deepStrictEqual(item?.extra?.tmdb_url, "https://www.themoviedb.org/movie/1234567");
  assert.deepStrictEqual(item?.media, [
    { url: "https://a.ltrbxd.com/poster.jpg", alt: "Dune: Part Three" },
  ]);
  assert.deepStrictEqual(item?.content_html?.includes("Stunning"), true);
  assert.deepStrictEqual(item?.content_html?.includes("<img"), false);
  assert.deepStrictEqual(item?.date, "2026-07-24T00:00:00.000Z");
});

test("generate-content renders markdown with also_on for merged items", () => {
  const md = itemToMarkdown(
    "mastodon",
    {
      id: "114882259",
      date: "2026-07-25T10:11:12.000Z",
      url: "https://chaos.social/@kilian/114882259",
      content_html: "<p>hi</p>",
      stats: { favs: 3 },
    },
    [
      {
        network: "bluesky",
        url: "https://bsky.app/profile/kilian.io/post/3kxyz",
        stats: { likes: 2 },
      },
    ],
  );
  assert.deepStrictEqual(
    md.includes('origin_url = "https://chaos.social/@kilian/114882259"'),
    true,
  );
  assert.deepStrictEqual(md.includes('also_on = [{ network = "bluesky"'), true);
  assert.deepStrictEqual(md.includes('source = "mastodon"'), true);
  assert.deepStrictEqual(safeSlug("letterboxd-watch-123456789"), "letterboxd-watch-123456789");
  assert.deepStrictEqual(safeSlug("at://weird/UPPER"), "at-weird-upper");
});
