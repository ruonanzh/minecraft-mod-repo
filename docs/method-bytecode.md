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
The default page contains up to 40 lines.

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

## Read the instructions

- `getfield` reads a field. `putfield` writes one.
- `invokevirtual` can call an override. Check the receiver type and the called method.
- A body with only `0: return` performs no work. A missing body has no instructions to inspect.

For an example that distinguishes two similar methods, see [resident merchant](entities/trading.md#resident-merchant).
