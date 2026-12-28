/**
 * Rule (INF-19801's approved plan, part keep-ended-draft; outside request
 * #1082: a person lost the unsent picks on eight cards when their author
 * withdrew them): what the captain entered on a card reads back exactly as
 * last entered, however many withdrawals, late changes and restarts come
 * between, until they close the ended card, and then nothing does. Nothing
 * but the drafts' own table holds a value of it.
 *
 * A bounded check on the real writers (`CardStore`, `CardDrafts`,
 * `EndedCards`) over a real store: every order of up to five of a pick, the
 * other pick, words, the withdrawal, a restart and the Close, on a card in
 * front of the captain and on one they put aside. Expected values are kept by
 * this file's own few lines, from the steps alone.
 */
import type { Card } from "@shared/cards";
import type { FrameAnswer } from "@shared/plugins/bridge";
import { describe, expect, it } from "vitest";
import { CardStore } from "../storage/cardStore";
import { openInMemoryDatabase } from "../storage/db";
import { CardDrafts } from "./cardDrafts";
import { EndedCards } from "./endedCards";

const STEPS = ["thursday", "friday", "words", "withdraw", "restart", "close"] as const;
type Step = (typeof STEPS)[number];
const BOUND = 5;
const PLACES = ["in front", "put aside"] as const;

const MARK = "kept-by-the-captain";
const WORDS = `${MARK} after the audit`;
const pick = (value: string): FrameAnswer => ({
  name: "day",
  values: [`${MARK}-${value}`],
  labels: [value],
  changed: true,
});
const card = (id: string, aside: boolean): Card => ({
  id,
  taskId: "survey",
  author: "crewmate",
  priority: 30,
  title: "Which day should the survey start?",
  meta: "crewmate 1",
  body: "<fieldset><legend>Start day</legend></fieldset>",
  actions: [{ id: "start", label: "Start on that day", default: true }],
  status: "ready",
  createdAt: 1000,
  lifecycleId: "opening-1",
  seen: true,
  ...(aside ? { minimized: true } : {}),
});

function* orders(): Generator<Step[]> {
  let last: Step[][] = [[]];
  for (let length = 1; length <= BOUND; length += 1) {
    last = last.flatMap((before) => STEPS.map((step) => [...before, step]));
    yield* last;
  }
}

describe("what the captain entered on a card its author withdrew", () => {
  it("reads back as last entered until they close it, then nothing, and only the drafts hold it", () => {
    // One store for every order, each on a card of its own: migrating a database per order takes too long.
    const db = openInMemoryDatabase();
    let cases = 0;
    let keptAfterEnd = 0;
    for (const place of PLACES)
      for (const steps of orders()) {
        const id = `card-${cases}`;
        const label = `${place}: ${steps.join(", ")}`;
        const shown = card(id, place === "put aside");
        const start = () => {
          const store = new CardStore(db);
          const drafts = new CardDrafts(db, () => {});
          const ended = new EndedCards(
            store,
            { snapshot: () => [shown], scheduleBroadcast: () => {} },
            undefined,
            { tasks: { together: (write) => write() }, endedDrafts: drafts },
          );
          return { store, drafts, ended };
        };
        let app = start();
        app.store.upsert(shown);

        let state: "open" | "ended" | "gone" = "open";
        let day: string | undefined;
        let words = "";
        for (const step of steps) {
          if (step === "withdraw") {
            if (state !== "open") continue;
            const left = app.ended.leaving(id);
            const kept = db.transaction(() => {
              app.store.resolve(id, "withdrawn");
              return app.ended.end(
                left,
                { by: "crewmate", reason: "Asked again elsewhere." },
                2000,
              );
            })();
            app.ended.hold(id, kept);
            state = place === "in front" || day || words ? "ended" : "gone";
          } else if (step === "restart") {
            app = start();
            app.ended.restore();
          } else if (step === "close") {
            // An open card's corner puts it aside, so only an ended one closes.
            if (state !== "ended") continue;
            app.ended.closedByCaptain(id);
            state = "gone";
          } else {
            const answer = app.drafts.change(id, {
              since: app.drafts.of(id).revision,
              lifecycle: "opening-1",
              ...(step === "words" ? { words: WORDS } : { answers: [pick(step)] }),
            });
            expect("refused" in answer, label).toBe(state === "gone");
            if (state === "gone") continue;
            if (step === "words") words = WORDS;
            else day = step;
          }
          if (state === "gone") {
            day = undefined;
            words = "";
          }
          const read = app.drafts.of(id);
          expect(
            read.answers.map((answer) => answer.values),
            label,
          ).toEqual(day ? [[`${MARK}-${day}`]] : []);
          expect(read.words, label).toBe(words);
          if (state === "ended") {
            keptAfterEnd += day || words ? 1 : 0;
            expect(read.unsentPicks, label).toBe(day ? 1 : 0);
            expect(JSON.stringify([app.ended.get(id), app.ended.stack()]), label).not.toContain(
              MARK,
            );
          }
        }
        cases += 1;
        // The next order's restart reads no card of this one.
        if (state === "ended") app.ended.close(id);
      }

    expect(cases).toBe(2 * (6 + 6 ** 2 + 6 ** 3 + 6 ** 4 + 6 ** 5));
    expect(keptAfterEnd).toBeGreaterThan(0);
    // Every table but the drafts' own, whole: a card's row, its evidence, its events and every published view.
    const tables = db
      .prepare<[], { name: string }>(
        "SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT IN ('card_drafts') AND name NOT LIKE 'sqlite_%'",
      )
      .all();
    for (const { name } of tables) {
      const rows = db.prepare(`SELECT * FROM "${name}"`).all();
      expect(JSON.stringify(rows).includes(MARK), name).toBe(false);
    }
  });
});
