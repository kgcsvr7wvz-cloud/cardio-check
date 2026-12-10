# 하나둘셋뛰어 — 매일 유산소 출석체크

2026년 12월 10일 ~ 2027년 2월 28일(81일) 동안 **매일 유산소 운동을 도장 찍듯 기록**하는 모바일 웹앱(PWA)입니다.
아이폰 Safari에서 열고 **공유 → 홈 화면에 추가**하면 앱처럼 쓸 수 있습니다.

## 화면

| 탭 | 내용 |
| --- | --- |
| **오늘** | 오늘 날짜 출석 도장(원터치), 운동 종류·시간·메모, 전체/경과 달성률, 연속·최장·총 출석·여행일, 최근 7일, 여행일 관리 |
| **캘린더** | 2026년 12월 · 2027년 1월 · 2027년 2월 월별 보기. 날짜를 누르면 출석/여행일을 바꾸는 시트가 열립니다 |
| **설정** | 챌린지 기간·목표 일수, JSON 백업 내보내기/가져오기, 전체 초기화, 홈 화면 추가 안내 |

## 규칙

- **여행일**은 목표 일수(달성률의 분모)에서 빠지고, **연속 달성 일수(스트릭)를 끊지 않습니다.**
  예) 12/26 출석 → 12/27 여행 → 12/28 출석 = 연속 2일 유지.
- 여행일은 **하루**로도, **기간(시작일~종료일)** 으로도 등록할 수 있고 메모를 붙일 수 있습니다.
- 오늘 이전 날짜는 캘린더에서 출석을 체크/취소할 수 있습니다. 미래 날짜는 출석할 수 없지만(당일에 하는 것), 여행일은 미리 등록할 수 있습니다.
- 경과 달성률 = 출석 일수 ÷ (오늘까지의 목표 일수, 여행일 제외). 오늘은 아직 안 했어도 분모에 들어갑니다.
- 여행일로 표시한 날에 이미 출석 기록이 있었다면, 기록은 지우지 않고 숨겨 둡니다. 여행일을 해제하면 다시 살아납니다.

## 데이터

- 모든 기록은 **이 기기 브라우저의 `localStorage`**(키 `hana-dul-set-ttwieo.state.v1`)에만 저장됩니다. 서버·계정·전송 코드가 없습니다.
- 설정 → **JSON으로 내보내기**로 백업하고, **JSON 가져오기**로 복원합니다. 앱을 지우거나 기기를 바꾸기 전에 백업하세요.
- `?today=YYYY-MM-DD`를 붙이면 오늘 날짜를 고정해 확인할 수 있습니다(확인·검증용).

## 파일

```
index.html        화면 마크업 + CSS (테마는 :root CSS 변수)
app.js            상태·계산·렌더링 (외부 라이브러리 없음)
manifest.json     PWA 매니페스트 (상대 경로)
sw.js             오프라인 셸 (CACHE = hana-dul-set-ttwieo-v1)
icons/            192 · 512 · maskable 512 · apple-touch 180 (인디고→민트 그라데이션 위 달리는 사람)
tools/make_icons.py   아이콘 생성 (Pillow)
tests/verify.py   정적 검증
tests/e2e.py      Playwright 모바일(390×844) 검증
screenshots/      주요 화면 캡처
```

## 테스트

```bash
python3 tools/make_icons.py      # 아이콘 다시 만들기
python3 tests/verify.py          # 파일·메타·상대경로·개인정보·계산 규칙
python3 tests/e2e.py             # 실제 브라우저 흐름 검증
python3 tests/e2e.py --shots     # + screenshots/ 갱신
```

## 색·이름 바꾸기

`index.html`의 `:root` 변수(`--indigo`, `--mint`, `--coral`, `--sky`, `--bg` 등)만 바꾸면 전체 톤이 바뀝니다.
이름은 `index.html`의 `<title>`·`apple-mobile-web-app-title`·`.brand-name`, `manifest.json`의 `name`·`short_name`, `sw.js`의 `CACHE` 버전을 함께 고쳐 주세요.
수정 후에는 `sw.js`의 `CACHE` 이름을 `hana-dul-set-ttwieo-v2`처럼 올려야 홈 화면 앱에 새 버전이 반영됩니다.

## 아이콘

아이콘은 `python3 tools/make_icons.py`로 다시 만듭니다. 인디고→민트 그라데이션 배경에 흰 달리는 사람 픽토그램이고,
그 사람의 좌표는 `tools/make_icons.py`의 `RUNNER`와 `index.html` 상단 `.brand-mark`의 인라인 SVG가 같은 값을 씁니다.
자세를 바꾸려면 `RUNNER`를 고쳐 아이콘을 다시 만들고, 같은 좌표를 헤더 SVG에도 옮겨 주세요.

## 배포

이 저장소는 `https://kgcsvr7wvz-cloud.github.io/cardio-check/` 로 서빙됩니다(GitHub Pages, `main` / root).
프로젝트 페이지 하위 경로를 전제로 모든 경로가 상대 경로입니다.

저장소에는 실제로 쓰이는 파일만 들어 있습니다: `index.html`·`app.js`·`manifest.json`·`sw.js`·`icons/`·`README.md`.
`tests/`·`tools/`·`screenshots/`는 로컬 개발용이라 저장소에 올리지 않습니다.

고친 내용을 반영하려면: `sw.js`의 `CACHE` 버전을 올리고(예: `hana-dul-set-ttwieo-v2`) → 이 폴더에서 `git add -A && git commit && git push` → Pages가 자동으로 다시 배포합니다.
