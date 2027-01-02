# Inspect a method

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
