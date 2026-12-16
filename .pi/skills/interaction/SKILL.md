---
name: interaction
description: "Use for showing gold block coordinates in single-player."
---

# Station Coordinates

## Inputs

Confirm paper or feather as the main-hand trigger.
Follow `mod-creator` for proposal approval, project binding and the meaning of `NAME`.

## Procedure

1. For a new project, use the Station Coordinates initialization in `mod-creator`.
2. Only in a freshly initialized `blank` project, confirm the generated `src/main/java/dev/gameragent/Main.java` is unchanged before copying.
   If confirmed, copy `reference/station-coordinates/src/main/java/dev/gameragent/Main.java` over that file. Otherwise stop and check the changes.
   For an existing project, change only the trigger. Never copy the reference over existing work.
3. For the feather revision, replace only the single `Items.PAPER` with `Items.FEATHER`.

## Acceptance

Run the matching build, validation and single-player test in `mod-creator`.
Use the gold block once. Expect one hit and one message with the block coordinates. Check the unchanged item count.
Expect no hits with stone, the other trigger, offhand use alone or spectator mode.

## Recovery

If results differ, check the hand, block and spectator guards. Check that only the server sends the message.
After a fix, rebuild and repeat acceptance.
