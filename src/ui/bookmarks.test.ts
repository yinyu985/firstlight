import { describe, expect, it } from "vitest";
import { countBookmarkUrls, createBookmarkIndex, getBookmarkTitle, searchBookmarkIndex } from "./bookmarks";

describe("bookmark titles", () => {
  it("preserves user titles and distinguishes unnamed folders", () => {
    expect(getBookmarkTitle({ title: " 虎扑 ", url: "https://bbs.hupu.com" })).toBe(" 虎扑 ");
    expect(getBookmarkTitle({ title: "", children: [] })).toBe("UNTITLED");
  });

  it.each([
    ["https://FOO.HUPU.COM.:8443/topic", "hupu"],
    ["https://news.bbc.co.uk/world", "bbc"],
    ["https://alice.github.io/page", "alice"],
    ["https://www.city.kawasaki.jp", "city"],
    ["https://co.uk", "co.uk"],
    ["http://nas.home.arpa", "nas.home.arpa"],
    ["https://api.team.internal", "api.team.internal"],
    ["https://www.食狮.公司.cn", "食狮"],
    ["https://hupu.com@evil.com", "evil"],
    ["http://[::1]:8080/page", "[::1]"],
    ["data:text/plain,hello", "data:text/plain,hello"],
    ["not a URL", "not a URL"]
  ])("infers an unnamed link's display title from %s", (url, title) => {
    expect(getBookmarkTitle({ title: " \t ", url })).toBe(title);
  });
});

describe("bookmark search", () => {
  it("indexes display titles, URLs and parent paths without editing the original tree", () => {
    const item = { title: "", url: "https://xn--bcher-kva.de/guide" };
    const tree = [
      { title: "Work", children: [{ title: "Docs", children: [item] }] },
      { title: "Guide", url: "https://other.test" }
    ];
    const index = createBookmarkIndex(tree);
    expect(searchBookmarkIndex(index, " WORK ").results).toMatchObject([{ path: "Work / Docs", item }]);
    expect(searchBookmarkIndex(index, "bücher").results[0].item).toBe(item);
    expect(item.title).toBe("");
    expect(searchBookmarkIndex(index, "guide").results).toHaveLength(2);
    expect(searchBookmarkIndex(index, "   ").results).toEqual([]);
    expect(countBookmarkUrls(tree)).toBe(2);
  });

  it("limits results, not the number of searchable entries", () => {
    const entries = Array.from({ length: 100_000 }, (_, i) => ({ title: `Bookmark ${i}`, url: `https://example.test/${i}` }));
    const index = createBookmarkIndex(entries);
    const result = searchBookmarkIndex(index, "Bookmark");
    expect(result.results).toHaveLength(80);
    expect(result.truncated).toBe(true);
    expect(searchBookmarkIndex(index, "Bookmark 99999")).toMatchObject({ results: [{ item: entries[99_999] }], truncated: false });
  });
});
