# Pets and commands

See [mob behavior](behavior.md) for scope, interaction events and targeting.

## Ownership

In 1.21.1, `TamableAnimal` stores the owner's UUID and the order to sit.
The owner can be offline. A missing player object does not establish that a pet has no owner.
Foxes use trusted players. Trust alone does not provide the commands of a tamed wolf.

`inspect_game_api`

```json
{"action":"members","query":"TamableAnimal","member":"Owner"}
```

For custom taming, see `AnimalTameEvent` in NeoForge and the caller that handles cancellation.
Compare the item cost and result for a failed attempt, a successful attempt and an already tamed animal.

## Actions and saved state

`FollowOwnerGoal` and `SitWhenOrderedToGoal` use the pet's state.
An order to sit can persist while the visible pose changes.
`OwnerHurtByTargetGoal` concerns attacks on the owner. `OwnerHurtTargetGoal` concerns attacks by the owner.
Compare what happens when a different player interacts or the owner changes the active command.

[Data attachments](../wiki/neoforged/versioned_docs/version-1.21.1/datastorage/attachments.md) with a serializer can preserve extra state on an existing mob.
[Entity synchronization](../wiki/neoforged/versioned_docs/version-1.21.1/networking/entities.md) covers changing fields on your own entity.
Saving data does not send it to clients. Client updates alone do not save it to disk.
After a reload, compare the pet's UUID, owner, command and actual response.

## Harbor Cat

The [example](../../reference/pocket_pet/src/main/java/dev/gameragent/Main.java) gives a cat a separate type with the vanilla appearance and behavior.
For a new example project, initialize a blank mod with the example ID.
Replace `NAME` with the bound directory name.

```sh
node tools/mod-dev/run.ts init NAME blank pocket_pet
```

Copy the contents of `reference/pocket_pet/src/main/` into the new project's `src/main/`.
Replace the generated placeholder `Main.java` and manifest. Keep the generated build files.

```sh
node tools/mod-dev/run.ts build NAME --offline
```

The shapeless recipe takes an egg, raw salmon and string.
Use the resulting spawn egg on open ground. Offer raw cod or raw salmon. Taming can take several attempts.
The owner can use an empty hand to switch between sitting and following.
For an authorized [client check](../behavior-checks.md), copy [Behavior.java](../../reference/pocket_pet/Behavior.java) to the example project's `.preview/Behavior.java`.
See [project commands](../project-commands.md) for build options.

```sh
node tools/mod-dev/run.ts test NAME --offline --check muted --check recipe --check spawn --check owner --check sit --check owner-reload --check sit-reload --check stand --check follow
```
