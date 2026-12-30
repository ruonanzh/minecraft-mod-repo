# Import and place a structure in Minecraft Java Edition 1.21.1

A structure is a compressed `.nbt` file. Placing it can replace blocks, including with explicit air, and start fluid updates.
Try a copy of the world first. A preview leaves the world unchanged.

For a saved site card, [import into a world copy](world.md#import-into-a-world-copy) with `import_structure`.
The instructions below cover manual placement in an open world.

## File location and template ID

The active launcher profile selects the game directory. For a local world, the world directory is `<gameDir>/saves/<world>`.
On a server, the server operator manages the world files.

For the template ID `workshop:garden/arch`, either location works in this version.

| Source | File relative to the source root |
| --- | --- |
| World directory | `generated/workshop/structures/garden/arch.nbt` |
| Enabled data pack root, beside `pack.mcmeta` | `data/workshop/structure/garden/arch.nbt` |

The world path uses plural `structures`. The data pack path uses singular `structure`.
The data pack format for 1.21.1 is `48`. A loose world file needs no data pack.
Use lowercase names. The namespace comes before the colon. The path follows it without the `.nbt` extension.

For a loose file, close the world, create the directories, copy the NBT and reopen the world.
On a running server, an authorized `/reload` also refreshes cached templates and reloads data packs.

## Placement

The command requires permission level 2. For a local world, enable commands.
Choose clear space and load the chunks across the whole footprint, including its far edge.
With the default rotation and mirror, the target marks the structure origin at local `[0, 0, 0]`.
The coordinates below use the command source's current position.

```text
/place template workshop:garden/arch ~ ~ ~
```

The structure block interface limits each size field to 48 blocks. For any larger dimension, use `/place template`.
The command has no corresponding 48-block size check.

For smaller templates, a player in Creative mode with permission level 2 can also use a structure block.
Select Load mode, enter the template ID and choose the offset. Press Load.
If the first press only prepares the size, check the bounding box and press Load again to place the structure.

## Version references

Minecraft Java Edition 1.21.1 uses `DataVersion 3955`.
The matching game code defines lookup in `StructureTemplateManager` and command placement in `PlaceCommand`.
`ServerboundSetStructureBlockPacket` and `StructureBlockEntity` handle interface size limits and the preparation step.
