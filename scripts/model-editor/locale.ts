// The host sends a language on editor:init and when the player switches languages.
export function locale(language?: string) {
  const value = language || (typeof document === "undefined" ? "" : document.documentElement.lang);
  if (/^en\b/i.test(value)) return "en-US";
  return /^zh-(TW|Hant|HK|MO)\b/i.test(value) ? "zh-TW" : "zh-CN";
}

export function t(simplified: string, traditional: string, english: string) {
  const lang = locale();
  return lang === "en-US" ? english : lang === "zh-TW" ? traditional : simplified;
}
