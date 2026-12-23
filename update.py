#!/usr/bin/env python3
"""マガジンのRSSから新着記事を取り込み、data.js を更新する（標準ライブラリのみ）。

使うのは robots.txt で許可されているRSSと記事ページだけ。/api/ は使わない。
記事本文は保存しない。取得済みの記事は data.js に残り、蓄積されていく。
"""
import json
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from pathlib import Path

MAGAZINE = "https://note.com/hiroheart/m/m86a3d97d435b"
OUT = Path(__file__).with_name("data.js")
EXCLUDE = Path(__file__).with_name("exclude.txt")
PREFIX = "window.DATA = "
AREAS = ["川西", "池田", "猪名川", "宝塚", "箕面", "伊丹", "豊中", "能勢", "北摂"]
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


class Article(HTMLParser):
    """本文(#note-body)の文字とリンク、ハッシュタグを取り出す。"""

    def __init__(self):
        super().__init__()
        self.depth = 0
        self.text, self.links, self.tags = [], [], []
        self.has_body = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        href = a.get("href") or ""
        if "/hashtag/" in href:
            name = urllib.parse.unquote(href.split("/hashtag/", 1)[1].split("?")[0])
            if name not in self.tags:
                self.tags.append(name)
        if a.get("id") == "note-body":
            self.depth, self.has_body = 1, True
            return
        if self.depth:
            if tag not in VOID:
                self.depth += 1
            for url in (href, a.get("data-src") or ""):
                if url.startswith("https://note.com/"):
                    self.links.append(url)

    def handle_endtag(self, tag):
        if self.depth and tag not in VOID:
            self.depth -= 1

    def handle_data(self, data):
        if self.depth:
            self.text.append(data)


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "magazine-portal-updater"})
    with urllib.request.urlopen(req, timeout=30) as res:
        return res.read().decode("utf-8")


def urlname(url):
    return urllib.parse.urlparse(url).path.strip("/").split("/")[0]


def excluded():
    """exclude.txt を読み、(除外する執筆者ID, 除外する記事URL) を返す。"""
    users, urls = set(), set()
    lines = EXCLUDE.read_text(encoding="utf-8-sig").splitlines() if EXCLUDE.exists() else []
    for line in lines:
        value = line.split("#")[0].strip()
        if not value:
            continue
        if "/n/" in value:  # 記事のURL
            urls.add(value.split("?")[0].rstrip("/"))
        else:  # note ID、プロフィールのURL、独自ドメイン
            value = re.sub(r"^https?://", "", value).removeprefix("note.com/")
            users.add(value.lstrip("@").split("?")[0].strip("/").lower())
    return users, urls


def child(item, name):
    return next((c.text or "" for c in item if c.tag.split("}")[-1] == name), "")


def main():
    old = {}
    if OUT.exists():
        body = OUT.read_text(encoding="utf-8").removeprefix(PREFIX).rstrip().rstrip(";")
        old = {a["url"]: a for a in json.loads(body)["articles"]}

    items = ET.fromstring(get(MAGAZINE + "/rss")).findall(".//item")
    if not items:
        raise SystemExit("RSSに記事がありません。data.js は変更しません。")

    skip_users, skip_urls = excluded()
    failed = 0
    for item in items:
        url = child(item, "link")
        parsed = urllib.parse.urlparse(url)
        # 独自ドメインのnoteはドメイン名を執筆者のIDにする
        custom = parsed.netloc != "note.com"
        author = parsed.netloc if custom else urlname(url)
        if author.lower() in skip_users or url in skip_urls:
            continue
        if url in old and not old[url].get("partial"):
            continue
        time.sleep(1.5)
        page = Article()
        partial = False
        try:
            page.feed(get(url))
            if not page.has_body:
                raise ValueError("本文が見つかりません")
        except (OSError, ValueError) as e:
            # RSSの情報だけで載せ、次回の実行でタグとリンクを再取得する
            print(f"partial {url}: {e}")
            page, partial = Article(), True
            failed += 1
        author_url = f"https://{author}" if custom else f"https://note.com/{author}"
        searchable = " ".join([child(item, "title"), *page.text, *page.tags])
        linked = {urlname(u) for u in page.links}
        old[url] = {
            "url": url,
            "title": child(item, "title"),
            "author": author,
            "authorUrl": author_url,
            "partial": partial,
            "authorName": child(item, "creatorName"),
            "authorIcon": child(item, "creatorImage"),
            "image": child(item, "thumbnail"),
            "date": parsedate_to_datetime(child(item, "pubDate")).isoformat(),
            "tags": page.tags,
            "areas": [a for a in AREAS if a in searchable],
            # 本文からリンクしている他の note ユーザー
            "links": sorted(u for u in linked - {author, "embed", "hashtag", "m", "n", "info", ""} if re.fullmatch(r"\w+", u)),
        }

    # 取得済みのデータからも除外し、除外した人へのリンクも消す
    articles = [a for a in old.values() if a["author"].lower() not in skip_users and a["url"] not in skip_urls]
    for a in articles:
        a["links"] = [u for u in a["links"] if u.lower() not in skip_users]
    articles.sort(key=lambda a: a["date"], reverse=True)
    data = json.dumps({"magazine": MAGAZINE, "articles": articles}, ensure_ascii=False, indent=1)
    OUT.write_text(PREFIX + data + ";\n", encoding="utf-8")
    print(f"{len(articles)}件を保存（うち今回タグ未取得 {failed}件）")


if __name__ == "__main__":
    main()
