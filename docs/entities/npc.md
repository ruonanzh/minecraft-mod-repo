# NPC interactions and rewards

## Who receives the change?

An entity type can represent many individuals. A profession can include villagers across an entire world.
For a specific character, identify the individual by a saved marker or UUID. Players can change display names.
For one resident per building, a [template entity](../structure/vanilla.md#template-entities) can carry its own data.
The [waystation merchant](trading.md#waystation-merchant) uses this approach.

A template can place a new individual at each generated site. A fixed UUID in a reusable template can cause identity conflicts.
For a resident who joins an existing population, consider when the game loads the same area again.
If a character can die, decide whether the site should remember that character.

## Dialogue and interaction

The [interaction events](behavior.md#existing-interactions) expose the target, player and hand.
For a greeting, a server message may suffice. For a purchase, the [trading menu](trading.md) already handles an exchange.
If a choice changes the world, the server checks the current player, target, range and eligibility again.
An interaction can reach both hands. A second event can otherwise repeat the message or consume another item.
Leave unrelated targets and actions available to the game.

`inspect_game_code`

```json
{"action":"search_source","query":"class EntityInteract extends PlayerInteractEvent"}
```

## Where progress belongs

| Intended scope | What to remember |
| --- | --- |
| One shared reward | The character or site has already given it. |
| Once per player across all sites | The player's record contains the reward ID. |
| Once per player at each site | The claim identifies the player, reward and site. |

For progress on a player, [data attachments](../wiki/neoforged/versioned_docs/version-1.21.1/datastorage/attachments.md) need a serializer to survive saving.
Attachments do not automatically survive player death. See `copyOnDeath` and `PlayerEvent.Clone` for respawn behavior.
For shared world records, see [saved data](../wiki/neoforged/versioned_docs/version-1.21.1/datastorage/saveddata.md).
Saving progress and updating a screen are separate operations.

## Check an exchange

Compare inventories and progress before and after the action. A message alone cannot establish that a reward changed hands.
Consider a short payment, cancellation, a full inventory and the same request twice.
If the player can pay from several slots, count only eligible items. Account for any remainder when giving the reward.
After a reload, check the same player again. A different player can reveal a shared flag that blocks individual claims.
An additional server identity tests eligibility. Only another client can establish what that player sees.
