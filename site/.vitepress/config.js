import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitepress";
import { base, origin, topics, translations, publishedMarkdown, commandId } from "./routes.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const heroStart = `const root=document.documentElement;root.classList.add('js');if(matchMedia('(prefers-reduced-motion: reduce)').matches)root.classList.add('hero-done');window.heroFallback=setTimeout(()=>root.classList.add('hero-done'),2500)`;
const docsFile = (topic, zh) => join(root, "docs", topic.source + (zh ? ".zh-CN.md" : ".md"));
const snapshot = process.env.REPO_STARS ?? "";

export default defineConfig({
  title: "jpm",
  titleTemplate: false,
  base,
  mpa: true,
  appearance: false,
  outDir: join(root, ".site-build"),
  locales: { root: { label: "English", lang: "en" }, zh: { label: "简体中文", lang: "zh-CN" } },
  themeConfig: { stars: /^\d+$/.test(snapshot) ? snapshot : "" },
  head: [
    ["meta", { name: "theme-color", content: "#07080b" }],
    ["meta", { name: "color-scheme", content: "dark" }],
    ["link", { rel: "icon", href: base + "icon.png" }],
    ["link", { rel: "sitemap", type: "application/xml", href: base + "sitemap.xml" }],
  ],
  vite: { server: { fs: { allow: [root] } } },
  markdown: {
    anchor: { permalink: false },
    config(md) {
      md.core.ruler.before("block", "published-doc-links", (state) => {
        state.src = publishedMarkdown(state.src).replaceAll(origin + base, "/");
      });
      // Keep the fragment URLs published by the original Markdown renderer.
      md.core.ruler.after("inline", "published-heading-ids", ({ tokens }) => {
        const oldIds = {
          "jpm 命令速查": "jpm",
          项目配置: "_1",
          故障排查: "_1",
        };
        for (const [i, token] of tokens.entries()) {
          if (token.type !== "heading_open") continue;
          const heading = tokens[i + 1];
          const name = heading.children?.[0];
          // Translated headings carry the English section ID as an HTML anchor, which GitHub also resolves.
          const anchor = name?.type === "html_inline" && /^<a id="([a-z0-9-]+)">$/.exec(name.content);
          if (anchor && heading.children[1]?.content === "</a>") {
            token.attrSet("id", anchor[1]);
            heading.children.splice(0, 2);
            heading.content = heading.content.replace(/^<a id="[a-z0-9-]+"><\/a>/, "");
          } else if (
            token.tag === "h3" &&
            name?.type === "code_inline" &&
            /^jpm(?: [a-z-]+)*$/.test(name.content)
          ) {
            token.attrSet("id", commandId(name.content));
          } else if (Object.hasOwn(oldIds, heading.content)) {
            token.attrSet("id", oldIds[heading.content]);
          }
        }
      });
    },
  },
  transformPageData(page) {
    const path = page.relativePath.replace(/index\.md$/, "");
    const home = path === "" || path === "zh/";
    const url = origin + base + path;
    const schema = home
      ? {
          "@type": ["SoftwareApplication", "SoftwareSourceCode"],
          name: "jpm",
          alternateName: ["java-npm", "java-npm-cli"],
          applicationCategory: "DeveloperApplication",
          operatingSystem: ["Windows", "macOS", "Linux"],
          softwareRequirements: "Node.js >=22",
          codeRepository: "https://github.com/CoderSerio/java-npm",
        }
      : { "@type": "TechArticle", headline: page.title };
    page.frontmatter.head = [
      ["link", { rel: "canonical", href: url }],
      ...Object.entries(translations(path)).map(([hreflang, href]) => [
        "link",
        { rel: "alternate", hreflang, href: origin + href },
      ]),
      ["meta", { property: "og:type", content: home ? "website" : "article" }],
      ["meta", { property: "og:site_name", content: "jpm" }],
      ["meta", { property: "og:locale", content: path.startsWith("zh/") ? "zh_CN" : "en_US" }],
      ["meta", { property: "og:title", content: page.title }],
      ["meta", { property: "og:description", content: page.description }],
      ["meta", { property: "og:url", content: url }],
      ["meta", { property: "og:image", content: origin + base + "social.png" }],
      ["meta", { name: "twitter:card", content: "summary_large_image" }],
      [
        "script",
        { type: "application/ld+json" },
        JSON.stringify({
          "@context": "https://schema.org",
          url,
          inLanguage: path.startsWith("zh/") ? "zh-CN" : "en",
          ...schema,
        }),
      ],
    ];
    if (path.includes("docs/"))
      page.frontmatter.head.push([
        "link",
        { rel: "alternate", type: "text/markdown", href: "index.md" },
      ]);
    if (home)
      page.frontmatter.head.push(
        [
          "link",
          {
            rel: "preload",
            as: "font",
            type: "font/woff2",
            crossorigin: "",
            href: base + "fonts/geist-latin.woff2",
          },
        ],
        ["meta", { property: "og:image:alt", content: page.title }],
        ["script", {}, heroStart],
      );
  },
  transformHead({ pageData }) {
    const scripts = ["app.js"];
    if (["index.md", "zh/index.md"].includes(pageData.relativePath)) scripts.push("hero.js");
    return scripts.map((file) => ["script", { defer: "", src: base + file }]);
  },
  // An MPA build never hydrates, but VitePress leaves the 404 body empty, so put the rendered page back.
  transformHtml(html, id, { page, content }) {
    if (page !== "404.md") return html;
    return html
      .replace('<div id="app"></div>', `<div id="app">${content}</div>`)
      .replace("<title>404</title>", "<title>Page not found · jpm</title>");
  },
  sitemap: {
    hostname: origin + base,
    transformItems: (items) =>
      items.map((item) => ({
        ...item,
        links: Object.entries(translations(item.url)).map(([lang, href]) => ({
          lang,
          url: origin + href,
        })),
      })),
  },
  buildEnd({ outDir }) {
    const index = [
      "# jpm",
      "",
      "> An npm-style CLI for Spring Boot Maven projects: create a Spring Boot app with jpm create. Since 0.1.0-alpha.4, jpm init adopts existing projects including multi-module builds, and pom.xml is the source of truth: jpm add, remove and update edit it, and package.json keeps a read-only copy of its dependencies. Check jpm --version and jpm --help before choosing commands.",
    ];
    for (const zh of [false, true]) {
      const prefix = zh ? "zh/" : "";
      index.push(
        "",
        zh ? "## 简体中文" : "## English",
        "",
        `- [${zh ? "快速上手" : "Quick start"}](${origin + base + prefix}guide/)`,
      );
      for (const topic of topics) {
        const path = prefix + topic.path + "index.md";
        writeFileSync(
          resolve(outDir, path),
          publishedMarkdown(readFileSync(docsFile(topic, zh), "utf8")),
        );
        index.push(`- [${zh ? topic.zh : topic.en}](${origin + base + path})`);
      }
    }
    writeFileSync(join(outDir, "llms.txt"), index.join("\n") + "\n");
  },
});
