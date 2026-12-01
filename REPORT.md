# Báo cáo Lab Day 17 — Agent Knowledge Base

**Họ tên:** Dong Huu Nguyen Khoa · **MSSV:** 2A202604000 · **Provider / model:** `LLM_PROVIDER=openai`, `MODEL_STRONG=gpt-4o`, `MODEL_FAST=gpt-4o-mini` (giá: strong 2.5 / 10, fast 0.15 / 0.60 USD mỗi 1M token vào / ra, là giá niêm yết OpenAI, không phải placeholder)

## 0. Đọc repo

1. Mọi hệ thống gọi cùng `llm.chat()` và cùng `flat_rag.generate()` + `ANSWER_SYSTEM`, chỉ context khác nhau, nên chênh lệch đến từ cách tìm tri thức. Token của các thread song song được cộng vào bộ đếm của thread cha qua `llm.imap` (`_merge`); mỗi câu hỏi chạy trong một thread với bộ đếm riêng nên chi phí không lẫn giữa các câu.
2. Mỗi trang có `slug, title, section, links, symbols, next, markdown`. `next`/`links` dùng ở `follow_links` (Part 3) và cạnh `NEXT`/`LINKS_TO` (Part 5); `symbols` thành node `Symbol` và cạnh `MENTIONS`/`MEMBER_OF`; `section` thành `IN_SECTION`.
3. Loại câu: single_hop 13, multi_hop 4, cross_component 3, aggregation 2, unanswerable 2, conflict 1. Dự đoán trước: flat thua ở conflict (q11) và aggregation. Đối chiếu ở mục 7.

## 1. Khám phá corpus

110 trang, 11 section: timeline-js 24, timeline-react 21, examples 13, features 12, installing 10, basics 8, best-practices 7, integrations 6, about 5, graph-nexus 3, site 1.

Dài nhất: `graph-nexus-timeline-js-api` (41 246 ký tự); ngắn nhất: `examples-teammessages` (105). **16 cặp gần trùng** (Jaccard shingle 5 từ ≥ 0,5, khác section; chủ yếu `timeline-react-*` ↔ `timeline-js-*`). Top symbol: `Chart.load` (12 trang), `Chart.layout` (10), `Chart.foreground` (8), `Chart.setProperties` / `Graph.neighbours` / `Chart.options` / `Chart.expand` / `Chart.merge` (6).

Nhận xét: 16 trang trùng làm top-k chunk bị lặp một nội dung; thông tin của một câu trả lời thường rải nhiều trang (PDF: 4 trang, q11; combos + map mode + layout, q04/q09). Trang API rất dài (41k ký tự) nên chunk cố định cắt giữa bảng tham số.

## 2. Chunking, BM25, flat RAG

Corpus: 499 chunk `fixed` (median 1200 ký tự) vs 808 chunk `heading` (median 386). Recall gold page ở top-6 trên 23 câu có gold: `fixed` **0,920**, `heading` **0,935**.

| Câu hỏi | Gold page | `fixed` top-6 có gold? | `heading` top-6 có gold? |
|---|---|---|---|
| q11 (PDF) | 3 trang | 2/3 | 3/3 |
| q09 (combo + map) | 2 trang | 1/2 | 1/2 |
| q10 (3D + map) | 2 trang | 1/2 | 1/2 |
| q18 (deprecation) | 2 trang | 1/2 | 1/2 |
| q01–q08, q12–q17, q19–q23 | | đủ | đủ |

Chỉ q11 khác nhau (fixed 0,67 vs heading 1,0); 22/23 câu còn lại bằng nhau. Heading chunk nhỏ hơn nên cùng ngân sách top-6 chứa nhiều trang khác nhau hơn. Breadcrumb ("PDF Export > Dependencies") đưa tên trang và mục vào văn bản chunk nên chunk nhỏ vẫn khớp từ khoá của câu hỏi. Tokenizer tách `GraphNexus.webGLSupport()` thành `graphnexus`, `webgl`, `support`... nên câu hỏi tự nhiên "WebGL support" khớp symbol viết camelCase.

## 3. Agentic loop

Judge dùng `gpt-4o-mini`, parse bằng `llm.parse_json`; JSON rác, `action` lạ, `arg` rỗng hoặc `sufficient=true` đều chuẩn hoá về `answer`. Vòng lặp dừng khi (1) judge nói đủ, (2) action không thêm gì mới, (3) hết `max_steps`.

| Câu | Số bước | Chuỗi hành động | Dừng vì |
|---|---|---|---|
| q09 | 1 | `answer` | judge: đủ ngay từ search đầu |
| q06 (multi-hop) | 2 | `search("PageRank degree score self links impact")` → `answer` | đủ sau 1 search bổ sung |
| q24 (unanswerable) | 3 | `search("Nexus license cost")` → `search("…commercial license cost per developer…")` → search lặp lại | kẹt: search cuối không thêm chunk mới; `sufficient=False`, generator từ chối đúng |

Trong 25 câu: 19 câu dừng ở bước 1, 4 câu 2 bước, 2 câu 3 bước. **Không câu nào dùng `follow_links`/`open_page`** (judge luôn chọn `search`), nên không có trace `follow_links` để trình bày. Chi phí so với flat: 2,3 vs 1,0 lời gọi LLM, 1991 vs 1000 token vào, latency 2,85 s vs 1,30 s; nhưng cost/câu thấp hơn (0,00268 vs 0,00311 USD) vì judge dùng model fast còn generator nhận ít chunk hơn (k=4 mỗi search).

## 4. Compiled wiki

- Dòng `CONFLICT` nguyên văn (`data/wiki/_lint.md`, mục `export`): *"CONFLICT: PDF export is described as needing no dependencies [graph-nexus] vs requiring PDFKit and optionally SVG-to-PDFKit [graph-nexus-about-security]."* Kiểm tra trên trang gốc: `graph-nexus-features-pdf-export.md` mục "Dependencies" ghi PDF writer built in, không cần cài gì; `graph-nexus-about-security.md` dòng 27: *"Using PDF chart export requires importing PDFKit and optionally SVG-to-PDFKit"*; `graph-nexus-integrations-third-party-libraries.md` dòng 25: *"PDF export uses PDFKit and can also use SVG-to-PDFKit"*. Mâu thuẫn là thật. Slug trích dẫn trong dòng lint không chính xác (`graph-nexus` thay vì `graph-nexus-features-pdf-export`), nên phải đối chiếu tay.
- Lint có 18 dòng CONFLICT; ngoài các dòng về PDF/dependency (đã kiểm tra ở trên), nhiều dòng là **báo động giả** (ví dụ "Font icons vs SVG", "events-interaction": hai cách xử lý sự kiện) vì model gọi mọi khác biệt là mâu thuẫn. Các dòng về keyboard navigation của Timeline và combo trong map mode tôi chưa đối chiếu với trang gốc nên không khẳng định.
- Chi phí index wiki: 132 lời gọi, 203 429 token vào / 33 252 ra, 0,334 USD, ~472 s. 16 trang trùng bị loại khỏi facts.

## 5. Knowledge graph

1211 node, 4447 cạnh (không có `SIMILAR_TO`).

| Loại cạnh | Số lượng | Lớp |
|---|---|---|
| MENTIONS 434, LINKS_TO 347, MEMBER_OF 256, IN_SECTION 110, NEXT 95 | 1242 | deterministic |
| CONFIGURED_BY 358, PART_OF 302, REQUIRES 157, DEFAULT_IS 90, INCOMPATIBLE_WITH 56, ALTERNATIVE_TO 36, REPLACED_BY 19, IGNORES 12 | 1030 | llm |
| MENTIONED_IN 1341, RELATED 834 | 2175 | derived |

Loại node: Symbol 266, Option 204, Feature 200, Page 110, Method 109, Value 107, Component 81, Library 59, Event 34, Mode 19, Section 11, Object 11.

- Triple: 1086 do model đề xuất; loại vì sai ontology 53 (4,9 %), vì evidence không có trên trang 3 (0,3 %), giữ 1030. Bộ lọc evidence chỉ bắt được 3 trường hợp vì `evidence_ok` chấp nhận ≥ 70 % từ trùng, khá dễ tính.
- Triple hữu ích: `PDF export -[REQUIRES]-> PDFKit` [graph-nexus-about-security]; `PDF export -[REQUIRES]-> pdfkit.standalone.cjs` [graph-nexus-installing-upgrading] (hai nguồn khác trang cho thấy mâu thuẫn q11 ngay trên đồ thị).
- Triple sai lọt lưới: `Chart.export -[PART_OF]-> PDF export` (3 trang). Hướng ngược: PDF export là một chế độ của `chart.export`. Lọt vì quote lấy đúng từ trang và quan hệ thuộc ontology; bộ lọc không kiểm hướng quan hệ.
- `SIMILAR_TO` (stretch) cho 316 cạnh khi bật `--similar`; tôi chưa đo precision nên không dùng trong benchmark.

## 6. GraphRAG

- q11: bản đầu seed có cả `ent:require`, `ent:export`, `ent:nexus` (từ chung khớp mọi câu hỏi), subgraph 294 node / 678 cạnh kéo vào trang không liên quan (`loading-data`, `accessibility`). Sau khi sửa seed (bên dưới), `nexus` biến mất nhưng `require`, `export` vẫn là seed; subgraph còn 211 node; trang đưa vào context: `pdf-export`, `timeline-js-export`, `graph-nexus`, `about-security`, `graph-nexus-api`, `site`. **Thiếu `third-party-libraries`** (recall 0,67), trong khi flat top-6 có đủ 3 gold. Cả hai đều chọn một phía (PDFKit), không nêu mâu thuẫn (0,5).
- Sửa: bỏ seed theo nhãn nếu node có degree > `HUB_DEGREE` (40). Recall gold của graph trên 23 câu tăng từ 0,73 lên 0,91 (đo offline), accuracy benchmark từ 84 % lên 90 % (bảng cũ: `out/benchmark_v1_before_seed_filter.md`).
- Bỏ hub cut-off khi expand (đo trên graph đã sửa): q11 211 → 481 node; q18 126 → 464; q01 75 → 357. Số node tăng 2–6 lần, nên cut-off giữ context nhỏ; tôi chưa đo riêng ảnh hưởng của việc bỏ cut-off lên chất lượng câu trả lời, nên không khẳng định tác động lên accuracy.

## 7. Benchmark

| system | accuracy | gold-page recall | latency (s) | LLM calls | tokens in / out | cost / q (USD) | errors |
|---|---|---|---|---|---|---|---|
| closed_book | 22% | 0% | 1.62 | 1.0 | 52 / 77 | 0.0009 | 0 |
| flat | 90% | 93% | 1.30 | 1.0 | 1000 / 61 | 0.0031 | 0 |
| agentic | 94% | 92% | 2.85 | 2.3 | 1991 / 92 | 0.0027 | 0 |
| wiki | 68% | 95% | 1.00 | 1.0 | 986 / 29 | 0.0028 | 0 |
| graph | 90% | 93% | 1.36 | 1.0 | 2421 / 53 | 0.0066 | 0 |
| hybrid | 92% | 98% | 1.30 | 1.0 | 2543 / 60 | 0.0070 | 0 |

1. **Theo loại.** closed_book 22 % xác nhận SDK hư cấu cần retrieval. Single-hop (n=13): flat/agentic/graph 92 %, hybrid 96 %, wiki 65 %. Aggregation (n=2): agentic và graph 100 %, flat/hybrid 75 %, wiki 0 %; flat q07 bỏ sót `betweenness` trong câu hỏi về độ trung tâm có hướng. Wiki thua nặng vì tóm tắt đã làm rơi chi tiết: q01 và q21 wiki trả "The documentation does not cover this" dù recall = 1,0. Unanswerable (n=2): mọi hệ thống có retrieval đều từ chối đúng. Conflict (n=1, q11): cả 6 hệ thống đều 0,5, không hệ nào nêu mâu thuẫn dù wiki có dòng CONFLICT; một mẫu nên chỉ là giai thoại.
2. **Recall vs accuracy.** Recall không giải thích accuracy: wiki recall 95 % nhưng accuracy 68 % (q01, q21: trang đúng có trong context nhưng bị lược), flat q02 recall 1,0 mà 0,5. Ngược lại graph q18 recall 0 và 0 điểm. Nhóm multi_hop + cross_component + conflict (n=8): flat 88 %, hybrid 88 %, graph 81 %, agentic 94 %, **nên không đạt ngưỡng bonus "graph thắng flat ≥ 15 điểm"**.
3. **Hoà vốn.** Wiki rẻ hơn flat 0,00311 − 0,00275 = 0,00036 USD/câu, index 0,334 USD → hoà vốn sau ~930 câu hỏi, nhưng accuracy thấp hơn 22 điểm nên không đáng. Graph đắt hơn flat mỗi câu (0,00659 vs 0,00311, vì context 2,4k token) nên **không bao giờ hoà vốn** về tiền; index 0,961 USD chỉ có ý nghĩa nếu bù bằng chất lượng, mà số liệu này không cho thấy điều đó.
4. **Kiểm tra tay 5 câu** (đọc câu trả lời và đáp án mẫu): flat q11 0,5 (đồng ý: chọn một phía); wiki q01 0 (đồng ý: từ chối sai); graph q18 0 (đồng ý: thiếu "six months", trích sai trang); flat q02 0,5 (**không đồng ý**: nêu đúng `GraphNexus.mode("canvas")` và "before creating"; bị trừ vì thêm tình huống phụ, đáng ra 1); agentic q19 0,5 (**không đồng ý**: có nguyên nhân, wildcard import và `graph-nexus.d.ts` cũ, đáng ra 1). Đồng ý 3/5; judge có xu hướng nghiêm khắc với câu trả lời dài hơn đáp án mẫu, nên thiên về hệ thống trả lời ngắn (graph/wiki). Judge cùng model với generator (gpt-4o) có thể thiên vị văn phong của chính nó.

Giới hạn: 25 câu (loại conflict n=1, aggregation n=2), một lần chạy, không lặp để đo phương sai, judge cùng model, sửa seed của graph sau khi thấy kết quả q11 (nghĩa là graph được tinh chỉnh trên tập đánh giá), 2 trong 5 phần kiểm tra tay thấy judge quá khắt khe.

## 8. Khuyến nghị

> *"Với một bộ tài liệu SDK thật của công ty, tôi sẽ chọn flat RAG với heading chunks làm mặc định, và thêm agentic loop cho các câu nhiều vế."*

Flat đạt 90 % với ~0,003 USD/câu và không có chi phí index; agentic lên 94 % với 2,3× lời gọi, nên dùng khi chấp nhận thêm ~1,5 s. Wiki và graph tốn chi phí index (0,33 và 0,96 USD) mà không thắng trên 25 câu này; đồ thị đáng xây chỉ khi cần tìm mâu thuẫn hoặc quan hệ xuyên trang, còn phát hiện mâu thuẫn nên làm bằng bước lint riêng (như `_lint.md`) rồi người kiểm.
