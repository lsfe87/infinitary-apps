/**
 * What the captain entered on a card that ended stays theirs until they send
 * it or close the card (INF-19801's approved plan, part keep-ended-draft;
 * outside request #1082: a person lost the unsent picks on eight cards when
 * their author withdrew them), and no agent can tell it is there. Read
 * through the supervisor a crewmate and the captain's window reach. The rule
 * over every order of steps is endedDraft.bounded.test.ts.
 */
import { cardMoveLines } from "@shared/cardMoveActions";
import type { FrameAnswer } from "@shared/plugins/bridge";
import { describe, expect, it, vi } from "vitest";
import {
  endTurn,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  reboot,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { asTheCommand } from "../askedFromTheCommand";
import { threadEndedCard } from "./captainWakes";

fakeCrewTimersEachTest();

const REASON = "I asked this again on another card.";
const SURVEY = {
  id: "survey-start",
  title: "Which day should the survey start?",
  body: '<fieldset><legend>Start day</legend><label><input type="radio" name="day" value="monday" required data-inf-recommended> Monday</label><label><input type="radio" name="day" value="friday" required> Friday</label><label><input type="radio" name="day" value="other" required data-inf-write-in> Something else</label></fieldset>',
  asking: true,
  actions: [
    { id: "start", label: "Start on that day", default: true },
    { id: "later", label: "Not yet" },
  ],
};
const day = (value: string, label: string): FrameAnswer => ({
  name: "day",
  values: [value],
  labels: [label],
  changed: true,
});
const FRIDAY = day("friday", "Friday");
const MONDAY = day("monday", "Monday");
const WORDS = "Only if the boat is back";

async function surveyUp() {
  const crewmate = fakeCrewmate();
  const h = setup(crewmate);
  const { taskId } = await h.supervisor.intake.commission({
    title: "Survey the harbour",
    intent: intentOf("survey the harbour"),
  });
  await tick();
  const spec = h.specs[0];
  if (!spec?.onCard || !spec.onCloseCard || !spec.onReply) throw new Error("no crewmate doors");
  await spec.onCard(SURVEY);
  await endTurn(crewmate, taskId, "I put up the question.");
  const card = h.supervisor.cards.snapshot().find((entry) => entry.taskId === taskId);
  if (!card?.offerId || !card.lifecycleId) throw new Error("the question did not go up");
  const { id } = card;
  h.supervisor.cards.seen(id, card.offerId);
  const enter = (change: { answers?: FrameAnswer[]; words?: string }) =>
    h.cardDrafts.change(id, {
      since: h.cardDrafts.of(id).revision,
      lifecycle: card.lifecycleId as string,
      ...change,
    });
  const withdraw = () => spec.onCloseCard?.({ cardId: id, reason: REASON });
  const drawn = () => {
    h.supervisor.cards.flushBroadcast();
    return h.cards().find((entry) => entry.id === id);
  };
  return { ...h, crewmate, spec, taskId, id, enter, withdraw, drawn };
}

describe("what the captain left on a card its crewmate withdrew", () => {
  it("counts what is not sent, goes as one reply that leaves the card up, and goes with its Close", async () => {
    const h = await surveyUp();
    h.enter({ answers: [FRIDAY], words: WORDS });
    await h.withdraw();
    expect(h.drawn()?.ended).toBeDefined();
    expect(h.cardDrafts.of(h.id)).toMatchObject({
      answers: [FRIDAY],
      words: WORDS,
      unsentPicks: 1,
    });

    h.supervisor.cardActions.replyFromView(
      h.id,
      { text: WORDS, answers: [FRIDAY] },
      undefined,
      null,
    );
    const sent = h.supervisor.cards.thread(h.id).messages.at(-1);
    expect(sent).toMatchObject({ who: "captain", text: WORDS, answers: [{ values: ["friday"] }] });
    // Sent, the pick shows on the card and counts no more.
    expect(h.cardDrafts.of(h.id)).toMatchObject({ answers: [FRIDAY], words: "", unsentPicks: 0 });
    expect(h.drawn()?.ended).toBeDefined();
    await vi.waitFor(() =>
      expect(h.crewmate.promptCalls.at(-1)).toContain(threadEndedCard(sent?.id as number)),
    );

    // Another pick than the one they sent is not sent.
    h.enter({ answers: [MONDAY] });
    expect(h.cardDrafts.of(h.id).unsentPicks).toBe(1);

    h.supervisor.pressNote(h.id);
    expect(h.drawn()).toBeUndefined();
    expect(h.cardDrafts.read()).toEqual([]);
    expect(h.enter({ answers: [FRIDAY] })).toEqual({ refused: "closed" });
  });

  it("does not count a pick they sent with a reply before the card ended", async () => {
    const h = await surveyUp();
    h.enter({ answers: [FRIDAY] });
    h.supervisor.cardActions.replyFromView(h.id, { answers: [FRIDAY] }, undefined, null);
    await h.withdraw();
    expect(h.cardDrafts.of(h.id)).toMatchObject({ answers: [FRIDAY], unsentPicks: 0 });
  });

  it("counts a pick of the option the card recommends, which reads as unchanged, but none the app made", async () => {
    const recommended = { ...MONDAY, changed: false };
    const own = await surveyUp();
    own.enter({ answers: [recommended] });
    await own.withdraw();
    expect(own.cardDrafts.of(own.id).unsentPicks).toBe(1);

    const app = await surveyUp();
    app.cardDrafts.prefill(app.id, app.cardDrafts.of(app.id).lifecycle, [recommended]);
    await app.withdraw();
    expect(app.cardDrafts.of(app.id)).toMatchObject({ answers: [recommended], unsentPicks: 0 });
  });

  it("stays put aside, marked ended, across a restart, and comes forward when they bring it back", async () => {
    const h = await surveyUp();
    h.enter({ answers: [FRIDAY] });
    h.supervisor.cards.setMinimized(h.id, true);
    await h.withdraw();
    expect(h.drawn()).toMatchObject({ minimized: true, ended: { reason: REASON } });
    h.supervisor.disposeAll();

    const fresh = reboot({ paths: h.paths, db: h.db, workspace: h.workspace }, vi.fn(), {
      endedCardDrafts: h.cardDrafts,
    });
    const restored = () => fresh.cards.ended.stack().find((entry) => entry.id === h.id);
    expect(restored()).toMatchObject({ minimized: true, ended: { reason: REASON } });
    expect(fresh.cards.places().places).toEqual([
      { id: h.id, place: { place: "aside", ended: true } },
    ]);
    fresh.cards.showOpenCard(h.id);
    expect(restored()?.ended).toBeDefined();
    expect(restored()?.minimized).toBeUndefined();
    fresh.pressNote(h.id);
    expect(h.cardDrafts.read()).toEqual([]);
    fresh.disposeAll();
  });

  // The key and the minus's Option-click put every card aside, an ended one with them.
  it("is put aside after it ended while something is unsent, unseen by the crew, and stays in front once nothing is", async () => {
    const h = await surveyUp();
    h.enter({ answers: [FRIDAY] });
    await h.withdraw();
    const { cards } = h.supervisor;
    const crewReads = () =>
      JSON.stringify({
        place: cards.place(h.id),
        told: cards.ended.told.get(h.id),
        offStack: cardMoveLines["card-aside"].readValue(cards.places()),
      });
    const before = crewReads();
    cards.setMinimized(h.id, true);
    expect(h.drawn()).toMatchObject({ minimized: true, ended: { reason: REASON } });
    expect(cards.places().places).toEqual([{ id: h.id, place: { place: "aside", ended: true } }]);
    expect(h.cardDrafts.of(h.id)).toMatchObject({ answers: [FRIDAY], unsentPicks: 1 });
    expect(crewReads()).toBe(before);

    cards.setMinimized(h.id, false);
    h.supervisor.cardActions.replyFromView(h.id, { answers: [FRIDAY] }, undefined, null);
    cards.setMinimized(h.id, true);
    expect(h.drawn()?.minimized).toBeUndefined();
    expect(cards.places().places).toEqual([{ id: h.id, place: { place: "ended" } }]);
  });

  it("counts a pick as sent in every window once the captain's command sent it", async () => {
    const h = await surveyUp();
    h.enter({ answers: [FRIDAY], words: WORDS });
    await h.withdraw();
    asTheCommand(() =>
      h.supervisor.cardActions.replyFromView(h.id, { answers: [FRIDAY] }, undefined, null),
    );
    // The words in the field are not what the command sent, so they stay.
    expect(h.draftFrames.at(-1)).toMatchObject({ cardId: h.id, words: WORDS, unsentPicks: 0 });
  });

  it("stays through its task's close, and goes as one reply", async () => {
    const h = await surveyUp();
    h.enter({ answers: [FRIDAY], words: WORDS });
    await h.supervisor.settling.settle.reportCardSettle(h.taskId, "discard");
    await tick();
    expect(h.drawn()).toMatchObject({ ended: { by: "host" } });
    expect(h.cardDrafts.of(h.id)).toMatchObject({
      answers: [FRIDAY],
      words: WORDS,
      unsentPicks: 1,
    });
    h.supervisor.cardActions.replyFromView(
      h.id,
      { text: WORDS, answers: [FRIDAY] },
      undefined,
      null,
    );
    expect(h.supervisor.cards.thread(h.id).messages.at(-1)).toMatchObject({
      who: "captain",
      text: WORDS,
      answers: [{ values: ["friday"] }],
    });
    expect(h.cardDrafts.of(h.id)).toMatchObject({ words: "", unsentPicks: 0 });
    expect(h.drawn()?.ended).toBeDefined();
  });

  it("leaves with a card put aside that holds only the app's own picks", async () => {
    const h = await surveyUp();
    h.cardDrafts.prefill(h.id, h.cardDrafts.of(h.id).lifecycle, [MONDAY]);
    h.supervisor.cards.setMinimized(h.id, true);
    await h.withdraw();
    expect(h.drawn()).toBeUndefined();
    expect(h.cardDrafts.read()).toEqual([]);
  });

  it.each([
    { where: "in front of the captain", aside: false },
    { where: "put aside", aside: true },
  ])(
    "tells its crewmate the same whether or not something is unsent on a card $where",
    async ({ aside }) => {
      const told = async (entered: boolean) => {
        const h = await surveyUp();
        if (entered) h.enter({ answers: [FRIDAY], words: WORDS });
        if (aside) h.supervisor.cards.setMinimized(h.id, true);
        const answer = await h.withdraw();
        await tick();
        const { cards } = h.supervisor;
        const read = {
          answer,
          again: await h.withdraw(),
          place: cards.place(h.id),
          told: cards.ended.told.get(h.id),
          snapshot: cards.snapshot(),
          past: cards.past(h.id),
          facts: h.ledgerFacts,
          prompts: h.crewmate.promptCalls,
        };
        // Each run's own ids and times are not the crewmate's to compare.
        const said = JSON.stringify(read)
          .replaceAll(h.id, "card")
          .replaceAll(h.taskId, "task")
          .replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "id")
          .replaceAll(/\d{10,}/g, "time");
        expect(h.drawn() !== undefined).toBe(entered || !aside);
        return said;
      };
      const without = await told(false);
      expect(await told(true)).toBe(without);
      expect(without).toContain("Closed card");
    },
  );
});
