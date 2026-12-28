# Stypeless

Bộ nhập liệu giọng nói và AI dictation 4 ngôn ngữ, ưu tiên chạy local ($0): **Tiếng Việt (`vi`)**, **繁體中文 (`zh-TW`)**, **English (`en`)** và **日本語 (`ja`)**, kể cả nói xen Việt–Anh.

Mặc định dùng ASR/LLM trên máy. Nếu chưa bật server local và chưa dán khóa cloud, Stypeless vẫn làm sạch bằng bộ quy tắc sẵn có và hiện hướng dẫn cài một lệnh.

## Bắt đầu nhanh

```bash
npm install
npm test
npm run dev
```

Mở `http://127.0.0.1:3000`. Không có micro thì chạy mẫu có sẵn.

Cài local miễn phí:

```bash
bash scripts/setup-local.sh
powershell -File scripts/setup-local.ps1
```

## Năng lực chính

- Giữ dấu thanh tiếng Việt, xóa từ đệm `ừm`, `ờ`, `à`, `thì là`, `kiểu như`, `nói chung là`
- Xử lý tự sửa giữa câu: `à không`, `ý mình là`, `nhầm`
- Chat Slack/LINE dùng giọng anh/chị/em; email trang trọng dùng `Kính gửi` / `Trân trọng`
- Chuẩn hóa tiếng Trung phồn thể Đài Loan, kính ngữ tiếng Nhật, tiếng Anh công sở
- Dịch qua lại giữa cả 4 ngôn ngữ
- ASR mặc định: Qwen3-ASR-1.7B; chuyên gia tiếng Việt: Gipformer 65M và PhoWhisper-large
- LLM local: `qwen3:8b` cho laptop, `qwen4:35b-a3b` cho máy 24 GB+
- Ứng dụng desktop: phím tắt toàn cục, capsule nổi, dán lại vào ứng dụng đang dùng

## Tự host

```bash
docker compose up
helm upgrade --install stypeless ./helm/stypeless
```

Giấy phép MIT. Xem [LICENSE](LICENSE).
