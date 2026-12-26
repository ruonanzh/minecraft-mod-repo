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
    const key = source + "/" + name;
    if (count !== undefined) count += this.records.get(key)?.count ?? 0;
    this.records.set(key, { name, source, count });
  }
}
