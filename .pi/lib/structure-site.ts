export type SiteOptions = {
  terrain?: string;
  at?: number[];
  rotation?: number;
  preview?: boolean;
  hide?: { from: number[]; to: number[] }[];
  view?: "building" | "overview";
  camera?: number[];
  target?: number[];
};
type Site = {
  world: string;
  dimension: string;
  origin: number[];
  at: number[];
  rotation: number;
  terrain?: string;
};
export type Placement = {
  site?: Site;
  framing?: { camera: number[]; target: number[]; adjusted: boolean };
  changes?: { pos: number[]; before: string; after: string }[];
  stats?: {
    size: number[];
    placed: number;
    unchanged: number;
    replaced: number;
    filled: number;
    cleared: number;
    containers: number;
    outside: number;
    materials: Record<string, number>;
  };
};

export function siteText({ site, stats }: Placement) {
  if (!site || !stats) return "";
  const items = Object.entries(stats.materials)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([id, n]) => id + " " + n);
  return (
    "\nSite: " +
    site.world +
    " | " +
    site.dimension +
    " | [" +
    site.at +
    "] | " +
    site.rotation +
    " deg" +
    "\nDirect changes: " +
    stats.replaced +
    " replaced (" +
    stats.cleared +
    " cleared), " +
    stats.filled +
    " filled, " +
    stats.containers +
    " block entities affected, " +
    stats.outside +
    " outside the snapshot." +
    (items.length ? "\nReplaced: " + items.join(", ") : "") +
    (stats.outside
      ? "\nNOTE: Counts and image exclude blocks outside the snapshot."
      : "")
  );
}

export function siteMarkup(site: Site, labels: Record<string, string>) {
  const button = (id: string, toggle = false) =>
    '<button type="button" data-view="' +
    id +
    '"' +
    (toggle ? ' aria-pressed="false"' : "") +
    ">" +
    labels[id] +
    "</button>";
  const coords = ["X", "Y", "Z"]
    .map(
      (key, i) =>
        "<label>" +
        key +
        ' <input type="number" step="1" name="site' +
        key +
        '" value="' +
        site.at[i] +
        '"></label>',
    )
    .join("");
  const stats = ["replaced", "filled", "containers", "outside"]
    .map(
      (id) =>
        "<span>" + labels[id] + ' <b data-count="' + id + '"></b></span>',
    )
    .join("");
  return [
    "<style>.mc-site{background:#1d3443;padding:12px 16px;display:grid;gap:9px;font:14px/1.5 system-ui}.mc-site>div{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.mc-site input{background:#122834;color:#fff;border:1px solid #537280;border-radius:6px;padding:6px;width:9ch;font:inherit}.mc-site b{font-variant-numeric:tabular-nums;color:#99eacb}.mc-site [data-count=outside]:not([data-zero]){color:#ffbe89}.mc-site small{overflow-wrap:anywhere}.mc-site [data-materials]:empty{display:none}.mc-site span{margin-right:7px}.mc-site output{color:#ffd89a}.mc-scene[data-moving=true] canvas{cursor:move}</style>",
    '<div class="mc-site"><small>' +
      (site.world + " / " + site.dimension)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;") +
      "</small><div>" +
      button("compare", true) +
      button("move", true) +
      button("turn") +
      '<input type="hidden" name="siteRotation" value="' +
      site.rotation +
      '"><output></output></div>',
    "<div>" +
      coords +
      button("down") +
      button("up") +
      "</div>",
    "<div>" +
      stats +
      "</div><small data-materials></small><small>" +
      labels.siteHint +
      "</small></div>",
  ].join("");
}
