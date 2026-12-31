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
For long methods, repeat the same query with the returned `offset`. The default page contains up to 40 lines.

## Read the instructions

- `getfield` reads a field. `putfield` writes one.
- `invokevirtual` can call an override. Check the receiver type and the called method.
- A body with only `0: return` performs no work. A missing body has no instructions to inspect.

For an example that distinguishes two similar methods, see [resident merchant](entities/trading.md#resident-merchant).
