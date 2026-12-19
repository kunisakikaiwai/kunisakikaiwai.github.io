#!/bin/bash
# 国東草子 クローズドレビュー版 暗号化ビルド
#
# 使い方:  scripts/build-review.sh <合言葉>
#
# 1. KunisakiBooks/国東草子(正本) の最新稿を src/content/jp/review/ に複製 (gitignore済み)
# 2. astro build で平文ページ生成 (dist/ ローカルのみ)
# 3. StatiCrypt でレビュー領域だけ暗号化し public/jp/soshi-r4k9t2/ へ (これだけコミット対象)
#
# リポジトリ・公開サイトに載るのは暗号文のみ。稿を直したらこれを再実行。
set -euo pipefail
cd "$(dirname "$0")/.."

PW="${1:-${STATICRYPT_PASSWORD:-}}"
if [ -z "$PW" ]; then
  echo "使い方: scripts/build-review.sh <合言葉>" >&2
  exit 1
fi

TALES="/Users/kojo/Dropbox/プロジェクト国東/KunisakiBooks/文庫/2_国東草子/日本語版"

echo "== 1/3 正本から複製 =="
python3 "$TALES/書籍/make-review-content.py"

echo "== 2/3 サイトをビルド =="
# 重要: 先に前回の暗号文を public から消す。残したままビルドすると
# Astro が public を dist に後からコピーし、生成ページを暗号文で上書きしてしまい、
# 暗号文の再暗号化が連鎖してファイルが肥大する（2026-09-03 に実際に発生）。
rm -rf public/jp/soshi-r4k9t2
npm run build >/dev/null

# 暗号化対象が平文ページであることを確認
if grep -rql "staticrypt" dist/jp/soshi-r4k9t2; then
  echo "!! dist に暗号文が混入しています。中断" >&2
  exit 1
fi

echo "== 3/3 暗号化 =="
rm -rf .review-enc
( cd dist/jp && npx --yes staticrypt soshi-r4k9t2 -r -d ../../.review-enc \
    -c ../../.staticrypt.json -p "$PW" --short --remember 30 \
    --template-title "国東草子（レビュー版）" \
    --template-instructions "お伝えした合言葉を入れてください。このページの転載・共有はご遠慮ください。" \
    --template-button "開く" \
    --template-placeholder "合言葉" \
    --template-remember "この端末で30日間おぼえる" \
    --template-error "合言葉が違います" \
    --template-color-primary "#5a6b5d" \
    --template-color-secondary "#f5f5f2" )

# 検索よけ (noindex) を全ページに注入
find .review-enc -name '*.html' -exec sed -i '' \
  's|<head>|<head><meta name="robots" content="noindex" />|' {} +

# public へ配置
rm -rf public/jp/soshi-r4k9t2
mkdir -p public/jp
mv .review-enc/soshi-r4k9t2 public/jp/soshi-r4k9t2
rm -rf .review-enc

# 検証: 平文が漏れていないこと
if grep -rq "この話の材料" public/jp/soshi-r4k9t2; then
  echo "!! 平文が漏れています。コミットしないでください" >&2
  exit 1
fi
N=$(find public/jp/soshi-r4k9t2 -name '*.html' | wc -l | tr -d ' ')
NOIDX=$(grep -rl 'name="robots" content="noindex"' public/jp/soshi-r4k9t2 | wc -l | tr -d ' ')
echo "OK: 暗号化 ${N} ページ (noindex ${NOIDX}) -> public/jp/soshi-r4k9t2/"
echo "コミット・push はご自身で。URL: /jp/soshi-r4k9t2/"
