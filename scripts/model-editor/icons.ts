const icons = {
  cube: "M12 2 22 7.5v10L12 23 2 17.5v-10ZM2 7.5l10 5.6 10-5.6M12 13v10",
  undo: "M9 5 3 11l6 6M3 11h11q7 0 7 8",
  redo: "M15 5l6 6-6 6M21 11H10q-7 0-7 8",
  open: "M3 17V5h7l2 3h8v3M3 19l3-8h16l-3 8Z",
  image: "M3 3h18v18H3ZM3 17l5-5 4 4 5-6 4 4M10 8a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 1 1 3.2 0",
  save: "M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  plus: "M4 12h16M12 4v16",
  minus: "M4 12h16",
  eye: "M1 12Q12-4 23 12 12 28 1 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  off: "M2 2l20 20M3 8l-2 4q7 9 14 6M9 6q7-3 14 6l-3 4",
  reset: "M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7",
  grid: "M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18",
  compare: "M12 2v20M9 5H3v14h6m6 0h6V5h-6",
  copy: "M8 8h13v13H8ZM4 16H3V3h13v1",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3l-1 2m0 3v.1",
  note: "M4 4h16v12H9l-5 4Z",
};
export const icon = (name) =>
  '<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
  icons[name] +
  '"/></svg>';
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)));
