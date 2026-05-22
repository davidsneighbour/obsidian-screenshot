import { App, MarkdownView, Menu, Notice, Plugin, PluginSettingTab, Setting, TFile } from "obsidian";
import { spawn } from "node:child_process";
import * as path from "node:path";

/** Plugin settings with sensible defaults. */
interface ScreenshotLinkSettings {
  /** Absolute path to Node executable, empty = use system default. */
  nodePath: string;
  /** Absolute path to the screenshot CLI script (ts-node/tsx/js wrapper allowed). */
  scriptPath: string;
  /** Vault-relative output directory for screenshots. Must exist or be creatable. */
  outputDir: string;
  /** Width of the screenshot in pixels. */
  width: number;
  /** Height of the screenshot in pixels. */
  height: number;
  /** Image format: png or jpeg. */
  format: "png" | "jpeg";
  /** JPEG quality (1-100), ignored for PNG. */
  quality: number;
  /** Insert alt text template for the image. Supports {hostname}. */
  altTemplate: string;
}

const DEFAULT_SETTINGS: ScreenshotLinkSettings = {
  nodePath: "",
  scriptPath: "",
  outputDir: "assets/screenshots",
  width: 1800,
  height: 900,
  format: "png",
  quality: 90,
  altTemplate: "Screenshot of {hostname}"
};

/**
 * Try to find a Markdown/Auto link at the cursor line around a given position.
 * Works for:
 *   [label](https://example.com)
 *   <https://example.com>
 *   https://example.com
 */
function findLinkAtCursor(line: string, cursorCh: number): { url: string; start: number; end: number } | null {
  // Search markdown link first: [text](url)
  const mdLinkRegex = /\[([^\]]+)\]\(([^()\s]+)\)/g;
  for (const match of line.matchAll(mdLinkRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (cursorCh >= start && cursorCh <= end) {
      return { url: match[2], start, end };
    }
  }
  // Angle-bracket autolink: <https://...>
  const angleRegex = /<((?:https?:\/\/)[^>\s]+)>/g;
  for (const match of line.matchAll(angleRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (cursorCh >= start && cursorCh <= end) {
      return { url: match[1], start, end };
    }
  }
  // Bare URL: https://...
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

/** Build CLI args for the external screenshot script. */
function buildArgs(scriptPath: string, settings: ScreenshotLinkSettings, absOutDir: string, url: string): string[] {
  const args = [
    scriptPath,
    "--url", url,
    "--outDir", absOutDir,
    "--width", String(settings.width),
    "--height", String(settings.height),
    "--format", settings.format,
    "--quality", String(settings.quality)
  ];
  return args;
}

/** Compute vault-absolute path to the output folder. Creates it if missing. */
async function ensureOutputDir(app: App, relDir: string): Promise<string> {
  const adapter = app.vault.adapter;
  const abs = path.join((adapter as any).basePath, relDir);
  try {
    // @ts-expect-error Node adapter has fs ops
    const fs = require("node:fs");
    if (!fs.existsSync(abs)) fs.mkdirSync(abs, { recursive: true });
    return abs;
  } catch (e) {
    // Fallback via Vault API if needed (slower on many files, but fine for a folder)
    if (!(await app.vault.adapter.exists(relDir))) {
      await app.vault.createFolder(relDir);
    }
    // Recompute after creation
    const basePath: string = (app.vault.adapter as any).basePath;
    return path.join(basePath, relDir);
  }
}

/** Insert an image markdown line after the line that contains the clicked link. */
function insertImageAfterLink(view: MarkdownView, linkLine: number, vaultRelImagePath: string, alt: string) {
  const editor = view.editor;
  const imageMd = `![${alt}](${vaultRelImagePath})`;
  editor.replaceRange(`\n\n${imageMd}\n`, { line: linkLine + 1, ch: 0 });
}

/** Produce an alt text from template. */
function altFromTemplate(tpl: string, url: string): string {
  try {
    const u = new URL(url);
    return tpl.replaceAll("{hostname}", u.hostname);
  } catch {
    return tpl.replaceAll("{hostname}", "website");
  }
}

export default class ScreenshotLinkPlugin extends Plugin {
  settings: ScreenshotLinkSettings = { ...DEFAULT_SETTINGS };

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addSettingTab(new ScreenshotLinkSettingTab(this.app, this));

    // Add context menu entry when right-clicking in the editor
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu: Menu, editor, view) => {
        const mdView = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!mdView) return;

        // We add the submenu only if a link seems present at the cursor line
        const cursor = editor.getCursor();
        const lineText = editor.getLine(cursor.line);
        const found = findLinkAtCursor(lineText, cursor.ch);
        if (!found) return;

        menu.addItem((item) => {
          item.setTitle("Create screenshot")
            .setIcon("image-file")
            .onClick(async () => {
              try {
                const url = found.url;
                const absDir = await ensureOutputDir(this.app, this.settings.outputDir);
                const scriptPath = this.resolveScriptPath();
                const args = buildArgs(scriptPath, this.settings, absDir, url);

                const nodeExec = this.settings.nodePath || process.execPath;
                const child = spawn(nodeExec, args, { stdio: ["ignore", "pipe", "pipe"] });

                let stdout = "";
                let stderr = "";
                child.stdout.on("data", (d) => { stdout += d.toString(); });
                child.stderr.on("data", (d) => { stderr += d.toString(); });

                child.on("error", (err) => {
                  console.error(err);
                  new Notice(`Failed to launch screenshot script: ${String(err.message || err)}`);
                });

                child.on("close", (code) => {
                  if (code !== 0) {
                    console.error(stderr || stdout);
                    new Notice(`Screenshot script exited with code ${code}. Check console for details.`);
                    return;
                  }
                  // Convention: script prints the absolute file path as its last line
                  const lines = stdout.trim().split(/\r?\n/);
                  const absImagePath = lines[lines.length - 1]?.trim();
                  if (!absImagePath) {
                    new Notice("Screenshot script did not return a file path.");
                    return;
                  }
                  const vaultBase: string = (this.app.vault.adapter as any).basePath;
                  let rel = path.relative(vaultBase, absImagePath);
                  rel = rel.split(path.sep).join("/"); // POSIX for MD

                  const alt = altFromTemplate(this.settings.altTemplate, url);
                  insertImageAfterLink(mdView, cursor.line, rel, alt);
                  new Notice("Screenshot inserted.");
                });
              } catch (e) {
                console.error(e);
                new Notice("Unexpected error while creating screenshot. See console for details.");
              }
            });
        });
      })
    );
  }

  onunload(): void {
    // Nothing to cleanup beyond registered events
  }

  private resolveScriptPath(): string {
    const configured = this.settings.scriptPath.trim();
    if (configured) return configured;
    const basePath: string = (this.app.vault.adapter as any).basePath;
    return path.join(basePath, ".obsidian/plugins/obsidian-screenshot-link/screenshot-cli.js");
  }

  async loadSettings(): Promise<void> {
    const data = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}

class ScreenshotLinkSettingTab extends PluginSettingTab {
  plugin: ScreenshotLinkPlugin;

  constructor(app: App, plugin: ScreenshotLinkPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Screenshot Link – Settings" });

    new Setting(containerEl)
      .setName("Node path")
      .setDesc("Optional. Leave empty to use the app's Node binary.")
      .addText((t) => t
        .setPlaceholder("/usr/bin/node")
        .setValue(this.plugin.settings.nodePath)
        .onChange(async (v) => { this.plugin.settings.nodePath = v.trim(); await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Screenshot script path")
      .setDesc("Optional absolute path. Leave empty to use this plugin's bundled CLI.")
      .addText((t) => t
        .setPlaceholder("/home/user/path/to/screenshot-cli.js")
        .setValue(this.plugin.settings.scriptPath)
        .onChange(async (v) => { this.plugin.settings.scriptPath = v.trim(); await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Output directory (vault-relative)")
      .addText((t) => t
        .setPlaceholder("assets/screenshots")
        .setValue(this.plugin.settings.outputDir)
        .onChange(async (v) => { this.plugin.settings.outputDir = v.trim() || "assets/screenshots"; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Width × Height")
      .addText((t) => t
        .setPlaceholder("1800")
        .setValue(String(this.plugin.settings.width))
        .onChange(async (v) => { this.plugin.settings.width = Math.max(1, Number(v) || 1800); await this.plugin.saveSettings(); }))
      .addText((t) => t
        .setPlaceholder("900")
        .setValue(String(this.plugin.settings.height))
        .onChange(async (v) => { this.plugin.settings.height = Math.max(1, Number(v) || 900); await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Format")
      .addDropdown((d) => d
        .addOption("png", "png")
        .addOption("jpeg", "jpeg")
        .setValue(this.plugin.settings.format)
        .onChange(async (v: "png" | "jpeg") => { this.plugin.settings.format = v; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("JPEG quality")
      .setDesc("1–100. Ignored for PNG.")
      .addText((t) => t
        .setPlaceholder("90")
        .setValue(String(this.plugin.settings.quality))
        .onChange(async (v) => { this.plugin.settings.quality = Math.min(100, Math.max(1, Number(v) || 90)); await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Alt text template")
      .setDesc("Use {hostname} placeholder.")
      .addText((t) => t
        .setPlaceholder("Screenshot of {hostname}")
        .setValue(this.plugin.settings.altTemplate)
        .onChange(async (v) => { this.plugin.settings.altTemplate = v || "Screenshot of {hostname}"; await this.plugin.saveSettings(); }));
  }
}
