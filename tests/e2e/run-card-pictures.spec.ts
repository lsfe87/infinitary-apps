import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { CardStore } from "../../src/core/storage/cardStore";
import { openDatabase } from "../../src/core/storage/db";
import { seedTask } from "../../src/core/tasks/seedTask";
import { TaskService } from "../../src/core/tasks/taskService";
import { scratchDir } from "../helpers/scratchDirs";
import { launchApp } from "./launch";
import { resizeWindow } from "./layout";
import { regionShot } from "./pictures";
import { shownCard, showCard, stageAtRest } from "./stack";

const RULE = "r-release-path";
const run = {
  kind: "automation" as const,
  ruleId: RULE,
  name: "Release path failures on main",
  run: 7,
};

test("photographs the run card and the question that moved on", async ({}, info) => {
  const userDataDir = scratchDir("infinitary-run-card-pictures-");
  const db = openDatabase(userDataDir);
  const tasks = new TaskService({ db, strict: true });
  const store = new CardStore(db);
  const ask = (id: string, title: string, card: string, body: string, labels: string[], from: unknown, at: number) => {
    const worktreeDir = join(userDataDir, "worktrees", id);
    mkdirSync(worktreeDir, { recursive: true });
    seedTask(tasks, {
      id,
      title,
      status: "idle",
      worktreeDir,
      shape: { kind: "implement", internal_step: true },
    });
    const real = Date.now;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(22, 59, 0, 0);
    Date.now = () => yesterday.getTime();
    try {
      tasks.capture.saveOrigin(id, from as never, true);
    } finally {
      Date.now = real;
    }
    if (!card) return;
    store.upsert({
      id: `card-${id}-ask`,
      taskId: id,
      author: "crewmate",
      title: card,
      meta: "crewmate",
      body: `<p>${body}</p>`,
      priority: 30,
      actions: labels.map((label, n) => ({ id: `pick-${n}`, label, ...(n ? {} : { default: true }) })),
      status: "ready",
      createdAt: Date.now() + at,
    });
  };
  ask("probe", "Reproduce the failed release", "Run the signed build again?", "The failure needs one more signed build to read.", ["Run it", "Leave it"], run, 0);
  ask("fix", "Keep approvals when a direction reads unsure", "", "", [], { kind: "report", taskId: "probe" }, 1);
  tasks.delivery.recordChangeEvidence("fix", { changeLabel: "inf/keep-approvals" });
  ask("score", "Score a yes-or-no merge question", "Score the merge question on the small model?", "The scoring sends 40 saved questions to a model you already use.", ["Score it", "Skip the score"], { kind: "report", taskId: "fix" }, 2);
  db.close();

  const { app, page, close } = await launchApp({ userDataDir, withMockProvider: true });
  try {
    await resizeWindow(app, page, { width: 1280, height: 860 });
    await expect
      .poll(async () => (await page.evaluate(() => window.infinitary.cards.list())).length)
      .toBeGreaterThan(0);
    const cards = await page.evaluate(() => window.infinitary.cards.list());
    console.log("stack", JSON.stringify(cards.map((card) => [card.id, card.title])));
    for (const card of cards) {
      await showCard(page, card.title);
      await stageAtRest(page);
      await regionShot(shownCard(page, card.title), info.outputPath(`${card.id}.png`));
      await info.attach(card.id, { path: info.outputPath(`${card.id}.png`), contentType: "image/png" });
    }
    throw new Error("Pictures taken: a failed journey keeps its files.");
  } finally {
    await close();
  }
});
