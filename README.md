# tydice.github.io

박도형(tydice)의 개인 블로그. 짧은 메모와 스크랩을 모아 둡니다.
**https://tydice.github.io/**

GitHub Pages가 그대로 서빙하는 정적 사이트입니다. 빌드 과정이 없고 Jekyll을 쓰지 않습니다(`.nojekyll`).

## 구조

```
index.html                 화면 (목록 · 검색 · 태그 · 글 읽기)
assets/style.css           디자인 (라이트/다크 테마)
assets/app.js              목록 렌더링, 검색, 해시 라우팅, 마크다운 렌더러
assets/favicon.svg         파비콘
posts.json                 글 목록 (여기만 고치면 목록에 반영)
posts/*.md                 글 본문 (마크다운)
legacy-jekyll-backup/      2019년 Jekyll 사이트 원본 (참고용, 서빙되지 않음)
```

## 글 추가하기

1. `posts/` 에 본문 파일을 만듭니다. 예: `posts/2026-12-05-some-note.md` (마크다운)
2. `posts.json` 배열 맨 앞에 항목을 추가합니다.

```json
{
  "slug": "2026-12-05-some-note",
  "title": "글 제목",
  "date": "2026-12-05",
  "tags": ["메모"],
  "type": "note",
  "summary": "목록에 보일 한두 줄 요약.",
  "file": "posts/2026-12-05-some-note.md"
}
```

스크랩(원문 링크가 있는 글)은 `type`을 `"scrap"`으로 두고 `source`를 넣습니다. 글 상세 화면에 원문 카드가 표시됩니다.

```json
"type": "scrap",
"source": { "url": "https://example.com/article", "title": "원문 글 제목" }
```

- `tags`는 자유롭게 늘릴 수 있습니다. 목록 상단 필터와 상세 화면 태그가 자동으로 만들어집니다.
- 글 하나는 `#post=<slug>` 주소로 바로 공유됩니다. 예: `https://tydice.github.io/#post=2019-05-05-my-first-post`
- `note` 필드는 선택 사항으로, 글 하단에 작은 안내문으로 표시됩니다.
- 파일 대신 JSON 안에 `"content": "# 마크다운"` 으로 본문을 직접 넣어도 됩니다.

## 참고

- `legacy-jekyll-backup/` 은 2019년 Jekyll 사이트(`_config.yml`, `_layouts`, `_posts`, `blog`, `css`, `index.html`)의 원본 사본입니다. `_` 로 시작하는 폴더와 `.nojekyll` 때문에 Pages가 파일로만 서빙하며, 링크로 열지 않으면 보이지 않습니다.
- 검색은 제목·요약·태그·본문 전체를 대상으로 합니다(본문은 첫 방문 때 백그라운드로 미리 불러옵니다).
