# 온기 ON:GI — 인수인계 문서

| 항목 | 내용 |
|---|---|
| 공개 URL | <https://ongifood.kr> |
| 호스팅 | Vercel — 계정 `sohee-9473`, 프로젝트 `ongifood` |
| 저장소 | <https://github.com/sohee-bot/ongifood> (`main` 푸시 시 자동 배포) |
| 소스 | `index.html` (단일 파일, 빌드 도구 없음) |
| 데이터 계층 | `demo-mock` — 브라우저 세션 한정. **단, 구글 시트로는 실제 전송됨 (§5 참고)** |
| 연동 대상 시트 | `1fqyAiyTqvXsU3_uvUgWXR2avEgsVOTjZ2LGwnaBaXKY` |

> **아티팩트 사본**
> `claude.ai/code/artifact/5ace3eeb-…` (비공개) 는 이 저장소 내용의 사본입니다.
> 정본은 저장소이며, `index.html` 을 고치면 **§6 의 절차로 아티팩트도 함께 갱신**합니다.

## 1. 거래 상태 알고리즘

거래 1건 = 상품 1건 = 구글 시트 1행. 상태는 **대기 / 예약 / 완료 / 취소** 네 가지뿐입니다.

```
등록 ─────────────► 대기
대기 ──(소비자 예약)──► 예약 ──(픽업번호 확인)──► 완료
예약 ──(취소, 지금 ≤ 픽업종료−30분)──► 대기      ← 다른 고객이 다시 예약 가능
예약 ──(취소, 지금 >  픽업종료−30분)──► 취소      ← 재판매 불가 → 폐기
예약 ──(픽업 종료 시각 경과, 미수령)──► 취소
대기 ──(픽업종료−30분 경과)─────────► 취소      ← 자동 폐기
```

- `RESERVE_CUTOFF_MIN = 30` 한 곳에서만 정의됩니다.
- 30분 규칙은 **상태 기계(`setDealStatus`) 안에서 강제**됩니다. 다른 경로로 호출해도 우회되지 않습니다.
- 시간 기반 전환은 `runAutoTransitions()` 가 담당하며, 시계가 움직일 때마다 실행됩니다.
- 모든 전이는 `deal_events` 테이블에 (거래ID, 이전상태, 다음상태, 주체, 시각, 사유) 로 append-only 기록됩니다.
- 관리자 → **거래 상태 자동 전환 엔진** 화면에서 시계를 옮겨 규칙을 직접 확인할 수 있습니다.

## 2. 픽업 시간

- 사장님은 **영업시간**과 **픽업 가능 시간**을 따로 설정합니다 (`stores.open_at/close_at`, `stores.pickup_start/pickup_end`).
- 상품 등록 시 매장 기본값이 채워지고, 상품별로 덮어쓸 수 있습니다 (`items.pickup_start/pickup_end`).
- 소비자는 그 구간 안에서만 **30분 단위**로 픽업 예정 시간을 고릅니다 (`slotsFor()`), 현재 시각 이전 슬롯은 표시되지 않습니다.
- 선택한 시간은 `items.reserved_slot` 에 저장되어 시트 11번째 열 "픽업 예약 시간" 이 됩니다.

### 매장을 새로 추가할 때

**화면에는 매장을 만드는 경로가 없습니다.** 관리자 → 매장 승인은 이미 데이터에 있는
매장의 `approved` 만 뒤집고, 사장님 화면의 등록은 매장이 아니라 상품을 올립니다.
입점 신청 폼도 없습니다. 그래서 매장 추가 = `index.html` 의 `FIXTURES.stores` 에
직접 넣고 푸시하는 것입니다.

걸리는 지점 세 가지:

1. **픽업 종료는 19:30 이후로.** 데모 시계가 19:00 에서 시작하고
   `runAutoTransitions()` 가 픽업 종료 30분 전을 지난 거래를 자동 폐기합니다.
   19:30 보다 이르게 잡으면 페이지를 여는 순간 '취소' 로 바뀌어 목록에서 사라집니다.
2. **매장만 넣으면 화면에 안 뜹니다.** 홈의 마감 쟁반 목록은 *상품* 기준이라
   (`paintLanding()` → `isReservable(i) && storeOf(i).approved`), 그 매장 소속
   `items` 를 최소 1건 같이 넣어야 보입니다. 상품이 없으면 관리자 매장 목록에만 존재합니다.
3. **카테고리는 `CATS` 안의 값이어야 합니다** — 베이커리 / 도시락·반찬 / 카페·음료 /
   신선식품 / 정육·수산 / 기타. 떡집은 `기타` + `icon:'i-rice'` 입니다.
   어기면 스키마 검증에서 격리되어 `verify:data` 1번 검사가 깨집니다.

넣은 뒤에는 관리자 → 데이터 정합성 검사가 **7/7 PASS, 격리 1행(itm_bad_001)** 인지
확인하세요. 격리가 2행이 되면 넣은 레코드가 스키마를 어긴 것입니다.

## 3. 사진 등록

- 사장님 → 상품 등록에서 파일 선택 또는 드래그 앤 드롭.
- `shrinkImage()` 가 canvas 로 **긴 변 900px, JPEG 품질 0.72** 로 재인코딩합니다.
  - 부수 효과로 업로드 파일의 원본 바이트가 그대로 남지 않아, SVG 스크립트 등 악성 페이로드가 통과하지 못합니다.
- 결과는 data URI 로 `items.photo` 에 저장되고 카드·상세·상품표에 표시됩니다. 서버 전송은 없습니다.

## 4. 기부 (센터 모듈 대체)

- 센터(수요처) 기능과 물품 나눔 라인은 **전부 삭제**되었습니다.
- 대신 **판매 수익의 10%를 현금 적립 → 기부처에 전달** 모델입니다.
  - 관리자 → 기부 집행 관리: 기부처·지역·사용처·금액·기간을 입력해 집행 등록
  - 소비자 → 기부처 리스트: 전시용 공개 목록 (전달일·기부처·지역·사용처·금액·기간·증빙번호)
  - 랜딩 `#give` 섹션에도 최근 4곳이 노출됩니다.
- 수혜자 개인정보는 어떤 화면에서도 수집·표시하지 않습니다.

## 5. 구글 시트 연동 — **지금 실제로 켜져 있습니다**

예전 문서에는 "아티팩트 CSP 때문에 자동 전송이 안 된다" 고 적혀 있었지만, 자체 도메인으로
옮긴 뒤로는 상황이 바뀌었습니다.

- `index.html` 의 `SHEET.endpoint` 에 Apps Script 웹앱 URL 이 **하드코딩**되어 있고 `SHEET.autoSend = true` 입니다.
- `vercel.json` 의 CSP `connect-src` 가 `script.google.com` / `script.googleusercontent.com` 을 허용합니다.
- 엔드포인트는 살아 있고, 응답으로 현재 원장 행 수를 돌려줍니다 (읽기 전용 확인용):

  ```
  <배포 URL>/exec?id=1fqyAiyTqvXsU3_uvUgWXR2avEgsVOTjZ2LGwnaBaXKY
  → {"ok":true,"alive":true,"rows":17,"headers":[...]}
  ```

### ⚠️ 공개 사이트라서 생기는 문제

ongifood.kr 은 로그인이 없는 공개 페이지이고, 데모 앱은 누구나 열 수 있습니다.
그런데 자동 전송이 켜져 있어서 **방문자의 데모 조작이 실제 시트에 그대로 쓰입니다.**

| 방문자가 하는 일 | 시트에 일어나는 일 |
|---|---|
| 예약 / 취소 / 수령 완료 / 상품 등록 | 해당 거래 행이 추가·갱신됨 |
| 데모 시계를 앞으로 돌림 | 자동 폐기 전환이 여러 건 발생 → 그만큼 행이 갱신됨 |
| 관리자 → **시트 전체 동기화** 버튼 | `mode:'replace'` — **기존 원장을 전부 지우고 덮어씀** |

지금 시트에 있는 17행도 이런 경로로 들어갔을 가능성이 큽니다.
파일럿에서 진짜 원장으로 쓸 시트라면 아래 중 하나를 권합니다.

1. `SHEET.autoSend = false` 로 두고, 관리자 화면에서 필요할 때만 켜기 (엔드포인트는 유지)
2. `SHEET.endpoint = ''` 로 비우고 운영자만 입력해서 쓰기
3. 데모용 시트와 운영용 시트를 분리
4. Apps Script 에 공유 토큰 검사를 넣어 아무나 POST 하지 못하게 하기

> **2026-09-05 결정: 지금 상태를 그대로 유지합니다.** 위 네 가지는 적용하지
> 않았습니다. 다만 이 시트를 파일럿의 진짜 원장으로 쓰기 시작하는 시점에는
> 다시 판단이 필요합니다 — 특히 **시트 전체 동기화**는 되돌릴 수 없습니다.

### 자동 전송 없이 쓰는 방법 (언제나 가능)

관리자 → **구글 시트 거래 원장** 화면에서:

- **시트에 붙여넣기용 복사** → 시트 A1 에 붙여넣기 (헤더 포함 전체 원장)
- **CSV 내려받기** → BOM 포함 UTF-8 CSV

### Apps Script

- 코드: `apps-script/ledger.gs` (이 저장소)
- 헤더 자동 생성, `item_id` 기준 멱등 갱신, 거래 상태 검증, `LockService` 동시 쓰기 잠금 포함.
- **배포본과 파일이 다를 수 있습니다.** 실제 배포된 웹앱은 `doGet` 응답에 `alive` 필드를
  포함하는데 저장소 파일은 그렇지 않습니다. 시트의 Apps Script 편집기에서 현재 코드를
  복사해 `ledger.gs` 를 갱신해 두세요.

### 열 매핑 (`sheetRow()`)

| # | 시트 열 | 원본 |
|---|---|---|
| 1 | 건수 | 데이터 순번 |
| 2 | 업체명 | `stores.name` |
| 3 | 주소 | `stores.address` |
| 4 | 품목 | `items.title` |
| 5 | 픽업 가능 시간 | `items.pickup_start ~ items.pickup_end` |
| 6 | 수량 | `items.qty` |
| 7 | 무게 | `items.weight_g` (1000g 이상은 kg 표기) |
| 8 | 원래 가격 | `₩items.price_orig` |
| 9 | 제공 가격 | `₩items.price_sale` |
| 10 | 거래 상태 | `items.deal_status` — 대기/예약/완료/취소 |
| 11 | 픽업 예약 시간 | `items.reserved_slot` |

시트 12번째 열(L)에는 `item_id` 가 숨김 키로 들어갑니다. 지우면 멱등 갱신이 깨져
같은 거래가 계속 새 행으로 쌓입니다.

## 6. 배포

```
main 에 푸시 → Vercel 이 자동 배포 → ongifood.kr
```

- 빌드 단계가 없습니다. `index.html` 과 `assets/` 를 그대로 정적 서빙합니다.
- `vercel.json` 이 보안 헤더(CSP · HSTS · X-Frame-Options 등)를 담당합니다.
  **이 파일을 지우면 라이브에서 헤더가 조용히 사라지고, 시트 연동도 CSP 에 막힙니다.**
- 롤백: Vercel → Deployments → 이전 배포의 ⋯ → Promote to Production.

### 아티팩트 사본 갱신 (index.html 을 고칠 때마다)

```bash
powershell -File tools/build-artifact.ps1
```

`dist/artifact.html` 이 나옵니다. 이 파일을 Artifact 도구로 아래 URL 에 게시합니다.

```
https://claude.ai/code/artifact/5ace3eeb-aedb-4d54-a358-b9e03b40b393
```

- 게시할 때 `favicon` 은 넘기지 마세요 — 기존 아이콘(🧡🥐)이 유지됩니다.
- 게시 자체는 자동화할 수 없습니다. git 훅이 Artifact 도구를 호출할 방법이 없어서,
  **저장소 푸시와 별개로 사람이나 Claude 가 한 번 더 게시**해야 합니다.
  이 저장소로 작업하는 Claude 세션은 `index.html` 을 고치면 이 단계까지 하도록
  약속되어 있습니다.
- 스크립트가 하는 일: 아티팩트 호스트가 직접 넣어 주는 `<html>`/`<head>`/charset/
  viewport 태그를 걷어내고, 아티팩트 CSP 가 막는 `/assets/` 로고를 data URI 로
  인라인합니다. 인라인되지 않은 에셋 참조가 남으면 오류를 내고 멈춥니다.
- `dist/` 는 생성물이라 커밋하지 않습니다.

> 이 저장소의 `.ps1` 파일은 **UTF-8 BOM** 으로 저장해야 합니다. Windows PowerShell
> 5.1 은 BOM 이 없으면 스크립트를 ANSI 로 읽어 한글 주석에서 파싱이 깨집니다.

## 7. 사장님용 리플렛 (인쇄물)

| | |
|---|---|
| 원고 | `leaflet/index.html` — A4 4면, 1240×1754px @150dpi |
| 인쇄용 PDF | `leaflet/온기-사장님-안내-리플렛.pdf` — A4 209.9×297.0mm |
| Canva | <https://www.canva.com/d/Su5wUnYPV4_kWMo> (편집) |

원본은 `온기_ONGI_사장님_사용설명서.docx` 의 10개 절이며, 4면으로 재편집했습니다.
색은 `index.html` 의 토큰을 그대로 쓰되 **서체는 전부 고딕(Noto Sans KR)** 입니다 —
홈페이지 제목용 Jua 는 인쇄 가독성이 떨어져 의도적으로 쓰지 않았습니다.

### 고칠 때

1. `leaflet/index.html` 을 고친다.
2. 브라우저에서 네 면 모두 `scrollHeight == clientHeight` 인지 확인한다 (넘치면 잘림).
3. 헤드리스 크롬으로 PDF 를 다시 뽑는다:
   ```
   chrome --headless=new --no-pdf-header-footer --print-to-pdf="leaflet/온기-사장님-안내-리플렛.pdf" "file:///.../leaflet/index.html"
   ```
4. Canva 사본까지 갱신하려면 PDF 를 jsDelivr 주소로 임포트한다 (아래 주의 참고).

### 주의 — Canva 반입 경로

- Canva **무료 플랜은 MCP 의 AI 디자인 생성이 막혀 있습니다.** `generate-design` 은
  design_type 과 무관하게 실패합니다.
- HTML 직접 임포트도 안 됩니다. raw.githubusercontent.com 과 jsDelivr 모두 HTML 을
  `text/plain` 으로 내려주어 Canva 가 형식을 인식하지 못합니다.
- 그래서 **PDF 를 jsDelivr 로 올려 임포트**합니다 (jsDelivr 는 PDF 를 `application/pdf`
  로 내려줌):
  `https://cdn.jsdelivr.net/gh/sohee-bot/ongifood@<커밋>/leaflet/<파일명>.pdf`
- **임포트하면 한글 띄어쓰기가 군데군데 사라집니다.** PDF 는 낱말 사이를 공백 문자가
  아니라 좌표 이동으로 표현하는데, Canva 추출기가 이를 공백으로 되살리지 못하기
  때문입니다. 임포트 후 반드시 네 면의 텍스트를 훑고 붙어 버린 곳을 고쳐야 합니다.
  (2026-09-05 반입 때 20곳 정도였습니다.)

## 8. 로고 · 에셋

| 파일 | 쓰는 곳 |
|---|---|
| `assets/logo-h.png` | 밝은 배경 — 헤더 (기본) |
| `assets/logo-h-light.png` | 어두운 배경 — 푸터, 다크 모드 헤더 |
| `assets/icon-512.png`, `icon-192.png` | 파비콘 · 홈 화면 아이콘 (주황 배경 세로형) |
| `assets/og.png` | 링크 공유 미리보기 (1200×630) |
| `assets/logo-mark.png`, `logo-stacked.png` | 여분 — 심볼 단독 / 세로형 투명 배경 |

원본 로고는 흰 배경이 불투명하게 박힌 PNG 였습니다. 배경을 투명하게 분리하고
여백을 잘라 다시 만든 것이 위 파일들이며, 어두운 배경용은 워드마크(`#5A3425`)를
크림색(`#F7F0E6`)으로 치환한 판본입니다.

## 9. 2026-09-05 변경 내역

커밋 `bb70535` 및 후속 커밋:

- 기부 임팩트 수치(`#impactStats`)를 절반 크기로 축소 — `605,000원` 이 두 줄로 밀리던 문제
- 인용문에 `word-break:keep-all` — `받아왔어요.` 가 어절 단위로 내려가도록
- **`.grid2.rev` → `.grid2.flip`**: 그리드 좌우반전 modifier 이름이 등장 애니메이션
  클래스 `.rev` 와 겹쳐 **«사장님» 섹션 전체가 `opacity:0` 에 갇혀 보이지 않던 버그**를 수정.
  `revs` 선택자가 `main section > .wrap > *` 라서 `.wrap` 자신에게는 `.in` 이 붙지 않았음.
  → 새 클래스를 만들 때 `.rev` 계열 이름을 다시 쓰지 말 것.
- «오늘의 마감 쟁반» 목록을 메인 배너 바로 아래로 이동, 상품명을 본문 산세리프로 교체
- 출처 미확정 각주 삭제, 텍스트 로고 → 이미지 로고 교체, OG 이미지 추가
- 관리자 → 시트 화면의 Apps Script 안내를 실제 배포본에 맞게 정정
  (기존 인라인 코드는 헤더 처리·멱등성이 없는 초기 버전이었음)

## 10. 후속 단계

1. §5 의 공개 쓰기 문제 정리 (넷 중 하나 선택)
2. `DEMO_MODE = false` 로 전환 (어댑터 · 데모 인증 · 마커 · 초기화 버튼이 한 스위치로 묶여 있음)
3. 실제 저장소 연결: Apps Script 를 계속 쓰거나 Supabase 어댑터 작성
   - `DAL` 인터페이스는 그대로 두고 어댑터 파일 하나만 교체하면 됩니다.
4. 계정 시스템 도입 (현재는 로그인 없는 데모 세션)
5. 결제 PG 연동 (현재는 결제창 없는 데모 결제)
6. 그 시점에 필수가 되는 보안 항목: 서버측 권한 검사, 시트 공유 범위 최소화,
   서비스 계정 키의 환경변수 분리

## 11. 되돌리기

```bash
cd "C:/Users/user/Downloads/BOLDLAB/ongifood"
git log --oneline
git checkout <commit> -- index.html
```

`14a9238` 이 GitHub 이전의 원본(2026-08-29 Vercel Drop 배포본) 스냅샷입니다.
라이브만 되돌리려면 Vercel Deployments 에서 Promote 하는 편이 빠릅니다.
