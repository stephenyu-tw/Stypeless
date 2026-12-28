# VoxForge

開源企業級多語語音輸入與 AI 聽寫套件，專為 **繁體中文（zh-TW）**、**日本語** 與 **English** 設計，並支援中英夾雜。

VoxForge 採 MIT 授權，可自架。網頁工作室在沒有 API 金鑰時，仍可用瀏覽器 Web Speech API 與內建確定性清理引擎運作。

## 快速開始

```bash
npm install
npm test
npm run dev
```

開啟 `http://127.0.0.1:3000`。沒有麥克風時，可直接執行內建範例。

## 核心能力

- 贅詞移除、自我修正、詞彙庫、個資遮罩、應用風格設定
- 繁中台灣用語與標點正規化，避免簡體殘留
- 日文敬語切換：カジュアル / 丁寧語 / ビジネス敬語
- 跨語翻譯、選取改寫、並排差異與延遲拆解
- 零資料保留、僅限地端路由、稽核日誌與成本比較
- Electron 桌面伴侶：全域快捷鍵聽寫並貼上到目前應用程式

## 自架

```bash
docker compose up
helm upgrade --install voxforge ./helm/voxforge
```

授權條款見 [LICENSE](LICENSE)。
