import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const styleCss = fs.readFileSync(path.resolve("src/style.css"), "utf-8");
const settingsCss = fs.readFileSync(path.resolve("src/settings.css"), "utf-8");
const mainTs = fs.readFileSync(path.resolve("src/main.ts"), "utf-8");
const controlsTs = fs.readFileSync(path.resolve("src/player/controls.ts"), "utf-8");
const configTs = fs.readFileSync(path.resolve("src/core/config.ts"), "utf-8");
const settingsTs = fs.readFileSync(path.resolve("src/settings.ts"), "utf-8");

test("DESIGN.md core Sky Glass tokens exist in style.css and settings.css", () => {
  for (const token of ["#4CC3F7", "#C4F261", "#11181F", "#DCEBF2", "9999px"]) {
    assert.ok(styleCss.includes(token), `src/style.css missing token ${token}`);
    assert.ok(settingsCss.includes(token), `src/settings.css missing token ${token}`);
  }
});

test("Legacy yt-dlp commands and dark OLED / wavy seekbar code are absent", () => {
  for (const [name, content] of [
    ["src/main.ts", mainTs],
    ["src/style.css", styleCss],
    ["src/settings.css", settingsCss],
    ["src/settings.ts", settingsTs],
    ["src/player/controls.ts", controlsTs],
    ["src/core/config.ts", configTs],
  ]) {
    assert.ok(!content.includes("get_yt_dlp_status"), `${name} still references get_yt_dlp_status`);
    assert.ok(!content.includes("install_yt_dlp"), `${name} still references install_yt_dlp`);
    assert.ok(!content.includes("#0A0A0B"), `${name} still contains legacy #0A0A0B`);
    assert.ok(!content.includes("m3-wavy-animated"), `${name} still contains m3-wavy-animated`);
  }
});

test("safeCssUrl is used for thumbnailUrl CSS backgrounds in main.ts and controls.ts", () => {
  assert.ok(mainTs.includes("safeCssUrl(track.thumbnailUrl)"), "src/main.ts must sanitize pill thumb URL");
  assert.ok(
    controlsTs.includes("safeCssUrl(this.currentTrack.thumbnailUrl)"),
    "src/player/controls.ts must sanitize ambient glow URL"
  );
});

test("No YouTube Music brand text appears in UI files", () => {
  for (const [name, content] of [
    ["src/main.ts", mainTs],
    ["src/settings.ts", settingsTs],
    ["src/player/search.ts", fs.readFileSync(path.resolve("src/player/search.ts"), "utf-8")],
  ]) {
    assert.ok(!/youtube music/i.test(content), `${name} still mentions YouTube Music`);
  }
});

test("AppConfig keys are all wired in settings.ts", () => {
  const keys = [
    "themeMode",
    "panelWidth",
    "artCornerRadius",
    "ambientTintEnabled",
    "ambientTintOpacity",
    "showSeekThumb",
    "showTimestamps",
    "showVolumeSlider",
    "autoMinimizeSecs",
    "springPreset",
    "eqStyle",
    "autoCheckUpdates",
  ];
  for (const key of keys) {
    assert.ok(configTs.includes(`${key}:`), `src/core/config.ts missing key ${key}`);
    assert.ok(settingsTs.includes(key), `src/settings.ts missing control for ${key}`);
  }
});
