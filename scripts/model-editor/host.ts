// Shared Pi Desktop bridge. Linking a pose never writes the source file.
export function msg(type: string, payload = {}) {
  parent.postMessage({ type: "editor:" + type, ...payload }, "*");
}

export function sendFeedback(path: string, body: string) {
  msg("sendPrompt", { text: path + "\n" + body, requestId: "feedback" });
}

export async function texture(s: string) {
  const bitmap = await createImageBitmap(
    new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: "image/png" }),
  );
  if (bitmap.width > 1024 || bitmap.height > 1024) {
    bitmap.close();
    throw Error("贴图过大");
  }
  const c = document.createElement("canvas");
  c.width = bitmap.width;
  c.height = bitmap.height;
  const ctx = c.getContext("2d");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { w: c.width, h: c.height, p: ctx.getImageData(0, 0, c.width, c.height).data };
}
