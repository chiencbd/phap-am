# Pháp Âm: ứng dụng nghe kinh

Ứng dụng web tĩnh (HTML, CSS, JavaScript thuần), phát trực tiếp từ `https://ph.tinhtong.vn/Home/MP3`.

| Tệp | Việc |
|---|---|
| `crawler.js` | Quét đệ quy, lọc, kiểm tra link, xuất `catalog.json` |
| `index.html`, `styles.css`, `app.js` | Giao diện và trình phát |
| `sw.js`, `manifest.json`, `img/` | Cài ra màn hình chính, nghe khi mất mạng |
| `.github/workflows/deploy.yml` | Tự quét mỗi tuần và đưa lên GitHub Pages |

`catalog.json` là danh mục đang dùng, GitHub tự quét lại mỗi Chủ nhật; thống kê lần quét gần nhất nằm trong `crawl-summary.txt`. Muốn quét ngay: vào Actions, chọn *Quét kinh và đưa lên mạng*, bấm *Run workflow*, hoặc thêm `[quet]` vào lời nhắn commit.

## Quét dữ liệu

Cần Node.js 18 trở lên, không cần cài thư viện.

```bash
node crawler.js                  # quét và kiểm tra mọi link
node crawler.js --verify=sample  # nhanh: chỉ kiểm tra tập đầu mỗi bộ
node crawler.js --all-bitrates   # giữ cả bản 32, 64 và 128kbps
```

Mặc định, một bộ có nhiều mức bitrate chỉ giữ một bản, ưu tiên 64kbps. Quét được dưới 20 bộ thì crawler giữ nguyên `catalog.json` cũ. Quy tắc lọc nằm ở đầu tệp: `MASTERS`, `SUTRA_ROOTS`, `SKIP_ROOTS`.

## Sửa và xoá kinh trong ứng dụng

Mở một bộ kinh, chạm hình cây bút, nhập mật mã. Sửa được tiêu đề, người dịch, người đọc, tên từng tập, hoặc xoá khỏi thư viện (khôi phục được trong Tủ kinh, Cài đặt, Quản lý thư viện).

- Thay đổi lưu trên máy đang dùng. Muốn mọi người cùng thấy: *Quản lý thư viện, Đưa thay đổi lên trang*, rồi dán vào `overrides.json` trên GitHub. Lần quét hằng tuần không ghi đè tệp này.
- Mã nguồn chỉ chứa dấu băm PBKDF2-SHA256 (600.000 vòng, có muối), không chứa mật mã. Sai 5 lần thì khoá 60 giây.
- Đây là trang tĩnh nên mật mã chỉ chặn việc sửa trong ứng dụng. Thứ bảo vệ nội dung chung là tài khoản GitHub của bạn.

## Chạy và triển khai

- **Máy của bạn:** `npx serve .` rồi mở địa chỉ hiện ra.
- **GitHub Pages:** đẩy lên nhánh `main`, vào Settings, Pages, chọn Source là *GitHub Actions*.
- **Netlify, Vercel, Cloudflare Pages:** kéo thả cả thư mục, không cần lệnh build.

Cần HTTPS để cài ra màn hình chính và nghe khi mất mạng.

## Thêm vào màn hình chính iPhone

1. Mở link bằng **Safari**.
2. Chạm nút **Chia sẻ**, chọn **Thêm vào MH chính**.
3. Mở Pháp Âm từ biểu tượng hoa sen.

Nên dùng bản cài này: Safari có thể xoá lịch sử nghe của trang web sau 7 ngày không mở, bản cài thì không bị.

## Giới hạn của iPhone

- **Nhỏ dần âm lượng:** iOS không cho trang web chỉnh âm lượng, nên hẹn giờ trên iPhone dừng ngay khi hết giờ. Máy tính và Android có nhỏ dần 10 giây.
- **AudioContext:** không dùng, vì iOS treo nó khi khoá máy và làm câm tiếng từ máy chủ không có CORS. Ứng dụng dùng một thẻ `<audio>` duy nhất, đổi `src` ngay trong sự kiện `ended`.
- **Màn hình khoá:** chỉ có chỗ cho một cặp nút cạnh nút phát. Chọn chuyển tập hay tua 15 giây trong Tủ kinh, Cài đặt.
- **Nghe khi mất mạng:** ph.tinhtong.vn không bật CORS (kiểm tra ngày 25/12/2026) nên ứng dụng không lưu thẳng mp3 được, chỉ đưa link file gốc để lưu vào Tệp. Nếu sau này máy chủ bật CORS, lần quét kế tiếp sẽ tự mở lại nút tải.
