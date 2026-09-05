/**
 * 온기(ON:GI) — 구글 시트 거래 원장 수신용 Apps Script
 * 대상 시트: 1fqyAiyTqvXsU3_uvUgWXR2avEgsVOTjZ2LGwnaBaXKY
 *
 * [배포 방법]
 *  1) 구글 시트 열기 → 확장 프로그램 → Apps Script
 *  2) 이 파일 내용을 전부 붙여넣고 저장 (프로젝트 이름: ONGI Ledger)
 *  3) 배포 → 새 배포 → 유형 선택: 웹 앱
 *       - 설명: ONGI ledger
 *       - 실행 사용자: 나
 *       - 액세스 권한이 있는 사용자: 모든 사용자
 *  4) 배포를 누르고 권한 승인
 *  5) 생성된 URL(https://script.google.com/macros/s/.../exec)을
 *     온기 앱 → 관리자 → 구글 시트 거래 원장 → 엔드포인트 입력칸에 붙여넣기
 *
 * [현재 상태]
 *  - ongifood.kr 은 자체 도메인이고 vercel.json 의 CSP 가
 *    connect-src 에 script.google.com 을 허용하므로 자동 전송이 실제로 동작합니다.
 *    (claude.ai 아티팩트 화면에서는 여전히 CSP 로 차단되어 큐에만 쌓입니다.)
 *  - 앱에 엔드포인트가 하드코딩되어 있습니다 (index.html 의 SHEET.endpoint).
 *
 * [주의 — 이 파일과 실제 배포본이 다를 수 있음]
 *  현재 배포된 웹앱은 doGet 응답에 alive 필드를 포함하는 리비전입니다:
 *    {"ok":true,"alive":true,"rows":17,"headers":[...]}
 *  아래 doGet 은 그 필드를 만들지 않으므로, 이 파일은 배포본보다 앞선 버전으로
 *  보입니다. 시트의 Apps Script 편집기에서 현재 코드를 복사해 이 파일을
 *  갱신해 두는 편이 안전합니다. (앱 화면은 이 배포본을 "버전 2" 로 표기)
 *
 * [응답 확인]
 *  브라우저나 curl 로 아래를 열면 현재 원장 행 수를 돌려줍니다 (읽기 전용):
 *    <배포 URL>/exec?id=1fqyAiyTqvXsU3_uvUgWXR2avEgsVOTjZ2LGwnaBaXKY
 */

var HEADERS = ['건수','업체명','주소','품목','픽업 가능 시간','수량','무게','원래 가격','제공 가격','거래 상태','픽업 예약 시간'];
var STATUSES = ['대기','예약','완료','취소'];

function sheet_(id) {
  var ss = SpreadsheetApp.openById(id);
  var sh = ss.getSheetByName('거래원장') || ss.getSheets()[0];
  return sh;
}

/** 헤더 행을 찾는다. 없으면 만든다. 반환값: 헤더가 있는 행 번호 */
function ensureHeader_(sh) {
  var last = Math.max(sh.getLastRow(), 1);
  var values = sh.getRange(1, 1, Math.min(last, 20), HEADERS.length).getValues();
  for (var r = 0; r < values.length; r++) {
    if (String(values[r][0]).trim() === '건수' && String(values[r][1]).trim() === '업체명') return r + 1;
  }
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  return 1;
}

/** item_id 로 기존 행을 찾는다 (L열에 숨김 키를 보관). 없으면 -1 */
function findRowByItemId_(sh, headerRow, itemId) {
  var last = sh.getLastRow();
  if (last <= headerRow) return -1;
  var keys = sh.getRange(headerRow + 1, HEADERS.length + 1, last - headerRow, 1).getValues();
  for (var i = 0; i < keys.length; i++) {
    if (String(keys[i][0]) === String(itemId)) return headerRow + 1 + i;
  }
  return -1;
}

/**
 * POST 본문 (온기 앱이 보내는 형태)
 *  단건:   { spreadsheetId, headers, row: [...11개], item_id, event_id }
 *  전체:   { spreadsheetId, headers, rows: [[...],[...]], mode: 'replace' }
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var p = JSON.parse(e.postData.contents);
    var sh = sheet_(p.spreadsheetId);
    var headerRow = ensureHeader_(sh);

    if (p.mode === 'replace' && p.rows) {
      var last = sh.getLastRow();
      if (last > headerRow) sh.getRange(headerRow + 1, 1, last - headerRow, HEADERS.length + 1).clearContent();
      if (p.rows.length) sh.getRange(headerRow + 1, 1, p.rows.length, HEADERS.length).setValues(p.rows);
      return json_({ ok: true, mode: 'replace', written: p.rows.length });
    }

    var row = p.row;
    if (!row || row.length !== HEADERS.length) return json_({ ok: false, error: 'row 길이가 ' + HEADERS.length + '이 아닙니다' });
    if (STATUSES.indexOf(String(row[9])) === -1) return json_({ ok: false, error: '거래 상태는 대기/예약/완료/취소 중 하나여야 합니다: ' + row[9] });

    // 같은 거래(item_id)가 이미 있으면 그 행을 갱신 — 멱등 처리
    var at = p.item_id ? findRowByItemId_(sh, headerRow, p.item_id) : -1;
    if (at === -1) {
      at = Math.max(sh.getLastRow(), headerRow) + 1;
      row[0] = at - headerRow; // 건수 = 데이터 순번
    }
    sh.getRange(at, 1, 1, HEADERS.length).setValues([row]);
    if (p.item_id) sh.getRange(at, HEADERS.length + 1).setValue(p.item_id); // 숨김 키
    return json_({ ok: true, row: at, status: row[9] });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** 상태 확인용 — 브라우저에서 URL 을 열면 현재 원장 행 수를 알려준다 */
function doGet(e) {
  try {
    var id = (e && e.parameter && e.parameter.id) || '';
    if (!id) return json_({ ok: true, message: 'ONGI ledger endpoint is alive' });
    var sh = sheet_(id);
    var headerRow = ensureHeader_(sh);
    return json_({ ok: true, rows: Math.max(0, sh.getLastRow() - headerRow), headers: HEADERS });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
