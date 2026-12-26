// One instance per installation. Checks and other users of the download
// helpers do not contribute to the report.
export type LocalSource =
  | "launcher"
  | "system"
  | "environment"
  | "bootstrap"
  | "cache"
  | "play"
  | "neoform"
  | "local";

export type Source = LocalSource | "download" | "unknown";

type DependencyRecord = { name: string; source: Source; count?: number };

export class RuntimeReport {
  readonly records = new Map<string, DependencyRecord>();
  readonly created: string[] = [];

  record(name: string, source: Source, count?: number) {
    // A download can become an input to another step in this installation.
    if (count === undefined) {
      if (source !== "download" && this.records.has("download/" + name)) return;
      for (const [id, item] of this.records)
        if (item.name === name) this.records.delete(id);
    }
    const key = source + "/" + name;
    if (count !== undefined) count += this.records.get(key)?.count ?? 0;
    this.records.set(key, { name, source, count });
  }
}
