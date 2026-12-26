/**
 * Who may start a task that waits for room anyway (INF-18586, from outside
 * issue #929; docs/routing.md, "Starting a task that waits for room"), as a
 * bounded check on a real CrewSupervisor through the crew harness:
 *
 *   A start passes the room wait only on the captain's Start now while the
 *   task waits for a computer it could start on, for that one start, or once
 *   the captain's words are saved as the `room-wait` override, for every
 *   start after. The captain's first Start, the first mate's start and the
 *   ready sweep never pass it.
 *
 * Every order of up to three of these five moves, on a task in the backlog
 * and on a queued one, while the wait names a computer Start now would take
 * and while it names none. Placement answers every start with that wait, so
 * no permission is hidden by a start that went through; what each move told
 * it is what the check reads.
 */
import { execFileSync } from "node:child_process";
import * as m from "@shared/i18n/messages.generated";
import { AUTOMATIC_COMPUTER, type PlacementWait } from "@shared/placement";
import { expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { seedDelivery } from "../../../tests/helpers/taskDelivery";
import { FIRSTMATE_RECIPIENT } from "../storage/inboxStore";
import { seedTask } from "../tasks/seedTask";

fakeCrewTimersEachTest();

const MOVES = ["captain's Start", "first mate's start", "ready sweep", "Start now", "words"];
type Move = (typeof MOVES)[number];
const ORDERS: Move[][] = [1, 2, 3].flatMap((length) =>
  Array.from({ length }).reduce<Move[][]>(
    (orders) => orders.flatMap((order) => MOVES.map((move) => [...order, move])),
    [[]],
  ),
);
/** A wait for memory as placement saves it, with the computer Start now would take and without. */
const ROOM: PlacementWait = {
  kind: "room",
  words: "Waiting for a computer with enough spare memory. Existing work stays where it started.",
  said: { m: "placeSpareMemoryWait" },
};
const WAITS: Record<string, PlacementWait> = {
  "a computer refused for room alone": {
    ...ROOM,
    start_now: { computer: "Kun's Mac mini", short: "warning" },
  },
  "every computer refused for more than room": ROOM,
};

it("passes the room wait only on the captain's Start now or saved words, in every order", async () => {
  const dir = scratchDir("infinitary-start-anyway-");
  execFileSync("git", ["-C", dir, "init", "--initial-branch=main"]);
  execFileSync("git", ["-C", dir, "remote", "add", "origin", "https://github.com/o/ledger.git"]);
  let answer = ROOM;
  const asked: { task: string; anyway: boolean }[] = [];
  const { supervisor, repos, tasks, inbox } = setup(fakeCrewmate(), {
    automatic: {
      choose: async (record, _repo, _prompt, _shape, options) => {
        asked.push({ task: record.id, anyway: options?.anyway === true });
        return { wait: answer };
      },
    },
  });
  // A first mate that cannot answer: every start goes straight to placement.
  supervisor.setFirstmateHooks({
    notifyOp: (wake, origin, ref) => inbox.enqueueWake(FIRSTMATE_RECIPIENT, wake, origin, ref),
    firstmateCannotAnswer: () => "your first mate is paused",
    retryConverse: vi.fn(),
  });
  const { repo } = await repos.setup({ kind: "adopt", path: dir, name: "ledger" });
  repos.setRunsOn(repo.id, AUTOMATIC_COMPUTER);

  const wrong: string[] = [];
  const passed = { "Start now": 0, words: 0, waited: 0, refused: 0 };
  let cases = 0;
  for (const [waits, wait] of Object.entries(WAITS))
    for (const policy of ["on-request", "when-ready"] as const)
      for (const order of ORDERS) {
        cases += 1;
        answer = wait;
        const id = `case-${cases}`;
        seedTask(tasks, {
          id,
          title: "Fix the ledger footer",
          repoId: repo.id,
          status: "queued",
          startPolicy: policy,
        });
        let words = false;
        let compared = false;
        for (const [step, move] of order.entries()) {
          const before = asked.length;
          let refusal: string | undefined;
          if (move === "captain's Start") supervisor.hostOps.runTaskOp(id, "start-task");
          else if (move === "first mate's start") await supervisor.starts.startQueuedNow(id);
          else if (move === "Start now") refusal = supervisor.hostOps.runTaskOp(id, "start-anyway");
          else if (move === "words") {
            words = true;
            seedDelivery(tasks, id, {
              override: {
                words: "Start it anyway",
                holds: ["room-wait"],
                until: "task",
                at: Date.now(),
              },
            });
          } else {
            vi.setSystemTime(Date.now() + 60_000);
            await supervisor.watch.sweepGates(Date.now());
          }
          await tick();
          const starts = asked.slice(before).filter(({ task }) => task === id);
          const offered = compared && wait.start_now !== undefined;
          const may = words || (move === "Start now" && offered);
          const at = `${waits} / ${policy} / ${order.slice(0, step + 1).join(", ")}`;
          for (const { anyway } of starts)
            if (anyway !== may) wrong.push(`${at}: anyway ${anyway}`);
          if (move === "Start now") {
            if (offered !== starts.length > 0) wrong.push(`${at}: ${starts.length} starts`);
            if (refusal !== (offered ? undefined : m.taskMoveNoRoomWait()))
              wrong.push(`${at}: answered ${refusal}`);
          }
          if (starts.length) {
            compared = true;
            passed[!may ? "waited" : words ? "words" : "Start now"] += 1;
          } else if (refusal) passed.refused += 1;
        }
        tasks.close(id, { status: "dropped", reason: "cancelled", actor: "host", text: "done" });
      }
  expect(wrong.slice(0, 5)).toEqual([]);
  expect(cases).toBe(620);
  // Each kind of move is reached, so no order passes by starting nothing.
  expect(Math.min(...Object.values(passed))).toBeGreaterThan(20);
  await supervisor.disposeAll();
}, 120_000);
