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

export function siteMarkup(site: Site, lang?: string) {
  const [
    compare,
    move,
    turn,
    down,
    up,
    changes,
    filled,
    entities,
    outside,
    note,
    tip,
  ] =
    lang === "zh-CN"
      ? [
          "原地形",
          "移动建筑",
          "旋转 90°",
          "降低",
          "升高",
          "替换",
          "填入空气格",
          "涉及方块实体",
          "选区外",
          "保存只记录选址，不改存档。仅统计选区内的直接变化。",
          "开启移动后拖动建筑，按整格移动。",
        ]
      : lang === "zh-TW"
        ? [
            "原地形",
            "移動建築",
            "旋轉 90°",
            "降低",
            "升高",
            "替換",
            "填入空氣格",
            "涉及方塊實體",
            "選區外",
            "儲存只記錄選址，不改存檔。僅統計選區內的直接變化。",
            "開啟移動後拖動建築，按整格移動。",
          ]
        : [
            "Original terrain",
            "Move building",
            "Turn 90°",
            "Lower",
            "Raise",
            "Replaced",
            "Filled air",
            "Block entities",
            "Outside",
            "Save records this site only. Counts cover direct changes inside the snapshot.",
            "Enable Move building to drag in whole blocks.",
          ];
  const button = (id: string, label: string, toggle = false) =>
    '<button type="button" data-view="' +
    id +
    '"' +
    (toggle ? ' aria-pressed="false"' : "") +
    ">" +
    label +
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
  const stats = [
    ["replaced", changes],
    ["filled", filled],
    ["containers", entities],
    ["outside", outside],
  ]
    .map(
      ([id, label]) =>
        "<span>" + label + ' <b data-count="' + id + '"></b></span>',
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
      button("compare", compare, true) +
      button("move", move, true) +
      button("turn", turn) +
      '<input type="hidden" name="siteRotation" value="' +
      site.rotation +
      '"><output></output></div>',
    "<div>" +
      coords +
      button("down", "− " + down) +
      button("up", "+ " + up) +
      "</div>",
    "<div>" +
      stats +
      "</div><small data-materials></small><small>" +
      tip +
      " " +
      note +
      "</small></div>",
  ].join("");
}
