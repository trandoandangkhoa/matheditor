# Soạn thảo Toán

Dùng thử: https://trandoandangkhoa.github.io/matheditor/

Trình soạn văn bản kiểu Word có sẵn công cụ toán: công thức (nút bấm kiểu MathType hoặc LaTeX), đồ thị, hình phẳng, hình không gian, bảng biến thiên. Mở tệp Word `.docx` có công thức Word và MathType, tải về Word với công thức sửa được, hoặc in ra PDF. Không cần máy chủ: tài liệu nằm trong trình duyệt của người dùng và được lưu tự động.

## Chạy

Cần Node.js 24 trở lên.

    npm install
    npm run dev

Mở http://localhost:3100. Các lệnh khác: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` (kết quả ở `demo/out`; nếu trang nằm dưới một thư mục thì đặt trước biến `DEMO_BASE`, ví dụ `/matheditor`).

## Mã nằm ở đâu

| Phần | Tệp |
|---|---|
| Trang duy nhất của bản này | `demo/app/page.tsx`, `demo/frame.tsx` |
| Thay cho máy chủ: giữ dữ liệu bằng IndexedDB | `demo/backend.ts` |
| Màn hình soạn thảo, thanh công cụ | `components/writer.tsx`, `components/ribbon.tsx` |
| Vùng gõ chữ, chia trang giấy | `components/rich-field.tsx`, `components/pages.ts` |
| Lưu tự động | `lib/use-saving.ts` |
| Tài liệu chứa được những gì | `lib/doc-schema.ts`, `lib/doc-nodes.ts` |
| Bảng công thức, hộp vẽ hình | `components` |
| Đọc Word | `lib/docx-read.ts`, `lib/mtef.ts` (MathType), `lib/office-math.ts` |
| Ghi Word | `lib/docx.ts`, `lib/omml.ts` |
| Tệp Word mẫu cho phép thử | `lib/word-samples.ts`, `lib/*.test.ts` |

## Chưa làm được

- Đọc Word: tệp `.doc` đời cũ, hình WMF/EMF, hình vẽ bằng công cụ của Word, trường EQ, đầu trang và chân trang, chữ phông .Vn/VNI (chỉ cảnh báo). Ô gộp thành các ô rời. Hãy so lại với tệp gốc sau khi mở.
- Trang giấy: một đoạn, bảng hay hình không bị cắt đôi mà chuyển cả sang trang sau, nên chỗ ngắt trang có thể khác Word.
