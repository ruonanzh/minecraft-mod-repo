# Minimal Mixin mod

Poppy Glow targets Minecraft Java Edition 1.21.1, NeoForge 21.1.268 and Java 21.
Use a poppy on a cow to give it Glowing for 100 ticks. The player keeps the flower.
An empty bucket still milks an adult cow.

## How NeoForge loads the injection

| File | Connection |
| --- | --- |
| [Main.java](../reference/poppy_glow/src/main/java/dev/gameragent/Main.java) | `@Mod("poppy_glow")` matches the manifest's `modId`. The entry point stays outside the Mixin package. |
| [neoforge.mods.toml](../reference/poppy_glow/src/main/resources/META-INF/neoforge.mods.toml) | In the [`[[mixins]]` table](wiki/neoforged/versioned_docs/version-1.21.1/gettingstarted/modfiles.md#mixin-configuration-properties), `config = "poppy_glow.mixins.json"` points to the file at the JAR root. |
| [poppy_glow.mixins.json](../reference/poppy_glow/src/main/resources/poppy_glow.mixins.json) | `package` and the relative name `CowMixin` identify the class. `defaultRequire: 1` requires at least one matching injection point. |
| [CowMixin.java](../reference/poppy_glow/src/main/java/dev/gameragent/poppyglow/mixin/CowMixin.java) | `@Mixin(Cow.class)` selects the class. `@Inject` runs the handler at the start of `mobInteract`. |

This example uses the generated Gradle files unchanged. It needs no extra Mixin dependency, plugin or refmap.

## Adapt the handler

Check the [declaring class and method signature](method-bytecode.md#find-the-implementation) in the target build.

`inspect_game_code`

```json
{"action":"bytecode","query":"Cow","method":"mobInteract","parameterTypes":["Player","InteractionHand"]}
```

Here `Cow` declares one `mobInteract` method. The handler takes the same arguments, followed by `CallbackInfoReturnable<InteractionResult>`.
The handler runs on the cow. Only the server adds the effect.

For a poppy, `setReturnValue` ends the cancellable call with the interaction result for that side.
For other items, a plain return lets Minecraft continue the original method.

## Run the example

Start with a new project at the workspace root.

```sh
node tools/mod-dev/run.ts init poppy_glow blank
```

Copy the contents of [src/main](../reference/poppy_glow/src/main/) into `your_mods/poppy_glow/src/main/`, replacing the generated example files.
Keep the generated build files.

```sh
node tools/mod-dev/run.ts build poppy_glow --offline
```

For an [authorized client check](behavior-checks.md), copy [Behavior.java](../reference/poppy_glow/Behavior.java) to `your_mods/poppy_glow/.preview/Behavior.java`.

```sh
node tools/mod-dev/run.ts test poppy_glow --offline --check muted --check milk --check no-glow --check accepted --check duration --check flower --check expired
```

The check calls the player's interaction method on the integrated server. It also captures a frame during the effect.
With debug logging enabled, `Mixing CowMixin from poppy_glow.mixins.json into net.minecraft.world.entity.animal.Cow` identifies the applied injection.

If the mod loads without the effect, check the manifest first.
In a control build without `[[mixins]]`, the class and JSON were present and `validate_mod` passed.
The interaction still produced zero ticks of Glowing.
