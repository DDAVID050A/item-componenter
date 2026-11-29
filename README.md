# Item ComponentER

Minecraft 데이터 팩의 **아이템 컴포넌트**를 쉽게 편집하는 VS Code 확장입니다.
컴포넌트 목록과 형식은 [SpyglassMC/vanilla-mcdoc](https://github.com/SpyglassMC/vanilla-mcdoc/tree/main/java)에서, 버전별 ID와 아이템 기본값은 [misode/mcmeta](https://github.com/misode/mcmeta)에서 생성합니다.

지원 버전: 1.20.5 ~ 26.4 (26.4는 pre-2 데이터 기준)

## 사용법

| 하고 싶은 것 | 방법 |
| --- | --- |
| 문서의 아이템 편집 | 아이템 위의 `컴포넌트 편집` 링크, 우클릭 메뉴, 또는 `Ctrl+Alt+C` |
| 새 아이템 만들기 | 명령 팔레트 → `Item ComponentER: 새 아이템 만들기` (`/give`, 조합법, 루트 테이블 등으로 내보내기) |
| 컴포넌트 하나만 추가 | 명령 팔레트 → `Item ComponentER: 컴포넌트 빠르게 추가` |
| 버전 바꾸기 | 오른쪽 아래 상태 표시줄의 `MC x.y.z` |

편집기에서 바꾼 내용은 문서에 바로 반영되고, 문서를 고치면 편집기도 갱신됩니다. 실행 취소는 문서 쪽을 클릭한 뒤 `Ctrl+Z`를 누르세요.

편집기는 기본적으로 **최대화된 새 창**에서 열립니다. 문서 옆에 띄우려면 `itemComponenter.openLocation`을 `beside`로 바꾸세요. 새 창의 자동 최대화는 `itemComponenter.maximizeNewWindow`로 끌 수 있습니다.

### 인식하는 위치

- `.mcfunction`: `give`, `item replace … with`, `loot … mine/fish`의 도구, `summon`·`data` 등의 SNBT 안에 있는 아이템, 매크로(`$`)와 줄 이어쓰기(`\`)
- `data/**/*.json`: 조합법 결과, 발전 과제 아이콘, `set_components`, 주민 거래, 아이템 조건의 `components` 등

## 자동으로 처리하는 것

- **필수 값**: 컴포넌트를 추가하면 필수 값이 채워집니다. `type` 값에 따라 달라지는 필수 값도 처리합니다 (예: `apply_effects` → `effects`).
- **함께 필요한 컴포넌트**: `food` → `consumable`(1.21.2+), `max_damage` → `damage`, `glider` → `equippable`, `repairable` → `max_damage` 등을 함께 추가합니다.
- **충돌**: 내구도가 있으면 `max_stack_size`를 1로 맞춥니다. 아이템의 기본 컴포넌트까지 고려합니다.
- **값 검사**: 형식, 범위, 개수, 선택지, ID(바닐라와 작업 영역의 데이터 팩·리소스 팩), 태그 허용 여부
- **버전**: `pack.mcmeta`에서 버전을 감지하고, 없는 컴포넌트와 값을 알려 줍니다. 이름이 바뀐 컴포넌트는 변환해 줍니다 (`fire_resistant` → `damage_resistant`).
- **안내**: 특정 아이템에서만 작동하는 컴포넌트, 기본 속성이 사라지는 `attribute_modifiers` 등

문제는 편집기와 문서에 모두 표시되며 빠른 수정(`Ctrl+.`)으로 고칠 수 있습니다.

## 설정

`itemComponenter.version`, `openLocation`, `maximizeNewWindow`, `codeLens.enable`, `completion.enable`, `hover.enable`, `diagnostics.enable`, `diagnostics.hints`

Spyglass를 함께 쓰면서 자동 완성이 겹치면 `itemComponenter.completion.enable`을 끄세요.

## 개발

```
npm install
npm run build        # dist/ 생성 (F5로 실행)
npm test             # 모든 버전의 바닐라 아이템 기본값으로 스키마 엔진 검증
npm run test:vscode  # 실제 VS Code에서 통합 테스트
npm run update-data  # 최신 mcdoc / mcmeta로 data/ 다시 생성
npm run package      # VSIX 생성
```

- `scripts/mcdoc.mjs` – mcdoc 파서, `scripts/build-data.mjs` – 데이터 생성 (새 버전은 `VERSIONS`와 `package.json`의 설정 목록에 추가)
- `src/core/engine.ts` – 버전별 형식 해석·검증·기본값 생성
- `src/core/rules.ts` – 컴포넌트 사이의 규칙, `presets.ts` – 추천 초기값, `ko.ts` – 한국어 설명
- `src/ext`, `src/webview` – VS Code 연동과 편집기 화면

## 한계

- 컴포넌트 사이의 규칙(`rules.ts`)은 mcdoc에 없는 정보라 직접 작성한 것입니다. 하드코딩된 동작을 모두 다루지는 않습니다.
- `clear`, `execute if items` 같은 명령어 아이템 조건(`stick[damage~{…}]`)은 편집하지 않습니다.
- JSON의 `components`를 편집하면 그 객체의 줄바꿈 형식은 다시 정리됩니다.

## 라이선스

MIT. `data/`에는 vanilla-mcdoc(MIT, © 2022 SpyglassMC)에서 생성한 내용이 들어 있습니다. Mojang/Microsoft와 관련이 없습니다.
