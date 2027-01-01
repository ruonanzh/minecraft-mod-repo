// Shared Pi Desktop bridge. Linking a pose never writes the source file.
import { t } from "./locale";
export function msg(type: string, payload = {}) {
  parent.postMessage({ type: "editor:" + type, ...payload }, "*");
}

export function sendFeedback(path: string, body: string) {
  msg("sendPrompt", { text: path + "\n" + body, requestId: "feedback" });
}

export function hostError({ code, message }: { code?: string; message?: string }) {
  switch (code) {
    case "AGENT_BUSY":
      return t(
        "会话正忙，请稍后再发送。",
        "對話忙碌中，請稍後再傳送。",
        "Chat is busy. Try sending again shortly.",
      );
    case "NO_SESSION":
      return t(
        "未连接会话，无法发送。",
        "尚未連接對話，無法傳送。",
        "Connect to a chat to send feedback.",
      );
    case "SEND_FAILED":
      return t("发送失败，请重试。", "傳送失敗，請重試。", "Could not send feedback. Try again.");
    case "NOT_ALLOWED":
      return t("此处不允许这项操作。", "這裡不允許此操作。", "This action is unavailable here.");
    case "SCOPE_DENIED":
      return t(
        "编辑器无权读取此文件。",
        "編輯器無權讀取此檔案。",
        "The editor cannot access this file.",
      );
    case "TOO_LARGE":
      return t("文件太大，无法打开。", "檔案太大，無法開啟。", "This file is too large to open.");
    case "READ_FAILED":
      return t(
        "读取失败，请检查文件是否还在。",
        "讀取失敗，請檢查檔案是否還在。",
        "Cannot read the file. Check that it still exists.",
      );
    case "READ_ONLY":
      return t("文件只读。", "檔案唯讀。", "This file is read only.");
    case "SAVE_FAILED":
      return t("保存失败，请重试。", "儲存失敗，請重試。", "Could not save the model. Try again.");
    case "CONFLICT":
      return t("文件已变动。", "檔案已變更。", "The file has changed.");
    default:
      return message || code || t("操作失败。", "操作失敗。", "Operation failed.");
  }
}

export async function texture(s: string) {
  const bitmap = await createImageBitmap(
    new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: "image/png" }),
  );
  if (bitmap.width > 1024 || bitmap.height > 1024) {
    bitmap.close();
    throw Error(t("贴图过大", "貼圖過大", "Texture is too large"));
  }
  const c = document.createElement("canvas");
  c.width = bitmap.width;
  c.height = bitmap.height;
  const ctx = c.getContext("2d");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { w: c.width, h: c.height, p: ctx.getImageData(0, 0, c.width, c.height).data };
}
