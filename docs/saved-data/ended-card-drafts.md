# An ended card's unsent draft

`card_drafts` keeps the rows of a card that ended in front of the captain,
so a resolved card has rows while its `cards.ended_json` is set (`docs/card-authoring.md`,
"Unsent picks follow you").
The step `ended-card-drafts` adds the trigger `card_drafts_ended_closed`,
which deletes them in the write that clears `ended_json`:
the captain's Close,
and a card opened anew under the same id.
`CardDrafts` stays the only writer of the rows.

`cards.ended_json` takes one addition with no migration:
`quiet` is `true` on a card kept only for what the captain entered and has not sent,
until they reply under it.
A card ended before this change has no rows and no `quiet`,
and reads as it did.
A build without the step refuses the record,
as for any step it does not know.
