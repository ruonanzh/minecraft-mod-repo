# Inspect a method

Choose the query that fits the question. Use `inspect_game_api` for classes, fields and method signatures.
For several classes or a search across methods, see [local Java queries](#local-java-queries).

`inspect_game_code` reads the mapped Minecraft and NeoForge classes for the selected build.
The `bytecode` action uses the local JDK. It shows JVM instructions for one method name.
For NeoForge Java text, use `search_source` or `read` instead.

## Find the implementation

The class name can be simple or fully qualified. Use `$` for a nested class.
The method name is exact and case-sensitive. Omit the parentheses.

`inspect_game_code`

```json
{"action":"bytecode","query":"WanderingTrader","method":"getOffers"}
```

Check the declaring class in the result. This method belongs to `AbstractVillager` in 1.21.1.
The lookup checks the named class, then its mapped superclasses. It stops at the first class with a matching declaration.
It includes overloads from that class. It does not resolve interface defaults or predict which override a particular object will use.
For interfaces, query the interface directly. For an abstract method, check a concrete class.

Use `<init>` for constructors or `<clinit>` for the static initializer of the named class.
The default page contains up to 40 rows. Requests above 100 return up to 100 rows.
Long lines can reduce the number of rows on a page. Use `result.next` as the next offset until it returns `null`.

## Compare NeoForge APIs

`inspect_game_api` and `inspect_game_code` link matching NeoForge types to the [API Wiki](api/INDEX.md).
Each result lists up to three Javadoc pages and links to the task guides that compare those types.
Nested classes share the outer type's page. For inherited methods, the link follows the declaring class.

```js
const result = await tools.inspect_game_api({
  action: 'members', query: 'PlayerInteractEvent$RightClickBlock'
})
text(result.message)
text(result.wiki)
```

The paths are relative to the workspace. An empty array means this result has no matching local page.

## Find a call inside a method

Use `contains` to search the selected method bodies for literal, case-sensitive text before paging.
For example, find the call to `updateTrades` inside `AbstractVillager.getOffers`.

`inspect_game_code`

```js
const result = await tools.inspect_game_code({
  action: 'bytecode', query: 'AbstractVillager', method: 'getOffers',
  contains: 'updateTrades', context: 2
})
text(result.message)
```

Each match includes up to three lines on either side by default.
Set `context` to zero for matching lines and their signatures.
Without `contains`, the query ignores `context` and returns the unfiltered method.
Overlapping ranges share lines. Context stays inside each overload.
The match count excludes signatures and surrounding lines. The page total includes them.
A zero count means the selected bodies contain no matching text.

## Select an overload

In Code Mode, inspect the signatures for the method or constructor name.

`inspect_game_api`

```js
const result = await tools.inspect_game_api({
  action: 'members', query: 'MerchantOffer', member: 'MerchantOffer'
})
text(result.message)
```

Use `parameterTypes` to match the parameter types in order. The lookup selects the overload before it divides the output into pages.
For example, the following constructor takes two objects, two integers and a float.

`inspect_game_code`

```js
const query = {
  action: 'bytecode', query: 'MerchantOffer', method: '<init>',
  parameterTypes: ['ItemCost', 'ItemStack', 'int', 'int', 'float']
}
const result = await tools.inspect_game_code(query)
text(result.message)
if (result.next !== null) {
  const nextPage = await tools.inspect_game_code({ ...query, offset: result.next })
  text(nextPage.message)
}
```

Use fully qualified names if two classes share a simple name. For nested types, use `Outer$Inner`.
Use the JVM parameter type without generic arguments, such as `List` for `List<ItemStack>`.
Use array types for variable arguments, such as `ItemStack[]`.
An empty list selects a method with no parameters. Omit the list to see all overloads in the first declaring class.
With a filter, the lookup checks mapped superclasses for the first matching signature. Constructors and static initializers belong to the named class only.

Both tools return `status`, `message`, `total` and `next` in Code Mode.
`total` counts rows. A `null` value for `next` means there are no more pages.
For a matching method, `declaredIn` identifies the declaring class.

## Reuse a result in Code Mode

Keep a small result for a later call in the same session.

`inspect_game_api`

```js
const result = await tools.inspect_game_api({
  action: 'members', query: 'MerchantOffer', member: 'cost'
})
store('offerCosts', result)
text(result.message)
```

In a later call, select lines from that page without reading the class again.

```js
const saved = load('offerCosts')
if (saved) text(saved.message.split('\n').filter(line => line.includes('getCost')))
```

The same pattern works with `inspect_game_code`. Refresh stored results if the build or query changes.
The inspectors also keep recent class output in memory. Signatures and bytecode use separate entries.
Changing the JAR or the JDK path triggers a fresh class read.
The inspectors reuse successful version checks until the tool files change. Runtime checks still test the tools directly.

## Read the instructions

- `getfield` reads a field. `putfield` writes one.
- `invokevirtual` can call an override. Check the receiver type and the called method.
- A body with only `0: return` performs no work. A missing body has no instructions to inspect.

For an example that distinguishes two similar methods, see [resident merchant](entities/trading.md#resident-merchant).

## Local Java queries

The development JDK includes `javap` and `jar`. Use the mapped JAR for class names and bytecode.
Use the NeoForge sources JAR for Java text. For resources and translations, use `inspect_game_data`.

If you already have `search` results, the numbered archive paths identify the JARs.
`inspect_game_api` lists the mapped JAR. `inspect_game_code` lists the sources JAR.
Use the archive path alone, without a `!` entry suffix.

### Resolve paths from the workspace

Run this Bash example from the prepared workspace root. It uses the current game binding and local JDK without downloading files.
Run the commands you need in the same shell call. A blank archive path means the lookup found no unique match.
Check `check_runtime` if a required file is missing.

```bash
{
  IFS= read -r javap
  IFS= read -r jar
  IFS= read -r mapped
  IFS= read -r sources
} < <(node --input-type=module <<'JS'
import { sep } from 'node:path'
import { developmentPaths } from './.pi/lib/runtime-java.ts'
import { launcherNeoFormHome } from './.pi/lib/launcher-game.ts'
import { inspectGame } from './.pi/lib/inspect.ts'

const { binding, launcherGame, gradleHome, javap, jar } = await developmentPaths(process.cwd())
const neoFormHome = launcherNeoFormHome(launcherGame, gradleHome)
const paths = { ...binding, gradleHome, neoFormHome }
async function archive(scope, query) {
  const { source } = await inspectGame(paths, { scope, action: 'search', query, limit: 1 })
  return source.length === 1 ? source[0] : ''
}
const mapped = await archive('api', 'AbstractVillager.class')
const sources = await archive('code', 'PlayerInteractEvent.java')
for (const file of [javap, jar, mapped, sources]) console.log(file.split(sep).join('/'))
JS
)
printf '%s\n' "$javap" "$jar" "$mapped" "$sources"
```

### Compare classes and filter bytecode

`javap -p` lists declarations, including private members. Supply several fully qualified names to compare classes in one call.
For nested classes, use single quotes to preserve `$`.

```bash
npc=net.minecraft.world.entity.npc
"$javap" -classpath "$mapped" -p "$npc.AbstractVillager" "$npc.WanderingTrader"
```

`-p -c` includes bytecode for every method declared in the class. Omit the pipe for the full listing.
For inherited methods such as `getOffers`, inspect the declaring class.

```bash
"$javap" -classpath "$mapped" -p -c net.minecraft.world.entity.npc.AbstractVillager |
  rg -C 3 'getOffers\(|updateTrades'
```

### Find class paths and read source

`jar tf` lists archive entries. `unzip -p` reads one source file without extracting it to disk.

```bash
"$jar" tf "$mapped" | rg 'npc/(AbstractVillager|WanderingTrader)\.class'
unzip -p "$sources" net/neoforged/neoforge/event/entity/player/PlayerInteractEvent.java |
  rg -C 3 'class RightClickBlock'
```

`rg` and `unzip` are optional. The inspectors support class lookup, method filters and source reads without either command.
