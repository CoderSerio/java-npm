import { rm } from "node:fs/promises";
import { build } from "vitepress";

// VitePress MPA builds leave removed routes and assets in the output directory.
await rm(new URL("../../.site-build/", import.meta.url), { recursive: true, force: true });
await build();
