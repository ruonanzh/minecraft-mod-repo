// File pins reviewed for specific upstream builds. Update them when changing the targets.
const mojangInputs = new Map([
  [
    "1.21.1",
    {
      client: {
        size: 26836906,
        sha1: "30c73b1c5da787909b2f73340419fdf13b9def88",
      },
      developmentDownloads: {
        server: {
          size: 51627615,
          sha1: "59353fb40c36d304f2035d51e7d6e6baa98dc05c",
          extension: "jar",
        },
        client_mappings: {
          size: 9598610,
          sha1: "2244b6f072256667bcd9a73df124d6c58de77992",
          extension: "txt",
        },
        server_mappings: {
          size: 7456063,
          sha1: "03f8985492bda0afc0898465341eb0acef35f570",
          extension: "txt",
        },
      },
    },
  ],
]);

const neoForgeBuilds = new Map([
  [
    "1.21.1/21.1.268",
    {
      // FML's VersionSupportMatrix also tests these versions on Minecraft 1.21.1.
      fmlVersion: "4.0.45",
      compatibleMinecraft: ["1.21"],
      compatibleNeoForge: ["21.0.166"],
      neoFormVersion: "1.21.1-20240808.144430",
      versionManifestSha256:
        "3d180620c5ece2972053feb3d05500f55bd3d06d46e48ea4fc31e445a2b5663e",
      universal: {
        size: 3565563,
        sha1: "f3e3e761291caa64274042cddc3ca65457a1a214",
      },
      binaryPatcher: {
        file: "net/neoforged/installertools/binarypatcher/2.1.2/binarypatcher-2.1.2-fatjar.jar",
        size: 624217,
        sha256:
          "9d73d565b775c8ec9da83da6d2a25454c7aad95eba22f64def9261f214cc49ba",
      },
      // Generated client, SRG and extra JARs from the verified 2026-12-16 pilot.
      legacyGeneratedSha256: [
        "374997701b28d3c9374d5dd5fa8bdd96e4143a6786ccba660246b4451a0be23d",
        "a649bd3ce77f122d0f83ae1b37b4b303e662470f928b9bee5fbc76580805ffd4",
        "fd02f80f4eec9dfaa1714cb62595d013cbac03d52d19dd0623d1922b999c40b7",
      ],
    },
  ],
]);

export function runtimeCompatibility(minecraft: string, neoforge: string) {
  const mojang = mojangInputs.get(minecraft);
  if (!mojang)
    throw Error(
      `RUNTIME_ALIGNMENT: Review the Mojang input pins for Minecraft ${minecraft} in .pi/lib/runtime-compatibility.ts.`,
    );
  const neoForge = neoForgeBuilds.get(`${minecraft}/${neoforge}`);
  if (!neoForge)
    throw Error(
      `RUNTIME_ALIGNMENT: Review the NeoForge ${neoforge} installer output pins for Minecraft ${minecraft} in .pi/lib/runtime-compatibility.ts.`,
    );
  return { mojang, neoForge };
}
