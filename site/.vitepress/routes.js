export const base = "/java-npm/";
export const origin = "https://coderserio.github.io";
export const topics = [
  { path: "docs/", source: "cli", en: "Command reference", zh: "命令速查" },
  { path: "docs/configuration/", source: "configuration", en: "Configuration", zh: "项目配置" },
  {
    path: "docs/troubleshooting/",
    source: "troubleshooting",
    en: "Troubleshooting",
    zh: "故障排查",
  },
];

export function commandId(name) {
  return "cmd-" + name.replace(/^jpm /, "").replace(/^--/, "").replaceAll(" ", "-");
}

export function translations(path) {
  const section = path.replace(/^zh\//, "");
  return { en: base + section, "zh-CN": base + "zh/" + section, "x-default": base + section };
}

export function publishedMarkdown(source) {
  const urls = new Map([
    ["../SECURITY.md", "https://github.com/CoderSerio/java-npm/security/policy"],
  ]);
  for (const topic of topics) {
    urls.set(topic.source + ".md", origin + base + topic.path);
    urls.set(topic.source + ".zh-CN.md", origin + base + "zh/" + topic.path);
  }
  return source.replace(/\]\(([^\s)#]+)(#[^\s)]*|)\)/g, (original, target, hash) =>
    urls.has(target) ? "](" + urls.get(target) + hash + ")" : original,
  );
}
