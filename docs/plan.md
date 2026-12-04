# Plan: Holyfake bản đầu (devnet) cho hackathon Long Tail

4 thg 12, 2026. Hạn nộp: 15 thg 12, 23:59 UTC (còn 11 ngày). Chưa có dòng code nào: repo `hoangducbach/holyfake` đang rỗng.

**Mục tiêu:** Trader memecoin cược được, hoặc mua bảo hiểm được, cho câu hỏi "cú pump này giữ được hay fake" trên token Solana đang trending, và tự kiểm tra lại được kết quả từ dữ liệu CoinGecko.

**Trong phạm vi:** đúng phần "Trong phạm vi" của PRD, cộng: chạy toàn bộ bằng Docker, giao diện HeroUI v3 theo theme đã cho, ưu tiên dark mode.

**Ngoài phạm vi:** như PRD (mainnet, token giao thức, market tự tạo, app native). Thêm: luồng khiếu nại cho người dùng (bản đầu chỉ có admin sửa kết quả), đa ngôn ngữ, sổ lệnh.

## 1. Những gì đã đọc và kết quả

| Nguồn                   | Kết quả                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repo GitHub             | Clone được, rỗng (chưa có commit nào).                                                                                                                                                                                                                                                                                       |
| PRD + tài liệu kỹ thuật | Đọc hết. Có 6 chỗ lệch nhau, liệt kê ở mục 6.                                                                                                                                                                                                                                                                                |
| Session chia sẻ         | Đọc được qua trình duyệt. Đó là phiên tìm ý tưởng, dừng ở RIP.fun, chưa có Holyfake. Thông tin dùng được: cần repo public, video demo tối đa 3 phút, giải thích vai trò CoinGecko và Solana, tên X của team. Track Consumer ít bài nhất (~17 repo), Trading ~26. Hackathon prediction market của Solana Foundation hạn 8/12. |
| Builder Kit             | Luật: không commit khóa API, có `env.example`, hiện "Data by CoinGecko API". Bài chỉ đổi giao diện của recipe mẫu không được xét giải.                                                                                                                                                                                       |
| Máy này                 | Có Docker 29.9.3. Không thấy Node, pnpm, Rust, Solana CLI, Anchor trong shell. Vì vậy toolchain chạy trong Docker ngay từ đầu.                                                                                                                                                                                               |

## 2. Stack đề xuất (phiên bản đo ngày 4/12/2026)

| Phần                  | Chọn                                                     | Lý do                                                                                                                                                                                                              |
| --------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Quản lý package       | pnpm workspace, Node 22 LTS                              | Bạn yêu cầu pnpm. HeroUI MCP cần Node 22 trở lên.                                                                                                                                                                  |
| Frontend              | Next.js 16.5 (App Router), React 19                      | Bản mới nhất trên npm.                                                                                                                                                                                             |
| UI                    | `@heroui/react` + `@heroui/styles` 3.2.8, Tailwind CSS 4 | v3 không cần Provider. Theme của bạn dán vào `globals.css` sau hai dòng import.                                                                                                                                    |
| Dark mode             | `next-themes`, mặc định dark, `class` + `data-theme`     | Đúng cơ chế HeroUI v3 mô tả.                                                                                                                                                                                       |
| Font                  | Fredoka qua `next/font`, gán `--font-fredoka`            | Theme đã trỏ `--font-sans` vào biến này.                                                                                                                                                                           |
| Dữ liệu phía client   | TanStack Query + axios                                   | Không tự viết fetch, cache, retry.                                                                                                                                                                                 |
| Form                  | react-hook-form + zod                                    | Ô nhập số tiền, trượt giá.                                                                                                                                                                                         |
| Motion                | `motion`                                                 | Chỉ dùng ở phase 6.                                                                                                                                                                                                |
| Biểu đồ nến           | `lightweight-charts`                                     | HeroUI không có biểu đồ. Màu đọc từ biến theme. Đây là ngoại lệ 1.                                                                                                                                                 |
| Ảnh thẻ chia sẻ       | `next/og`                                                | Ảnh render phía server, không dùng được component HeroUI. Màu lấy từ cùng biến theme. Đây là ngoại lệ 2.                                                                                                           |
| Ví                    | `@solana/kit` 8.6 + `@solana/react` + plugin wallet      | Theo tài liệu kỹ thuật.                                                                                                                                                                                            |
| Backend               | **Hono 4.13 trên Node 22**                               | Nhanh nhất trong nhóm phổ biến, viết bằng TypeScript nên dùng chung thuật toán settle và schema zod với frontend. Phương án thay: Fastify 5 (phổ biến hơn, chậm hơn một chút). Không chọn Elysia vì buộc dùng Bun. |
| CoinGecko             | `@coingecko/coingecko-typescript` 9.1                    | SDK chính thức, đã có retry.                                                                                                                                                                                       |
| Số thập phân          | `decimal.js`                                             | Settle so sánh bằng số chính xác, giữ nguyên chuỗi API trả về.                                                                                                                                                     |
| Lịch chạy             | `croner` trong tiến trình resolver                       | Mọi job đọc trạng thái từ DB nên chạy lại không sinh trùng.                                                                                                                                                        |
| Lưu trữ               | Postgres 17 + Drizzle                                    | Market, nến đã lưu, file bằng chứng, giá hiển thị.                                                                                                                                                                 |
| Live tới trình duyệt  | SSE từ backend                                           | Một kết nối CoinGecko, phát lại cho mọi người xem.                                                                                                                                                                 |
| Chương trình          | Anchor, client sinh bằng Codama                          | Tài liệu ghi "Anchor 1.2.x". npm `@coral-xyz/anchor` mới nhất là 0.32.1. Phải xác minh phiên bản ở phase 0.                                                                                                        |
| Kiểm thử chương trình | LiteSVM (đơn vị), Surfpool (tích hợp, tua thời gian)     | Theo tài liệu kỹ thuật.                                                                                                                                                                                            |

### Cấu trúc repo

```
holyfake/
  apps/web/            Next.js: màn hình, Action URL (Blinks), ảnh thẻ chia sẻ
  apps/api/            Hono: REST + SSE cho web
  apps/resolver/       Tiến trình nền: mở market, theo dõi "chạm", settle, ghi chain
  packages/core/       Hàm thuần: settle từ nến, VWAP, LMSR, schema zod
  packages/client/     Client của chương trình, sinh bằng Codama
  packages/config/     holyfake.config.ts: mọi tham số không bí mật, kiểm bằng zod
  programs/holyfake/   Chương trình Anchor
  docker/              Dockerfile cho web, api, resolver, toolchain Solana
  compose.yaml         web, api, resolver, postgres, validator (dev)
  .env.example         Khóa CoinGecko, khóa resolver, RPC (không có giá trị thật)
```

**File config riêng.** `packages/config/holyfake.config.ts` giữ: mức K, kỳ hạn, ngưỡng thanh khoản và volume, phí, tham số b, thời gian khiếu nại, giới hạn mỗi lệnh, số market mở tối đa. Bí mật chỉ nằm trong `.env`. Cả hai được kiểm bằng zod lúc khởi động, sai thì dừng và nêu tên biến sai.

### Công cụ cho agent (cài ở phase 0, phạm vi project)

- HeroUI MCP: thêm `heroui-react` vào `.mcp.json` của repo.
- HeroUI skill: cài với `HEROUI_SKILL_SCOPE=project`.
- CoinGecko: skill `coingecko/skills`, MCP `coingecko` và `coingecko-docs`.
- Solana: `solana-dev` skill.
- UI UX Pro Max: cài bằng hai lệnh `/plugin`. Lệnh này bạn phải tự gõ, tôi không chạy được lệnh `/plugin` thay bạn.
- HeroUI Pro (Design Taste) cần license. Tôi không cấu hình nếu bạn chưa nói có.

## 3. Luật giao diện

1. Chỉ dùng component HeroUI v3 và compound component của nó. Không viết component riêng khi HeroUI đã có. Hai ngoại lệ đã nêu: biểu đồ nến và ảnh thẻ chia sẻ.
2. Chỉ dùng biến theme (`--accent`, `--surface`, `--danger`, …) qua class Tailwind ngữ nghĩa. Không có mã màu, bán kính hay font viết tay trong component.
3. Mọi chữ trên màn hình lấy từ `apps/web/src/data/labels.ts`: Market, Không tới, Pump thật, Pump giả, Có pump, Đã chạm, Đang xem xét, Nhận. Màn hình không tự đặt từ mới.
4. Bảy quy tắc viết chữ của bạn áp dụng nguyên, đổi người đọc thành trader:
   - Không hiện tên nội bộ (MISS, HOLD, FAKE, LMSR, vault, resolver, PDA) ngoài tooltip và phần "Bằng chứng" đang gập.
   - Mỗi màn hình có tiêu đề và tối đa một dòng bên dưới.
   - Thông báo nói chuyện gì đã xảy ra, rồi nói làm gì tiếp. Không có mã lỗi, địa chỉ, hash.
   - Địa chỉ và hash nằm trong tooltip hoặc phần "Bằng chứng".
   - Thứ cần để hành động không nằm trong tooltip: chi phí tối đa, số nhận nếu thắng, thời điểm được nhận, lỗi.
   - Tên nút nói việc nó làm: "Mua Pump giả", "Ký bằng ví", "Nhận", "Chia sẻ". Không có "Gửi", "Xử lý".
   - Câu nào bỏ đi mà người dùng vẫn làm được việc thì bỏ.

## 4. Tiêu chí nghiệm thu

AC1–AC13 giữ nguyên như PRD, kèm dòng "Kiểm tra" của PRD. Tôi không viết lại. Bảy tiêu chí dưới đây là phần thêm cho yêu cầu của lần build này.

```
AC14  Một lệnh khởi động toàn bộ hệ thống, và trang chủ mở được trên máy chỉ có Docker.
      Kiểm tra: máy sạch, sao chép .env.example thành .env, điền khóa, chạy docker compose up, mở localhost.
AC15  Lần đầu mở, giao diện ở dark mode; người dùng đổi sang light và lựa chọn được giữ sau khi tải lại.
      Kiểm tra: mở cửa sổ ẩn danh, xem nền; bấm đổi, tải lại trang.
AC16  Ở chiều rộng 375 px, người dùng mua được "Pump giả" mà không phải cuộn ngang.
      Kiểm tra: đặt viewport 375x812, đi từ trang chủ tới lúc ký.
AC17  Mọi nơi hiện giá hoặc nến có dòng "Data by CoinGecko API" kèm link.
      Kiểm tra: xem danh sách, trang market, trang kết quả, file bằng chứng, thẻ chia sẻ.
AC18  Nếu chưa nối ví, nút mua đổi thành "Nối ví" và không mở cửa sổ ký.
      Kiểm tra: ngắt ví, mở một market, bấm nút.
AC19  Nếu giá đổi làm chi phí vượt mức đã hiện trước khi ký, giao dịch không được thực hiện và màn hình hiện chi phí mới.
      Kiểm tra: mở hai ví, ví A mua lớn giữa lúc ví B đang chờ ký, ví B ký.
AC20  Nếu không lấy được giá mới quá 2 phút, danh sách vẫn hiện giá cũ kèm "Cập nhật lúc hh:mm".
      Kiểm tra: tắt tiến trình resolver, chờ 3 phút, xem danh sách.
```

20 tiêu chí là quá nhiều cho một issue. Xem câu hỏi Q1.

## 5. Các phase

Thứ tự theo yêu cầu của bạn: design trước, motion sau cùng. Phase 2 và 3 chạy song song với phase 1 vì không đụng chung file.

| #   | Phase (thứ được giao)                                                                                                                                                                                                                            | Tiêu chí                        | Phụ thuộc              | Ngày     | Rủi ro                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- | ---------------------- | -------- | ---------------------------------------------------------------- |
| 0   | **Khung và đo thử.** Monorepo pnpm, Docker Compose, file config, công cụ agent. Sáu phép đo "cần kiểm chứng sớm" của tài liệu kỹ thuật, trước hết là độ dày nến 1 phút trên 20 pool và số compute unit của LMSR.                                 | AC14                            | —                      | 4–5/12   | Cao: nến thưa hoặc LMSR quá nặng làm đổi thiết kế. Làm đầu tiên. |
| 1   | **Design.** Dùng UI UX Pro Max ra hệ thiết kế, đối chiếu vào theme và component HeroUI. Dựng 6 màn hình bằng dữ liệu mẫu: danh sách, market, hộp mua, kết quả + bằng chứng, vị thế của tôi, thẻ chia sẻ. `labels.ts` hoàn chỉnh. Chưa có motion. | AC15, AC16                      | 0                      | 5–6/12   | Thấp                                                             |
| 2   | **Chương trình Solana.** 12 lệnh, LMSR số cố định, kiểm tra bất biến vault cuối mỗi lệnh. Điều kiện xong: 6 bộ kiểm thử bắt buộc của tài liệu kỹ thuật đều qua.                                                                                  | (nền cho AC3, AC5, AC9, AC10)   | 0                      | 5–8/12   | Cao: tiền nằm ở đây.                                             |
| 3   | **Dữ liệu và danh sách market.** Resolver lọc token, mở market trên chain, lưu giá. Trang chủ đọc dữ liệu thật.                                                                                                                                  | AC1, AC12, AC17, AC20           | 0, 2 (lệnh tạo market) | 6–9/12   | Trung bình: hạn mức credit.                                      |
| 4   | **Mua, bán, đúc, gộp.** Ví, tính trước chi phí, mô phỏng, ký một giao dịch.                                                                                                                                                                      | AC2, AC3, AC4, AC5, AC18, AC19  | 1, 2, 3                | 9–10/12  | Trung bình: ví và giao dịch phiên bản 1.                         |
| 5   | **Chạm, settle, bằng chứng.** Nhãn "Đã chạm", thuật toán settle trên nến đã lưu, file bằng chứng công khai, "Đang xem xét".                                                                                                                      | AC6, AC7, AC8, AC11             | 3                      | 10–11/12 | Cao: kết quả phải tái lập được.                                  |
| 6   | **Nhận thưởng.** Chốt market, nút "Nhận", khóa trước hạn.                                                                                                                                                                                        | AC9, AC10                       | 2, 5                   | 11/12    | Thấp                                                             |
| 7   | **Thẻ chia sẻ và Blinks.** Ảnh thẻ, bài nháp trên X, Action URL cho từng market.                                                                                                                                                                 | AC13                            | 6                      | 12/12    | Thấp. Blinks cắt được.                                           |
| 8   | **Motion.** Chuyển cảnh, số đếm giá, nhãn "Đã chạm" bật, trạng thái tải, tôn trọng "giảm chuyển động" của hệ điều hành. Không thêm tính năng.                                                                                                    | (cải thiện UX, không có AC mới) | 4–7                    | 13/12    | Thấp                                                             |
| 9   | **Đóng gói và nộp.** Image production, chạy lại 20 tiêu chí bằng tay trên devnet, README, video 3 phút.                                                                                                                                          | chạy lại AC1–AC20               | tất cả                 | 14–15/12 | Trung bình: hết giờ.                                             |

**Thứ tự cắt nếu trễ:** Blinks → WebSocket live (giữ REST 60 giây) → mức +25% và +100% (giữ +50%) → kỳ hạn 1 giờ (giữ 4 giờ) → bán giữa kỳ. Không cắt: settle có bằng chứng, nhận thưởng, bất biến vault.

## 6. Chỗ hai tài liệu lệch nhau, và giả định của tôi

| #   | Chỗ lệch                                                                                                                                          | Tôi theo                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1   | Market huỷ: PRD hoàn theo giá lúc mở, tài liệu kỹ thuật hoàn theo giá lúc đóng.                                                                   | Giá lúc đóng. Chỉ cách này được chứng minh là vault đủ tiền.                                               |
| 2   | AC5 ghi "nhận 5 USDC trừ phí", lệnh đúc và gộp trong tài liệu kỹ thuật không thu phí.                                                             | Không thu phí đúc và gộp. Sửa câu chữ AC5.                                                                 |
| 3   | PRD: mua bằng cách đúc bộ rồi bán hai phần còn lại. Tài liệu kỹ thuật: mua thẳng từ LMSR.                                                         | Mua thẳng từ LMSR. Người dùng thấy cùng một kết quả.                                                       |
| 4   | "Có pump" (TOUCH) không phải một mint riêng.                                                                                                      | Mua "Có pump" là mua Pump thật và Pump giả cùng số lượng trong một giao dịch.                              |
| 5   | AC6 và AC7 cần nến đóng, nhưng bảng ngân sách cho nhãn "Đã chạm" dựa trên giá tức thời của lệnh gộp. Giá tức thời sẽ bật nhãn sai khi có râu nến. | Dùng giá gộp làm bộ lọc rẻ. Chỉ khi giá ≥ 97% K mới gọi nến 1 phút của pool đó, và nhãn bật theo nến đóng. |
| 6   | 20 token × 3 mức K × 2 kỳ hạn là 120 market cùng lúc, tài liệu ngân sách giả định 20.                                                             | Giới hạn số market mở cùng lúc trong config, mặc định 20.                                                  |

Giả định khác:

- Một người build cùng agent. Lịch ở mục 5 không có ngày dự phòng.
- USDC là mint thử do team tạo trên devnet. Có nút "Nhận USDC thử" trong app để giám khảo chơi được.
- Không có đăng nhập. Ví là danh tính duy nhất, backend không lưu dữ liệu cá nhân.
- Khóa resolver và admin là hai khóa devnet khác nhau, nằm trong `.env`.

## 7. Câu hỏi

| #   | Câu hỏi                                                                                             | Đề xuất                                                                    | Ai trả lời | Chặn       |
| --- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------- | ---------- |
| Q1  | 20 tiêu chí là quá nhiều cho một issue. Tách thành 10 issue theo 10 phase, mỗi issue một PR?        | Có                                                                         | Bạn        | Phase 0    |
| Q2  | Chữ trên giao diện bằng tiếng Việt hay tiếng Anh? Giám khảo đọc tiếng Anh, PRD đặt nhãn tiếng Việt. | Tiếng Anh, vì mọi chữ đã nằm trong `labels.ts` nên đổi sau rẻ              | Bạn        | Phase 1    |
| Q3  | Hono hay Fastify?                                                                                   | Hono                                                                       | Bạn        | Phase 0    |
| Q4  | Bạn đã có khóa CoinGecko gói Analyst chưa?                                                          | Cần trước phép đo nến ở phase 0                                            | Bạn        | Phase 0    |
| Q5  | Bạn tự cài Node 22 và pnpm lên máy, hay mọi thứ chạy trong container?                               | Trong container, máy chỉ cần Docker                                        | Bạn        | Phase 0    |
| Q6  | Nộp track nào, và có nộp thêm hackathon prediction market của Solana Foundation (hạn 8/12) không?   | Một track ở Long Tail. Bỏ hạn 8/12: 4 ngày không đủ cho một bản chạy được. | Bạn        | Không chặn |
| Q7  | Có license HeroUI Pro không?                                                                        | Không dùng nếu chưa có                                                     | Bạn        | Không chặn |

## 8. Rủi ro và kiểm tra thêm

- **Cần threat model: có.** Chương trình giữ tiền (dù là tiền thử), kết quả phụ thuộc một khóa resolver, và có khóa API. Viết ngắn theo STRIDE trong phase 2, trước khi viết lệnh chuyển tiền.
- **Cần ADR: hai cái.** Cách tạo giá (LMSR ba kết quả) và khung backend. Mỗi cái một trang.
- **Security review** (`wyner:sec-appsec-review`) cho phase 2, 4 và 6: phân quyền lệnh, kiểm tra tài khoản, làm tròn có lợi cho vault.
- **Khóa bí mật.** `.env` nằm trong `.gitignore` từ commit đầu. Repo là public theo luật hackathon.
- **Dữ liệu cá nhân:** không có. Không cần xem xét quyền riêng tư.
- **Credit CoinGecko:** 500.000 lượt tới 31/12. Phase 0 ghi lại số lượt dùng mỗi ngày để phát hiện sớm.

## 9. Sẵn sàng chưa

Mục tiêu, phạm vi, tiêu chí và thứ tự phase đã có. Q1–Q5 chặn phase 0. Sau khi bạn trả lời, bước tiếp theo là `wyner:wf-implement-feature` cho phase 0.
