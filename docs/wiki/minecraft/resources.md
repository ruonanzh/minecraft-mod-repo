# Where a resource comes from

Checked 2026-12-16 with Minecraft Java Edition 1.21.1 and NeoForge 21.1.268.
[Local inspection](../../INDEX.md) and [versioned documentation](https://docs.neoforged.net/docs/1.21.1/resources/).

Client assets use `assets/<namespace>/`. Server data uses `data/<namespace>/`, including [recipes](recipes.md) and [loot](loot.md).
The namespace and path identify a resource within its type. A localized label cannot establish that identity.
Two packs can supply the same path. Pack priority matters for replacement resources. Tags can combine values across packs.

Local `read` of `assets/minecraft/models/item/stick.json` shows `parent` set to `minecraft:item/handheld`.
Its `textures.layer0` names `minecraft:item/stick`. This texture reference resolves under `assets/minecraft/textures/item/` with a `.png` suffix.
A shared parent can affect several models. Compare references before changing a common file.

Game labels are available through `translate` with the matching locale. Project translations belong under `assets/<namespace>/lang/<locale>.json`.
Compare the selected archive, bound source and packaged path when a resource appears unchanged.
