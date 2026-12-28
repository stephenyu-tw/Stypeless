import type { SampleScenario } from "./types";

export const SAMPLE_SCENARIOS: SampleScenario[] = [
  {
    id: "zh-tw-standup",
    lang: "zh-TW",
    profile: "slack",
    title: {
      "zh-TW": "台灣技術站會（中英夾雜）",
      ja: "台湾テックスタンドアップ（日中英コードスイッチ）",
      en: "Taiwan tech standup (CJK + English)",
      vi: "Standup kỹ thuật Đài Loan (Trung + Anh)",
    },
    raw: "嗯那個就是我們這個 sprint 的那個 Qwen3 ASR 整合啊然後知識衛星那邊的 API 延遲有點高嗯不對應該是 p95 延遲大概 八百毫秒然後那個就是我們要在星期三...啊不對改成星期四下午三點跟 Antigravity 團隊 sync 一下",
    expectedHighlights: ["Qwen3-ASR", "知識衛星", "Antigravity", "星期四"],
    translationTargets: {
      en: "For this sprint's Qwen3-ASR integration, the Knowledge Satellite API p95 latency is about 800 milliseconds. We will sync with the Antigravity team on Thursday at 3pm.",
      ja: "このスプリントのQwen3-ASR統合について、知識衛星側のAPIのp95レイテンシはおよそ800ミリ秒です。木曜日の午後3時にAntigravityチームとsyncします。",
      vi: "Về việc tích hợp Qwen3-ASR trong sprint này, độ trễ p95 API phía Knowledge Satellite khoảng 800 mili giây. Chúng ta sẽ sync với team Antigravity vào thứ Năm lúc 3 giờ chiều.",
    },
  },
  {
    id: "ja-keigo",
    lang: "ja",
    profile: "email",
    keigo: "business",
    title: {
      "zh-TW": "日文商務敬語（贅詞與自我修正）",
      ja: "日本語ビジネス敬語（フィラーと自己訂正）",
      en: "Japanese business keigo (fillers + self-correction)",
      vi: "Kính ngữ thương mại tiếng Nhật (từ đệm + tự sửa)",
    },
    raw: "えーとあの来週の火曜日ですねあいや水曜日の午後三時にあの田中部長にご報告させていただきたく存じますまあその資料はもう準備できております",
    expectedHighlights: ["水曜日", "田中部長", "ご報告"],
    translationTargets: {
      "zh-TW": "下週三下午三點向田中部長報告。資料已經準備完成。",
      en: "I will report to Director Tanaka next Wednesday at 3pm. The materials are already prepared.",
      vi: "Tôi sẽ báo cáo với trưởng phòng Tanaka vào 3 giờ chiều thứ Tư tuần sau. Tài liệu đã được chuẩn bị xong.",
    },
  },
  {
    id: "en-product",
    lang: "en",
    profile: "notion",
    title: {
      "zh-TW": "英文產品會議（贅詞與改口）",
      ja: "英語プロダクト会議（フィラーと訂正）",
      en: "English product meeting (fillers + correction)",
      vi: "Họp sản phẩm tiếng Anh (từ đệm + tự sửa)",
    },
    raw: "um so like we should uh ship the the dashboard on Tuesday no wait Wednesday at 3pm and you know ping the design team",
    expectedHighlights: ["Wednesday", "dashboard", "design team"],
    translationTargets: {
      "zh-TW": "我們應該在星期三下午三點推出儀表板，並通知設計團隊。",
      ja: "水曜日の午後3時にダッシュボードをリリースし、デザインチームに連絡すべきです。",
      vi: "Chúng ta nên ship dashboard vào thứ Tư lúc 3 giờ chiều và ping team design.",
    },
  },
  {
    id: "vi-standup",
    lang: "vi",
    profile: "slack",
    vietnameseRegister: "colleague",
    title: {
      "zh-TW": "越南語站會（越英夾雜與改口）",
      ja: "ベトナム語スタンドアップ（越英コードスイッチ）",
      en: "Vietnamese standup (VI + EN, fillers + correction)",
      vi: "Standup tiếng Việt (Việt + Anh, từ đệm + tự sửa)",
    },
    raw: "ừm thì là sprint này tích hợp Qwen3 ASR với Knowledge Satellite, độ trễ p95 khoảng 800 mili giây. họp thứ Ba... à không thứ Năm lúc 3 giờ chiều để sync với team Antigravity",
    expectedHighlights: ["Qwen3-ASR", "thứ Năm", "Antigravity"],
    translationTargets: {
      "zh-TW": "我們這個 sprint 的 Qwen3-ASR 整合，知識衛星那邊的 API p95 延遲大約 800 毫秒。我們要在星期四下午三點跟 Antigravity 團隊 sync",
      en: "For this sprint's Qwen3-ASR integration, the Knowledge Satellite API p95 latency is about 800 milliseconds. We will sync with the Antigravity team on Thursday at 3pm.",
      ja: "このスプリントのQwen3-ASR統合について、知識衛星側のAPIのp95レイテンシはおよそ800ミリ秒です。木曜日の午後3時にAntigravityチームとsyncします。",
    },
  },
  {
    id: "vi-email",
    lang: "vi",
    profile: "email",
    vietnameseRegister: "formal",
    title: {
      "zh-TW": "越南語正式郵件（Kính gửi / Trân trọng）",
      ja: "ベトナム語フォーマルメール",
      en: "Vietnamese formal email (Kính gửi / Trân trọng)",
      vi: "Email trang trọng (Kính gửi / Trân trọng)",
    },
    raw: "ờ nói chung là em muốn gửi báo cáo tuần này cho anh chị, ý mình là bản đã cập nhật số liệu p95",
    expectedHighlights: ["báo cáo", "p95"],
    translationTargets: {
      en: "I would like to send this week's report with the updated p95 figures.",
      "zh-TW": "我想寄出本週報告，也就是已更新 p95 數據的版本。",
      ja: "今週の報告書、つまりp95数値を更新した版をお送りしたいです。",
    },
  },
];

export function getSample(id: string): SampleScenario | undefined {
  return SAMPLE_SCENARIOS.find((sample) => sample.id === id);
}
