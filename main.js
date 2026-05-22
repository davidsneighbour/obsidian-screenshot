"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// main.ts
var main_exports = {};
__export(main_exports, {
  default: () => ScreenshotLinkPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var import_node_child_process = require("child_process");
var path = __toESM(require("path"));
var DEFAULT_SETTINGS = {
  nodePath: "",
  scriptPath: "../../scripts/screenshot.ts",
  outputDir: "assets/screenshots",
  width: 1800,
  height: 900,
  format: "png",
  quality: 90,
  altTemplate: "Screenshot of {hostname}"
};
function findLinkAtCursor(line, cursorCh) {
  const mdLinkRegex = /\[([^\]]+)\]\(([^()\s]+)\)/g;
  for (const match of line.matchAll(mdLinkRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (cursorCh >= start && cursorCh <= end) {
      return { url: match[2], start, end };
    }
  }
  const angleRegex = /<((?:https?:\/\/)[^>\s]+)>/g;
  for (const match of line.matchAll(angleRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (cursorCh >= start && cursorCh <= end) {
      return { url: match[1], start, end };
    }
  }
  const bareRegex = /((?:https?:\/\/)[^\s)>\]}]+)/g;
  for (const match of line.matchAll(bareRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (cursorCh >= start && cursorCh <= end) {
      return { url: match[1], start, end };
    }
  }
  return null;
}
function buildArgs(settings, absOutDir, url) {
  const args = [
    settings.scriptPath,
    "--url",
    url,
    "--outDir",
    absOutDir,
    "--width",
    String(settings.width),
    "--height",
    String(settings.height),
    "--format",
    settings.format,
    "--quality",
    String(settings.quality)
  ];
  return args;
}
async function ensureOutputDir(app, relDir) {
  const adapter = app.vault.adapter;
  const abs = path.join(adapter.basePath, relDir);
  try {
    const fs = require("fs");
    if (!fs.existsSync(abs)) fs.mkdirSync(abs, { recursive: true });
    return abs;
  } catch (e) {
    if (!await app.vault.adapter.exists(relDir)) {
      await app.vault.createFolder(relDir);
    }
    const basePath = app.vault.adapter.basePath;
    return path.join(basePath, relDir);
  }
}
function insertImageAfterLink(view, linkLine, vaultRelImagePath, alt) {
  const editor = view.editor;
  const imageMd = `![${alt}](${vaultRelImagePath})`;
  editor.replaceRange(`

${imageMd}
`, { line: linkLine + 1, ch: 0 });
}
function altFromTemplate(tpl, url) {
  try {
    const u = new URL(url);
    return tpl.replaceAll("{hostname}", u.hostname);
  } catch {
    return tpl.replaceAll("{hostname}", "website");
  }
}
var ScreenshotLinkPlugin = class extends import_obsidian.Plugin {
  settings = { ...DEFAULT_SETTINGS };
  async onload() {
    await this.loadSettings();
    this.addSettingTab(new ScreenshotLinkSettingTab(this.app, this));
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, view) => {
        const mdView = this.app.workspace.getActiveViewOfType(import_obsidian.MarkdownView);
        if (!mdView) return;
        const cursor = editor.getCursor();
        const lineText = editor.getLine(cursor.line);
        const found = findLinkAtCursor(lineText, cursor.ch);
        if (!found) return;
        menu.addItem((item) => {
          item.setTitle("Create screenshot").setIcon("image-file").onClick(async () => {
            try {
              if (!this.settings.scriptPath) {
                new import_obsidian.Notice("Screenshot script path is not configured.");
                return;
              }
              const url = found.url;
              const absDir = await ensureOutputDir(this.app, this.settings.outputDir);
              const args = buildArgs(this.settings, absDir, url);
              const nodeExec = this.settings.nodePath || process.execPath;
              const child = (0, import_node_child_process.spawn)(nodeExec, args, { stdio: ["ignore", "pipe", "pipe"] });
              let stdout = "";
              let stderr = "";
              child.stdout.on("data", (d) => {
                stdout += d.toString();
              });
              child.stderr.on("data", (d) => {
                stderr += d.toString();
              });
              child.on("error", (err) => {
                console.error(err);
                new import_obsidian.Notice(`Failed to launch screenshot script: ${String(err.message || err)}`);
              });
              child.on("close", (code) => {
                if (code !== 0) {
                  console.error(stderr || stdout);
                  new import_obsidian.Notice(`Screenshot script exited with code ${code}. Check console for details.`);
                  return;
                }
                const lines = stdout.trim().split(/\r?\n/);
                const absImagePath = lines[lines.length - 1]?.trim();
                if (!absImagePath) {
                  new import_obsidian.Notice("Screenshot script did not return a file path.");
                  return;
                }
                const vaultBase = this.app.vault.adapter.basePath;
                let rel = path.relative(vaultBase, absImagePath);
                rel = rel.split(path.sep).join("/");
                const alt = altFromTemplate(this.settings.altTemplate, url);
                insertImageAfterLink(mdView, cursor.line, rel, alt);
                new import_obsidian.Notice("Screenshot inserted.");
              });
            } catch (e) {
              console.error(e);
              new import_obsidian.Notice("Unexpected error while creating screenshot. See console for details.");
            }
          });
        });
      })
    );
  }
  onunload() {
  }
  async loadSettings() {
    const data = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
};
var ScreenshotLinkSettingTab = class extends import_obsidian.PluginSettingTab {
  plugin;
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Screenshot Link \u2013 Settings" });
    new import_obsidian.Setting(containerEl).setName("Node path").setDesc("Optional. Leave empty to use the app's Node binary.").addText((t) => t.setPlaceholder("/usr/bin/node").setValue(this.plugin.settings.nodePath).onChange(async (v) => {
      this.plugin.settings.nodePath = v.trim();
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Screenshot script path").setDesc("Absolute path to your screenshot CLI (TypeScript or JS).").addText((t) => t.setPlaceholder("/home/patrick/github.com/.../screenshot.ts").setValue(this.plugin.settings.scriptPath).onChange(async (v) => {
      this.plugin.settings.scriptPath = v.trim();
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Output directory (vault-relative)").addText((t) => t.setPlaceholder("assets/screenshots").setValue(this.plugin.settings.outputDir).onChange(async (v) => {
      this.plugin.settings.outputDir = v.trim() || "assets/screenshots";
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Width \xD7 Height").addText((t) => t.setPlaceholder("1800").setValue(String(this.plugin.settings.width)).onChange(async (v) => {
      this.plugin.settings.width = Math.max(1, Number(v) || 1800);
      await this.plugin.saveSettings();
    })).addText((t) => t.setPlaceholder("900").setValue(String(this.plugin.settings.height)).onChange(async (v) => {
      this.plugin.settings.height = Math.max(1, Number(v) || 900);
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Format").addDropdown((d) => d.addOption("png", "png").addOption("jpeg", "jpeg").setValue(this.plugin.settings.format).onChange(async (v) => {
      this.plugin.settings.format = v;
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("JPEG quality").setDesc("1\u2013100. Ignored for PNG.").addText((t) => t.setPlaceholder("90").setValue(String(this.plugin.settings.quality)).onChange(async (v) => {
      this.plugin.settings.quality = Math.min(100, Math.max(1, Number(v) || 90));
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Alt text template").setDesc("Use {hostname} placeholder.").addText((t) => t.setPlaceholder("Screenshot of {hostname}").setValue(this.plugin.settings.altTemplate).onChange(async (v) => {
      this.plugin.settings.altTemplate = v || "Screenshot of {hostname}";
      await this.plugin.saveSettings();
    }));
  }
};
//# sourceMappingURL=main.js.map