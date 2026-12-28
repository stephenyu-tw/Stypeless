import * as OpenCC from "opencc-js";
import type { TextChange } from "./types";

const converter = OpenCC.Converter({ from: "cn", to: "tw" });

const TAIWAN_PHRASES: Array<[RegExp, string]> = [
  [/软件/g, "軟體"],
  [/軟件/g, "軟體"],
  [/信息/g, "資訊"],
  [/网络/g, "網路"],
  [/網絡/g, "網路"],
  [/视频/g, "影片"],
  [/視頻/g, "影片"],
  [/默认/g, "預設"],
  [/默認/g, "預設"],
  [/质量/g, "品質"],
  [/質量/g, "品質"],
  [/程序(?!員|员)/g, "程式"],
  [/服务器/g, "伺服器"],
  [/服務器/g, "伺服器"],
  [/内存/g, "記憶體"],
  [/內存/g, "記憶體"],
  [/硬盘/g, "硬碟"],
  [/硬盤/g, "硬碟"],
  [/鼠标/g, "滑鼠"],
  [/打印/g, "列印"],
  [/短信/g, "簡訊"],
  [/博客/g, "部落格"],
  [/激光/g, "雷射"],
  [/土豆/g, "馬鈴薯"],
];

const SIMPLIFIED_HINT = /[国门开关东车这为说时会过还对经现发后从无与长万么于云电风飞马鸟鱼龙]/;

export function normalizeZhTw(text: string): { text: string; changes: TextChange[] } {
  const original = text;
  let next = containsSimplifiedHint(text) ? converter(text) : text;
  for (const [pattern, replacement] of TAIWAN_PHRASES) {
    next = next.replace(pattern, replacement);
  }
  next = next.replace(/儀錶板/g, "儀表板");
  next = next
    .replace(/,/g, (match, offset, source) => (hasNearbyHan(source, offset) ? "，" : match))
    .replace(/\?/g, (match, offset, source) => (hasNearbyHan(source, offset) ? "？" : match))
    .replace(/!/g, (match, offset, source) => (hasNearbyHan(source, offset) ? "！" : match))
    .replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, "$1$2");

  const changes: TextChange[] = [];
  if (next !== original) {
    changes.push({
      kind: "normalize",
      before: original,
      after: next,
      detail: SIMPLIFIED_HINT.test(original)
        ? "Converted Simplified Chinese leakage to Traditional Chinese (Taiwan)"
        : "Normalized Traditional Chinese (Taiwan) phrasing and punctuation",
    });
  }
  return { text: next, changes };
}

function hasNearbyHan(source: string, offset: number): boolean {
  const slice = source.slice(Math.max(0, offset - 2), offset + 3);
  return /[\u4e00-\u9fff]/.test(slice);
}

function containsSimplifiedHint(text: string): boolean {
  return SIMPLIFIED_HINT.test(text) || converter(text) !== text && /[国门开关东车这为说时会过还对经现]/.test(text);
}

export function containsSimplifiedLeakage(text: string): boolean {
  return containsSimplifiedHint(text);
}
