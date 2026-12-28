export const SAMPLE_CARDS = [
  {
    id: "zh-tw-standup",
    lang: "zh-TW" as const,
    profile: "slack",
    title: {
      "zh-TW": "台灣技術站會（中英夾雜）",
      ja: "台湾テックスタンドアップ（日中英コードスイッチ）",
      en: "Taiwan tech standup (CJK + English)",
    },
    raw: "嗯那個就是我們這個 sprint 的那個 Qwen3 ASR 整合啊然後知識衛星那邊的 API 延遲有點高嗯不對應該是 p95 延遲大概 八百毫秒然後那個就是我們要在星期三...啊不對改成星期四下午三點跟 Antigravity 團隊 sync 一下",
  },
  {
    id: "ja-keigo",
    lang: "ja" as const,
    profile: "email",
    keigo: "business",
    title: {
      "zh-TW": "日文商務敬語（贅詞與自我修正）",
      ja: "日本語ビジネス敬語（フィラーと自己訂正）",
      en: "Japanese business keigo (fillers + self-correction)",
    },
    raw: "えーとあの来週の火曜日ですねあいや水曜日の午後三時にあの田中部長にご報告させていただきたく存じますまあその資料はもう準備できております",
  },
  {
    id: "en-product",
    lang: "en" as const,
    profile: "notion",
    title: {
      "zh-TW": "英文產品會議（贅詞與改口）",
      ja: "英語プロダクト会議（フィラーと訂正）",
      en: "English product meeting (fillers + correction)",
    },
    raw: "um so like we should uh ship the the dashboard on Tuesday no wait Wednesday at 3pm and you know ping the design team",
  },
];
