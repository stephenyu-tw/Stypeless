# Stypeless

本機優先（$0）的企業級四語語音輸入與 AI 聽寫套件，支援 **繁體中文（zh-TW）**、**English**、**日本語** 與 **Tiếng Việt**，並處理中英、日英、越英夾雜。

預設走本機 ASR / LLM。若本機伺服器未啟動且未設定雲端金鑰，會改用內建規則引擎，並提示一鍵安裝指令。

## 快速開始

```bash
npm install
npm test
npm run dev
```

開啟 `http://127.0.0.1:3000`。沒有麥克風時，可直接執行內建範例。

本機免費安裝：

```bash
bash scripts/setup-local.sh
```

## 核心能力

- 贅詞移除、自我修正、詞彙庫、個資遮罩、應用風格設定
- 繁中台灣用語與標點正規化，避免簡體殘留
- 日文敬語切換：カジュアル / 丁寧語 / ビジネス敬語
- 越南語聲調符號保留、`ừm` / `à không` 清理、Slack 的 anh/chị/em 與 Email 的 Kính gửi / Trân trọng
- 四語互譯、選取改寫、並排差異與延遲拆解
- 預設 ASR：Qwen3-ASR-1.7B；筆電潤飾：`qwen3:8b`；高階：`qwen4:35b-a3b`
- Electron 桌面伴侶：全域快捷鍵聽寫並貼上到目前應用程式

## 自架

```bash
docker compose up
helm upgrade --install stypeless ./helm/stypeless
```

舊指令 `helm upgrade --install voxforge ./helm/voxforge` 仍可使用。授權條款見 [LICENSE](LICENSE)。
