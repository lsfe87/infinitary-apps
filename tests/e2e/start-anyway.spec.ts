import { expect, type Page, test } from "@playwright/test";
import { startAnywayAsk } from "../../src/shared/recordBar";
import type { TaskDetail } from "../../src/shared/tasks";
import type { LaunchedApp } from "./launch";
import { openRecord, recordCard } from "./rails";
import { HELD_CREW_PROMPT_MARKER, heldCrewReport } from "./scenarios/heldCrewReport";
import {
  type Asked,
  askForRead,
  endOneTurn,
  expectState,
  launchShortOnMemory,
  PROJECT,
  seedGrokCrew,
} from "./shortOnMemory";
import { MAC_ONLY_TAG } from "./tags";
import { boardConfirm, boardFocusOn, boardMenu, boardTile } from "./taskBoard";
import { pressKey, pressWindowKey } from "./windowKeys";

/**
 * Start now on a task that waits for a computer with room (docs/task-board.md,
 * "Start now on a task that waits for room"; INF-18586, from outside request
 * #929), from the keyboard on the task board and from the task's record. The
 * Mac's memory level is stood in; its crew's turns are held, so the tasks at
 * work stay at work while the captain starts another.
 */
const askForHeldTask = (app: LaunchedApp, name: string) =>
  askForRead(app, `${name}: ${HELD_CREW_PROMPT_MARKER} in ${PROJECT}`);

/** The task's wait, once it names the computer Start now would take: this Mac, short as `short` says. */
async function waitsForRoom(
  task: Asked,
  short: "warning" | "critical",
): Promise<{ detail: TaskDetail; ask: string }> {
  await expect
    .poll(async () => (await task.detail()).queueWait?.startNow?.short, { timeout: 90_000 })
    .toBe(short);
  const detail = await task.detail();
  expect(detail).toMatchObject({ status: "open", startedAt: null });
  const startNow = detail.queueWait?.startNow;
  if (!startNow) throw new Error("The wait names no computer");
  expect(startNow.computer).not.toBe("");
  return { detail, ask: startAnywayAsk(startNow) };
}

async function focusedOn(page: Page, control: ReturnType<typeof boardTile>): Promise<void> {
  await expect.poll(() => boardFocusOn(page, control)).toBe(true);
}

test("the captain starts a task that waits for room from its menu with the keyboard", {
  tag: MAC_ONLY_TAG,
}, async () => {
  test.skip(process.platform !== "darwin", "only a Mac reads a memory pressure level");
  test.setTimeout(240_000);
  const app = await launchShortOnMemory(
    "infinitary-start-anyway-",
    "warning",
    [heldCrewReport],
    seedGrokCrew,
  );
  const { page } = app;
  try {
    const first = await askForHeldTask(app, "First");
    await expectState(first, "started");
    const second = await askForHeldTask(app, "Second");
    const { ask } = await waitsForRoom(second, "warning");

    await pressWindowKey(app.app, "b", ["meta"]);
    const menu = boardMenu(page, second.key);
    await pressKey(boardTile(page, second.key), "Space");
    await focusedOn(page, menu.entry("open"));
    // Open record, Back to backlog, then Start now.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await focusedOn(page, menu.entry("start"));
    await expect(menu.entry("start")).not.toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Enter");

    const asking = boardConfirm(page, second.key);
    await expect(asking.card).toHaveAttribute("data-board-confirm", "start-anyway");
    await expect(asking.card.locator("p")).toHaveText(ask);
    expect(ask).toContain("is low on memory.");
    await focusedOn(page, asking.cancel);
    // Nothing starts before the captain confirms.
    expect((await second.detail()).startedAt).toBeNull();
    await page.keyboard.press("Tab");
    await focusedOn(page, asking.go);
    await page.keyboard.press("Enter");

    await expectState(second, "started");
    expect((await second.detail()).placement).toMatchObject({ computerId: null, anyway: true });
    // The first task is still at work: the start did not wait for it.
    expect((await first.detail()).activity).toBe("running");
    await endOneTurn(app);
    await endOneTurn(app);
  } finally {
    await app.close();
  }
});

test("the captain starts a task from its record at critical memory pressure, once told", {
  tag: MAC_ONLY_TAG,
}, async () => {
  test.skip(process.platform !== "darwin", "only a Mac reads a memory pressure level");
  test.setTimeout(240_000);
  const app = await launchShortOnMemory(
    "infinitary-start-critical-",
    "critical",
    [heldCrewReport],
    seedGrokCrew,
  );
  const { page } = app;
  try {
    const task = await askForHeldTask(app, "Critical");
    const { detail, ask } = await waitsForRoom(task, "critical");
    await openRecord(page, task.key, detail.id);
    const card = recordCard(page);
    await expect(card.locator('[data-record-next="start-anyway"]')).toBeVisible();
    await card.locator('[data-record-slot="next"] button').click();
    const asking = card.locator('[data-record-confirm="start-anyway"]');
    await expect(asking).toHaveText(ask);
    expect(ask).toContain("is critically low on memory.");

    // Cancel starts nothing and puts the button back.
    await card.locator('[data-record-slot="end"] button').click();
    await expect(asking).toHaveCount(0);
    expect((await task.detail()).startedAt).toBeNull();

    await card.locator('[data-record-slot="next"] button').click();
    await card.locator("[data-record-start-anyway-confirm]").click();
    await expectState(task, "started");
    expect((await task.detail()).placement).toMatchObject({ computerId: null, anyway: true });
    await endOneTurn(app);
  } finally {
    await app.close();
  }
});
