# Regenerate the NeoForge API Wiki

The committed [Wiki](../../docs/api/INDEX.md) works offline. Regeneration needs Node.js and JDK 21.
Set `JAVA_HOME` or put the JDK on `PATH`. Run these commands from the repository root.

```sh
node scripts/api-wiki/generate.mjs --check
node scripts/api-wiki/generate.mjs --write
node --test scripts/test-api-wiki.mjs
node scripts/check-doc-refs.mjs
node scripts/check-prompt-standard-en.mjs
```

The generator looks for the matching sources JAR in the Gradle cache. You can supply the local archive path after either option.
The generator does not download files. The check compares the generated pages in memory. The write command updates only the generated tree.
It removes obsolete pages bearing the generator marker. The topic guides stay separate.

For an upgrade, compare the new archive with its published SHA-256 in the [NeoForged Maven repository](https://maven.neoforged.net/releases/net/neoforged/neoforge/).
Update the checksum for the version from [the manifest](../../mod-repo.json) in [the generator](generate.mjs).
Review license headers, package changes, the coverage counts in the tests and links in [the task index](../../docs/api/INDEX.md).
Edit [package keywords](packages.tsv) and the topic guides separately. Keep these summaries distinct from the original Javadoc.
