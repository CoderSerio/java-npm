"""Check the published navigation, fragment links and crawler entry points."""

from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import urldefrag, urljoin
from xml.etree import ElementTree as ET

BASE = "https://coderserio.github.io/java-npm/"
OUT = Path(__file__).resolve().parents[2] / ".site-build"


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.links = []
        self.ids = set()
        self.canonical = []
        self.alternates = {}
        self.menu = []
        self.content_links = []
        self.in_header = False
        self.in_command_index = False
        self.command_links = []
        self.command_headings = set()
        self.feed(path.read_text())

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.add(attrs["id"])
        if tag == "header" and attrs.get("class") == "site-header":
            self.in_header = True
        if tag == "details":
            self.in_command_index = attrs.get("class") == "command-index"
        if tag == "a" and self.in_command_index:
            self.command_links.append(attrs["href"])
        if tag == "h3" and attrs.get("id", "").startswith("cmd-"):
            self.command_headings.add(attrs["id"])
        if tag == "a" and self.in_header:
            self.menu.append(attrs["href"])
        if tag == "a" and not self.in_header and "href" in attrs:
            self.content_links.append(attrs["href"])
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical.append(attrs["href"])
        if tag == "link" and "hreflang" in attrs:
            self.alternates[attrs["hreflang"]] = attrs["href"]
        self.links.extend(attrs[key] for key in ("href", "src") if key in attrs)

    def handle_endtag(self, tag):
        if tag == "details":
            self.in_command_index = False
        if tag == "header":
            self.in_header = False


pages = {}
for path in OUT.rglob("index.html"):
    url = urljoin(BASE, path.relative_to(OUT).as_posix().removesuffix("index.html"))
    pages[url] = Page(path)
sitemap = ET.parse(OUT / "sitemap.xml")
urls = sitemap.findall("{*}url")
assert {node.findtext("{*}loc") for node in urls} == set(pages)
for node in urls:
    url = node.findtext("{*}loc")
    page = pages[url]
    assert page.canonical == [url], url
    assert page.alternates == {
        link.get("hreflang"): link.get("href") for link in node.findall("{*}link")
    }, url
    assert set(page.alternates) == {"en", "zh-CN", "x-default"}, url
    for alternate in page.alternates.values():
        assert pages[alternate].alternates == page.alternates, alternate
    home = BASE + ("zh/" if url.startswith(BASE + "zh/") else "")
    assert [urljoin(url, link) for link in page.menu] == [
        home,
        home + "guide/",
        home + "docs/",
        "https://github.com/CoderSerio/java-npm",
        page.alternates["en"],
        page.alternates["zh-CN"],
    ], url
    for link in page.content_links:
        target, _ = urldefrag(urljoin(url, link))
        if target in pages:
            assert target.startswith(BASE + "zh/") == url.startswith(BASE + "zh/"), (
                url,
                link,
            )
    if url.startswith(home + "docs/"):
        reference = home + "docs/"
        fragments = []
        for link in page.command_links:
            target, fragment = urldefrag(urljoin(url, link))
            assert target == reference, (url, link)
            fragments.append(fragment)
        headings = pages[reference].command_headings
        assert headings and headings == pages[BASE + "docs/"].command_headings, (
            reference
        )
        assert fragments == sorted(
            headings, key=lambda key: key.removeprefix("cmd-")
        ), url
    for link in page.links:
        target, fragment = urldefrag(urljoin(url, link))
        assert "/blob/HEAD/docs/" not in target and "/blob/main/docs/" not in target, (
            url,
            link,
        )
        if not target.startswith(BASE):
            continue
        if target in pages:
            assert not fragment or fragment in pages[target].ids, (url, link)
        else:
            assert (OUT / target.removeprefix(BASE)).is_file(), (url, link)
for link in re.findall(r"\]\((.*?)\)", (OUT / "llms.txt").read_text()):
    assert link in pages or (
        link.startswith(BASE) and (OUT / link.removeprefix(BASE)).is_file()
    ), link
print(
    f"Checked {len(pages)} pages, their shared navigation, internal links, sitemap and llms.txt."
)
