# 온기 ON:GI — ongifood.kr

동네 가게의 마감 직전 음식을 이웃의 한 끼로 잇는 서비스의 랜딩 페이지 + 기능 데모.

- **운영 주소**: https://ongifood.kr
- **호스팅**: Vercel (정적 배포)

## 구성

```
index.html          랜딩 페이지 + 데모 앱 (단일 파일, 빌드 단계 없음)
assets/             로고 · 아이콘 · OG 이미지
apps-script/        구글 시트 거래 원장 수신용 Apps Script
tools/              아티팩트 사본 빌드 스크립트
vercel.json         보안 헤더 (CSP 등)
HANDOVER.md         인수인계 문서 — 거래 상태 규칙, 시트 연동, 주의사항
```

`index.html` 을 고쳤다면 아티팩트 사본도 함께 갱신합니다 (HANDOVER.md §6):

```bash
powershell -File tools/build-artifact.ps1
```

빌드 도구나 의존성이 없습니다. `index.html` 안에 마크업 · CSS · 자바스크립트 ·
데모용 시드 데이터가 모두 들어 있습니다.

작업 전에 [HANDOVER.md](HANDOVER.md) 를 먼저 읽어 주세요. 특히 **§5 — 공개
사이트에서 방문자의 데모 조작이 실제 구글 시트에 쓰이는 문제**는 알고 있어야 합니다.

## 로컬에서 보기

```bash
python -m http.server 8000
```

브라우저에서 <http://localhost:8000> 을 엽니다.
(`index.html` 을 파일로 바로 열면 `/assets/...` 절대 경로가 잡히지 않습니다.)

## 로고 사용

| 파일 | 쓰는 곳 |
| --- | --- |
| `assets/logo-h.png` | 밝은 배경 — 헤더 (기본) |
| `assets/logo-h-light.png` | 어두운 배경 — 푸터, 다크 모드 헤더 |
| `assets/icon-512.png`, `icon-192.png` | 파비콘 · 홈 화면 아이콘 (주황 배경 세로형) |
| `assets/og.png` | 링크 공유 미리보기 (1200×630) |
| `assets/logo-mark.png`, `logo-stacked.png` | 여분 — 심볼 단독 / 세로형 투명 배경 |

## 데이터에 관하여

화면에 보이는 거래 · 기부 내역은 **모두 합성 데모 데이터**입니다. 실제 결제는
일어나지 않으며, 입력값은 브라우저 안에서만 처리됩니다.

## 배포

`main` 브랜치에 푸시하면 Vercel이 자동으로 배포합니다.
