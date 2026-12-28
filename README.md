# Bộ công cụ soạn Toán

Dùng thử: https://trandoandangkhoa.github.io/matheditor/

Soạn câu hỏi Toán ngay trong trình duyệt: công thức (nút bấm hoặc LaTeX), hình phẳng, đồ thị, hình không gian, bảng biến thiên. Nhập đề Word `.docx` có công thức Word và MathType, xuất ra Word với công thức sửa được, hoặc in ra PDF. Không cần máy chủ: dữ liệu nằm trong trình duyệt của người dùng.

## Chạy

Cần Node.js 24 trở lên.

    npm install
    npm run dev

Mở http://localhost:3100. Các lệnh khác: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` (kết quả ở `demo/out`; nếu trang nằm dưới một thư mục thì đặt trước biến `DEMO_BASE`, ví dụ `/matheditor`).

## Mã nằm ở đâu

| Phần | Tệp |
|---|---|
| Trang của bản này | `demo/app`, `demo/frame.tsx`, `demo/home.tsx` |
| Thay cho máy chủ: giữ dữ liệu bằng IndexedDB | `demo/backend.ts` |
| Trình soạn câu hỏi, trang nhập Word, bản in | `app/teacher` |
| Bảng công thức, hộp vẽ hình | `components` |
| Đọc Word | `lib/docx-read.ts`, `lib/mtef.ts` (MathType), `lib/office-math.ts`, `lib/question-split.ts` |
| Ghi Word | `lib/docx.ts`, `lib/omml.ts` |
| Tệp Word mẫu và phép thử | `lib/word-samples.ts`, `lib/*.test.ts` |

## Chưa làm được

Tệp `.doc` đời cũ, hình WMF/EMF, hình vẽ bằng công cụ của Word, trường EQ, chữ phông .Vn/VNI (chỉ cảnh báo). Hãy so lại câu hỏi với đề gốc sau khi nhập.
