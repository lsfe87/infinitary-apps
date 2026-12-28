import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import * as m from "../../src/shared/i18n/messages.generated";
import { scratchDir } from "../helpers/scratchDirs";
import { launchApp } from "./launch";
import { heroShot } from "./pictures";
import { openProject, projectLine } from "./projects";

test("pictures of Runs in", async ({}, testInfo) => {
  const bin = join(scratchDir("infinitary-e2e-runs-in-pictures-"), "bin");
  await mkdir(bin, { recursive: true });
  await writeFile(join(bin, "tart"), "#!/bin/sh\necho 2.43.0\n");
  await chmod(join(bin, "tart"), 0o755);
  const app = await launchApp({
    withMockProvider: true,
    env: { PATH: `${bin}:${process.env.PATH ?? ""}` },
  });
  try {
    const { page } = app;
    const { repo } = await page.evaluate(() =>
      window.infinitary.repos.setup({ kind: "init", name: "website" }),
    );
    await page.evaluate(
      (id) => window.infinitary.repos.configure(id, { runsIn: "tart-macos" }),
      repo.id,
    );
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Projects", exact: true }).click();
    await projectLine(page, repo.id).waitFor();
    const settings = await openProject(page, repo.id);
    const runsIn = settings.getByRole("combobox", { name: m.settingsProjectsRunsIn() });
    await expect(runsIn).toHaveValue("tart-macos");
    await runsIn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    console.log("OPTIONS", JSON.stringify(await runsIn.locator("option").allTextContents()));
    await heroShot(app.app, page, {
      region: runsIn,
      anchors: [
        settings.getByText("Working branch", { exact: true }),
        settings.getByRole("button", { name: "Add a tag" }),
      ],
      name: "runs-in-virtual-machine",
      dir: testInfo.outputPath("demo"),
    });
    expect("the pictures", "only a failed journey keeps its files").toBe("kept");
  } finally {
    await app.close();
  }
});
