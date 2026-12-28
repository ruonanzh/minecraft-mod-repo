function url(path: string) {
  return path.split("/").map(encodeURIComponent).join("/")
    .replaceAll("(", "%28").replaceAll(")", "%29");
}

export function chatLink(workspacePath: string, name: string) {
  const label = name.replace(/\s+/g, " ").replace(/[\\[\]]/g, "\\$&");
  return "[" + label + "](" + url(workspacePath) + ")";
}

export function pageLink(pageRelativePath: string, name: string) {
  const label = name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return '<a href="' + url(pageRelativePath) + '">' + label + "</a>";
}
