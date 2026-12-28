import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { removeLeftOverLocks } from "./gitLeftOverLocks";

const HOUR_MS = 60 * 60 * 1000;

/**
 * How long after a failed cleanup of a project the next may start: an hour
 * after the first, twice as long after each one more in a row, and never
 * longer than a day, which is how long git itself holds its automatic cleanup
 * back after one that failed (`gc.logExpiry`).
 */
const FIRST_WAIT_MS = HOUR_MS;
const LONGEST_WAIT_MS = 24 * HOUR_MS;

/**
 * Git's automatic cleanup of each project's folder, as the app runs it.
 *
 * A `git fetch` left to itself starts `git maintenance run --auto` as its own
 * child and waits for that program's first part, a pass that locks every ref
 * in turn. Stopping that fetch at its time limit stops the pass with it
 * (`gitProcess.ts`), at times between making a lock and noting it for removal,
 * and the empty lock left behind fails every later cleanup (INF-14069). Git
 * also starts a failed cleanup over at each fetch. So a fetch the app makes
 * starts none (`git.ts`), and each one that ends well asks here instead.
 *
 * A project is named by its git folder, which all its working copies share.
 * A cleanup asked for while that project's last still runs, or too soon after
 * one that failed, is let go: the project's next fetch asks again. So is one
 * asked for while the cleanups are held (`hold`), when no other command the
 * app runs starts git's own either (`runGit` in `git.ts`).
 */
export class GitCleanups {
  private readonly running = new Set<string>();
  private readonly failed = new Map<string, { inARow: number; nextAt: number }>();
  private readonly holds = new Set<object>();

  constructor(
    private readonly options: {
      /** Runs one cleanup to its end, and rejects when it failed. */
      clean: (gitFolder: string) => Promise<void>;
      onFailure: (gitFolder: string, caught: unknown, waitMs: number) => void;
      now?: () => number;
    },
  ) {}

  /** Starts no cleanup in any project until the release it answers is called. */
  hold(): () => void {
    const held = {};
    this.holds.add(held);
    return () => {
      this.holds.delete(held);
    };
  }

  get held(): boolean {
    return this.holds.size > 0;
  }

  async ask(gitFolder: string): Promise<void> {
    if (this.held) return;
    const now = this.options.now ?? Date.now;
    const failed = this.failed.get(gitFolder);
    if (this.running.has(gitFolder) || (failed && now() < failed.nextAt)) return;
    this.running.add(gitFolder);
    try {
      await this.options.clean(gitFolder);
      this.failed.delete(gitFolder);
    } catch (caught) {
      const inARow = (failed?.inARow ?? 0) + 1;
      const waitMs = Math.min(FIRST_WAIT_MS * 2 ** (inARow - 1), LONGEST_WAIT_MS);
      this.failed.set(gitFolder, { inARow, nextAt: now() + waitMs });
      this.options.onFailure(gitFolder, caught, waitMs);
    } finally {
      this.running.delete(gitFolder);
    }
  }
}

/**
 * The jobs git's own `gc` stands for, as `git maintenance` names each alone,
 * all but its prune of working copies (`worktree-prune`). Git 2.54's default
 * strategy names the same ones.
 */
const GC_JOBS = ["geometric-repack", "commit-graph", "pack-refs", "reflog-expire", "rerere-gc"];
const OTHER_JOBS = ["prefetch", "loose-objects", "incremental-repack"];

const enabled = (value: boolean, tasks: readonly string[]): string[] =>
  tasks.flatMap((task) => ["-c", `maintenance.${task}.enabled=${value}`]);

/** The first git whose `git maintenance` can merge packs without `gc`. */
const GEOMETRIC_REPACK_SINCE = 52;
/** The first git whose own default strategy is `geometric`, not `gc`. */
const GEOMETRIC_DEFAULT_SINCE = 54;

/** The y of a git 2.y; a version it cannot read counts as the oldest, whose commands every git has. */
function minorOf(said: string): number {
  const [, major, minor] = /^git version (\d+)\.(\d+)/.exec(said) ?? [];
  if (Number(major) > 2) return Number.POSITIVE_INFINITY;
  return Number(minor ?? 0);
}

/**
 * Cleans a project up as its own settings ask, in two passes.
 *
 * `git worktree add` makes its folder under `.git/worktrees` before the lock
 * that marks it as being made, and a prune between the two takes the empty
 * folder for a dead copy's, whatever its expiry, and fails the add
 * (INF-17856). So the prune runs in the queue every worktree command takes
 * (`queued`), and it runs there alone: a repack can take many minutes, and in
 * the queue it held every start and close of the project's tasks (INF-21647).
 *
 * Git's `gc` does both, so it runs in neither pass. Where the project's
 * settings ask for it, as those of the git the app brings do, its jobs are
 * named one by one instead, under the limit `gc` keeps (`gc.auto`, where 0 or
 * less turns it off). A git too old to merge packs by such a job gets the
 * commands its `gc --auto` would have run.
 */
export async function cleanUp(
  gitFolder: string,
  {
    run,
    queued,
  }: {
    /** Runs one git command on the project, and answers what it said. */
    run: (args: string[]) => Promise<string>;
    /** Runs `prune` in the queue every worktree command of the project takes. */
    queued: (prune: () => Promise<void>) => Promise<void>;
  },
): Promise<void> {
  const setting = async (type: "bool" | "int" | undefined, name: string, otherwise: string) =>
    (
      await run([
        "config",
        ...(type ? [`--type=${type}`] : []),
        `--default=${otherwise}`,
        "--get",
        name,
      ])
    ).trim();
  // Git reads this setting only where a command of its own starts the cleanup.
  if ((await setting("bool", "maintenance.auto", "true")) === "false") return;
  const minor = minorOf(await run(["version"]));
  const named = minor >= GEOMETRIC_REPACK_SINCE;
  const strategy = named
    ? await setting(
        undefined,
        "maintenance.strategy",
        minor >= GEOMETRIC_DEFAULT_SINCE ? "geometric" : "gc",
      )
    : "gc";
  const limit = Number(await setting("int", "gc.auto", "6700"));
  const byDefault = String(strategy.toLowerCase() !== "geometric");
  const wantsGc =
    limit > 0 && (await setting("bool", "maintenance.gc.enabled", byDefault)) === "true";

  // Before git 2.47 the cleanup puts itself in the background unless told not to, and says nothing of how it ended.
  const maintain = (settings: readonly string[]) =>
    run([
      ...enabled(false, ["gc"]),
      ...settings,
      "-c",
      "gc.autoDetach=false",
      "maintenance",
      "run",
      "--auto",
      "--quiet",
    ]);
  const byHand =
    wantsGc && !named
      ? await olderGc(gitFolder, limit, (name, otherwise) => setting(undefined, name, otherwise))
      : undefined;

  await clearingLocks(gitFolder, async () => {
    await maintain([
      ...enabled(false, ["worktree-prune"]),
      ...(wantsGc && named
        ? [...enabled(true, GC_JOBS), "-c", `maintenance.geometric-repack.auto=${limit}`]
        : []),
    ]);
    for (const command of byHand?.commands ?? []) await run(command);
  });
  await queued(() =>
    clearingLocks(gitFolder, async () => {
      await maintain([
        ...enabled(false, [...GC_JOBS, ...OTHER_JOBS]),
        ...(wantsGc && named ? enabled(true, ["worktree-prune"]) : []),
      ]);
      if (byHand) await run(byHand.prune);
    }),
  );
  await packLeftLooseObjects(gitFolder, limit, run);
}

/** Runs one pass, and once more when it failed on locks a stopped git left. */
async function clearingLocks(gitFolder: string, pass: () => Promise<void>): Promise<void> {
  try {
    await pass();
  } catch (caught) {
    // Read only once a cleanup failed: a project with many branches has a file for each.
    const removed = await removeLeftOverLocks(gitFolder);
    if (removed.length === 0) throw caught;
    console.warn(
      `[workspace] cleaning up ${gitFolder}: removed ${removed.join(", ")}, left by a stopped git; trying again`,
    );
    await pass();
  }
}

/**
 * What `git gc --auto` runs on a git before 2.52, in its order, with its prune
 * of working copies apart; undefined while it is not due. Like it, too many
 * packs become one, and too many loose objects alone become one more pack.
 */
async function olderGc(
  gitFolder: string,
  limit: number,
  setting: (name: string, otherwise: string) => Promise<string>,
): Promise<{ commands: string[][]; prune: string[] } | undefined> {
  const manyPacks = await tooManyPacks(gitFolder, Number(await setting("gc.autoPackLimit", "50")));
  if (!manyPacks && !(await tooManyLooseObjects(gitFolder, limit))) return undefined;
  const expiry = await setting("gc.pruneExpire", "2.weeks.ago");
  const copyExpiry = await setting("gc.worktreePruneExpire", "3.months.ago");
  return {
    commands: [
      ["pack-refs", "--all", "--prune"],
      ["reflog", "expire", "--all"],
      [
        ...["repack", "-d", "-l", "--quiet"],
        ...(manyPacks ? ["--cruft", `--cruft-expiration=${expiry}`] : ["--no-write-bitmap-index"]),
      ],
      ["prune", `--expire=${expiry}`],
      ["rerere", "gc"],
      ["commit-graph", "write", "--reachable", "--no-progress"],
    ],
    prune: ["worktree", "prune", `--expire=${copyExpiry}`],
  };
}

/** Git's own test for too many packs (`too_many_packs` in its `builtin/gc.c`), where 0 or less turns it off. */
async function tooManyPacks(gitFolder: string, limit: number): Promise<boolean> {
  if (limit <= 0) return false;
  const names = new Set(
    await readdir(join(gitFolder, "objects", "pack")).catch((): string[] => []),
  );
  const packs = [...names].filter(
    (name) => name.endsWith(".pack") && !names.has(name.replace(/pack$/, "keep")),
  );
  return packs.length > limit;
}

/**
 * Git's own test for too many loose objects (`too_many_loose_objects` in its
 * `builtin/gc.c`): one of the 256 folders stands for them all, and `limit` is
 * its `gc.auto`, where 0 or less turns the test off.
 */
export async function tooManyLooseObjects(gitFolder: string, limit: number): Promise<boolean> {
  if (limit <= 0) return false;
  const names = await readdir(join(gitFolder, "objects", "17")).catch((): string[] => []);
  return names.filter((name) => /^[0-9a-f]+$/.test(name)).length > Math.ceil(limit / 256);
}

/**
 * Packs the loose objects a cleanup that ended well left behind. Git's
 * automatic cleanup packs only what a branch or a history still names, and
 * keeps every other loose object for two weeks. Once those alone pass its
 * limit, each cleanup ends well, changes nothing, and is due again at the
 * next fetch (INF-17710). Git's own day-long wait for this case is noted only
 * by a cleanup git itself puts in the background, never by one the app or
 * `git maintenance` runs. Packing keeps every object: the second command
 * removes only loose copies a pack holds, and the old ones go when git next
 * repacks the whole project.
 */
async function packLeftLooseObjects(
  gitFolder: string,
  limit: number,
  run: (args: string[]) => Promise<string>,
): Promise<void> {
  if (!(await tooManyLooseObjects(gitFolder, limit))) return;
  await run(["maintenance", "run", "--task=loose-objects", "--quiet"]);
  await run(["prune-packed", "--quiet"]);
}
