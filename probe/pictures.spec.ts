import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import * as m from "../../src/shared/i18n/messages.generated";
import { launchApp } from "../e2e/launch";
import { resizeWindow } from "../e2e/layout";
import { heroShot, regionShot } from "../e2e/pictures";
import { openProject, projectLine } from "../e2e/projects";
import { focusOn } from "../e2e/windowKeys";

const which = process.env.WHICH ?? "after";
const out = resolve("pictures");

test("photographs Runs in", async () => {
  mkdirSync(out, { recursive: true });
  const app = await launchApp({ withMockProvider: true });
  try {
    const { page } = app;
    // This computer answers as a Windows PC with WSL ready and Hyper-V turned off does.
    await app.app.evaluate(({ ipcMain }, after) => {
      const facts = after
        ? [
            { runtime: "docker", state: "unsupported" },
            { runtime: "podman", state: "unsupported" },
            { runtime: "container", state: "unsupported" },
            { runtime: "wsl", state: "ready" },
            { runtime: "hyperv", state: "needs-access" },
          ]
        : ["docker", "podman", "container"].map((runtime) => ({ runtime, state: "unsupported" }));
      for (const channel of ["inf:computers:runtimes", "inf:computers:container-apps"]) {
        try { ipcMain.removeHandler(channel); ipcMain.handle(channel, () => facts); } catch {}
      }
    }, which === "after");
    const { repo } = await page.evaluate(() => window.infinitary.repos.setup({ kind: "init", name: "website" }));
    await resizeWindow(app.app, page, { width: 1280, height: 860 });
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Projects", exact: true }).click();
    await expect(projectLine(page, repo.id)).toBeVisible();
    const settings = await openProject(page, repo.id);
    const runsIn = settings.getByRole("combobox", { name: m.settingsProjectsRunsIn() });
    await runsIn.scrollIntoViewIfNeeded();
    console.log(await runsIn.locator("option").allTextContents());
    await focusOn(runsIn);
    await page.keyboard.press("Alt+ArrowDown");
    await page.waitForTimeout(1500);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "x11grab", "-video_size", "1920x1200", "-i", process.env.DISPLAY ?? ":99", "-frames:v", "1", join(out, `${which}-open.png`)]);
    await page.keyboard.press("Escape");
    if (which === "after") await runsIn.selectOption("wsl");
    const row = settings.locator(".fm-set-row, [class*=row]").filter({ has: runsIn }).first();
    await regionShot(settings, join(out, `${which}-region.png`)).catch((e) => console.log("region", String(e).slice(0, 300)));
    if (which === "after") {
      const cost = settings.getByText(m.settingsProjectsRunsIn(), { exact: true });
      await heroShot(app.app, page, { region: row, anchors: [cost], name: "windows-linux", dir: out }).catch((e) => console.log("hero", String(e).slice(0, 300)));
    }
  } finally {
    await app.close();
  }
});
