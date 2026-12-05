"""Build the GitHub Pages site from its HTML and the repository's Markdown docs."""

import json
import os
from pathlib import Path
import re
import shutil
from string import Template
from xml.etree import ElementTree as ET

import markdown
from markdown.extensions.toc import slugify

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = ROOT / ".site-build"
BASE = "https://coderserio.github.io/java-npm/"
LANGS = ("en", "zh-CN")
TOPICS = {
    "docs/": (
        "cli",
        ("Command reference", "命令速查"),
        (
            "Look up jpm commands, aliases and options for Spring Boot development.",
            "查看 jpm 的全部命令、别名、常用参数及 PowerShell 用法。",
        ),
    ),
    "docs/configuration/": (
        "configuration",
        ("Configuration", "项目配置"),
        (
            "Configure Maven dependencies, the project JDK and HTTPS download mirrors.",
            "配置 Maven 依赖、项目使用的 JDK 和 HTTPS 下载镜像。",
        ),
    ),
    "docs/troubleshooting/": (
        "troubleshooting",
        ("Troubleshooting", "故障排查"),
        (
            "Diagnose installation, Java selection, Maven and development server errors.",
            "排查安装、JDK 选择、Maven 构建和开发服务的问题。",
        ),
    ),
}
ROUTES = ("", "guide/", *TOPICS)
HEADER = Template((HERE / "header.html").read_text())
DOCS = Template((HERE / "docs.html").read_text())


def route(lang, section):
    return ("zh/" if lang == "zh-CN" else "") + section


def absolute(lang, section):
    return BASE + route(lang, section)


def current(active):
    return ' aria-current="page"' if active else ""


def header(lang, section, assets):
    zh = lang == "zh-CN"
    home = assets + route(lang, "")
    stars = os.getenv("REPO_STARS", "")
    return HEADER.substitute(
        assets=assets,
        home=home,
        guide=home + "guide/",
        docs=home + "docs/",
        home_label="jpm 首页" if zh else "jpm home",
        navigation="主导航" if zh else "Main navigation",
        github_label="GitHub 仓库星标" if zh else "GitHub stars",
        stars=stars if re.fullmatch(r"[0-9]+", stars) else "",
        language_label="选择语言" if zh else "Select language",
        guide_label="快速上手" if zh else "Quick start",
        docs_label="文档" if zh else "Docs",
        guide_current=current(section == "guide/"),
        docs_current=(
            ' aria-current="location"'
            if section.startswith("docs/") and section != "docs/"
            else current(section == "docs/")
        ),
        en=assets + route("en", section),
        zh=assets + route("zh-CN", section),
        en_current=current(not zh),
        zh_current=current(zh),
    )


def markdown_file(stem, lang):
    return stem + (".zh-CN" if lang == "zh-CN" else "") + ".md"


COMMAND_HEADING = re.compile(r"^### `(jpm(?: [a-z-]+)*)`$", re.MULTILINE)


def command_id(name):
    return "cmd-" + slugify(name.removeprefix("jpm ").lstrip("-"), "-")


def command_names(lang):
    source = (ROOT / "docs" / markdown_file("cli", lang)).read_text()
    names = COMMAND_HEADING.findall(source)
    return sorted(names, key=lambda name: name.removeprefix("jpm ").lstrip("-"))


def render_docs(lang, section, assets, directory, commands):
    idx = LANGS.index(lang)
    stem, titles, summaries = TOPICS[section]
    source = (ROOT / "docs" / markdown_file(stem, lang)).read_text()
    # Relative links in the repo are sibling Markdown files. Publish absolute
    # documentation URLs so links also work when a reader downloads index.md.
    links = {
        markdown_file(data[0], language): absolute(language, path)
        for path, data in TOPICS.items()
        for language in LANGS
    }
    links["../SECURITY.md"] = "https://github.com/CoderSerio/java-npm/security/policy"

    def published_link(match):
        return "](" + links.get(match[1], match[1]) + match[2] + ")"

    source = re.sub(r"\]\(([^\s)#]+)(#[^\s)]*|)\)", published_link, source)
    (directory / "index.md").write_text(source)
    local_source = source.replace(BASE, assets)
    if section == "docs/":
        local_source = COMMAND_HEADING.sub(
            lambda match: match[0] + " {#" + command_id(match[1]) + "}", local_source
        )
    body = markdown.markdown(
        local_source, extensions=["tables", "fenced_code", "attr_list", "toc"]
    )
    topics = "".join(
        f'<li><a href="{assets}{route(lang, path)}"{current(path == section)}>'
        f"{data[1][idx]}</a></li>"
        for path, data in TOPICS.items()
    )
    alternates = "".join(
        f'<link rel="alternate" hreflang="{code}" href="{absolute(language, section)}">'
        for code, language in [("en", "en"), ("zh-CN", "zh-CN"), ("x-default", "en")]
    )
    command_page = "" if section == "docs/" else assets + route(lang, "docs/")
    return DOCS.substitute(
        lang=lang,
        title=titles[idx],
        description=summaries[idx],
        canonical=absolute(lang, section),
        base=BASE,
        assets=assets,
        alternates=alternates,
        topics=topics,
        index_label=("Command index", "命令索引")[idx],
        command_links="".join(
            f'<li><a href="{command_page}#{command_id(name)}"><code>{name.removeprefix("jpm ")}</code></a></li>'
            for name in commands
        ),
        content=body,
        skip=("Skip to content", "跳到正文")[idx],
        docs_label=("Docs", "文档")[idx],
    )


def build():
    shutil.copytree(ROOT / "site", OUT, dirs_exist_ok=True)
    sitemap = ET.Element(
        "urlset",
        {
            "xmlns": "http://www.sitemaps.org/schemas/sitemap/0.9",
            "xmlns:xhtml": "http://www.w3.org/1999/xhtml",
        },
    )
    index = [
        "# jpm",
        "",
        "> An npm-style CLI for new single-module Spring Boot MVC projects. "
        "Install java-npm-cli with Node.js 22+ on Windows, macOS or Linux. "
        "Maven resolves Java dependencies and builds the executable JAR.",
    ]
    for lang in LANGS:
        idx = LANGS.index(lang)
        index += [
            "",
            "## " + ("English", "简体中文")[idx],
            "",
            f"- [{('Quick start', '快速上手')[idx]}]({absolute(lang, 'guide/')})",
        ]
        commands = command_names(lang)
        for section in ROUTES:
            path = route(lang, section)
            directory = OUT / path
            directory.mkdir(parents=True, exist_ok=True)
            assets = "../" * path.count("/") or "./"
            page = directory / "index.html"
            if section in TOPICS:
                html = render_docs(lang, section, assets, directory, commands)
                _, names, summaries = TOPICS[section]
                index.append(
                    f"- [{names[idx]}]({absolute(lang, section)}index.md): {summaries[idx]}"
                )
            else:
                html = page.read_text()
            assert html.count("<!-- site-header -->") == 1
            html = html.replace("<!-- site-header -->", header(lang, section, assets))
            url = absolute(lang, section)
            schema = {"@context": "https://schema.org", "url": url, "inLanguage": lang}
            if not section:
                schema.update(
                    {
                        "@type": ["SoftwareApplication", "SoftwareSourceCode"],
                        "name": "jpm",
                        "applicationCategory": "DeveloperApplication",
                        "operatingSystem": ["Windows", "macOS", "Linux"],
                        "softwareRequirements": "Node.js >=22",
                        "codeRepository": "https://github.com/CoderSerio/java-npm",
                    }
                )
            else:
                schema.update(
                    {
                        "@type": "TechArticle",
                        "headline": re.search(r"<title>(.*?)</title>", html)[1],
                    }
                )
            metadata = (
                f'<link rel="sitemap" type="application/xml" href="{assets}sitemap.xml">\n'
                f'<script type="application/ld+json">{json.dumps(schema, ensure_ascii=False)}</script>'
            )
            page.write_text(html.replace("</head>", metadata + "\n</head>"))
            node = ET.SubElement(sitemap, "url")
            ET.SubElement(node, "loc").text = url
            for code, language in [
                ("en", "en"),
                ("zh-CN", "zh-CN"),
                ("x-default", "en"),
            ]:
                ET.SubElement(
                    node,
                    "xhtml:link",
                    rel="alternate",
                    hreflang=code,
                    href=absolute(language, section),
                )
    ET.indent(sitemap)
    ET.ElementTree(sitemap).write(
        OUT / "sitemap.xml", encoding="utf-8", xml_declaration=True
    )
    (OUT / "llms.txt").write_text("\n".join(index) + "\n")


if __name__ == "__main__":
    build()
