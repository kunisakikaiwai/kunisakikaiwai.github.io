import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = 'https://kunisakikaiwai.jp';
const root = path.dirname(fileURLToPath(import.meta.url));

// sitemap から外す URL。
// - '/' は /jp/ への転送ページ（Astro が noindex 付きで生成する）
// - feel は準備中ページ（中身が無く、Google にソフト404・重複と判定される）
// 公開したら、その URL をこのリストから消すだけでよい。
const excludedFromSitemap = [
  `${SITE}/`,
  `${SITE}/jp/feel/`,
  `${SITE}/en/feel/`,
];

// --- lastmod（最終更新日）の算出 ---------------------------------------
// 各URLの「元ファイル」の最終コミット日時を lastmod にする。
// ビルド日時を一律に入れると全ページが毎回更新扱いになり、かえって信用されないため。
// CI では .github/workflows/deploy.yml で fetch-depth: 0 を指定して履歴を取得している
// （履歴が無い環境や未コミットのファイルではファイルの更新日時にフォールバック）。

const lastModified = (file) => {
  if (!fs.existsSync(file)) return undefined; // 片方の言語にしか無いページ
  // git にはリポジトリ相対のパスを渡す（絶対パスは Dropbox 等のパス解決違いで
  // "outside repository" と怒られることがある）
  const git = spawnSync('git', ['log', '-1', '--format=%cI', '--', path.relative(root, file)], {
    cwd: root,
    encoding: 'utf8',
  });
  const committed = git.status === 0 ? git.stdout.trim() : '';
  if (committed) return committed;
  try {
    return fs.statSync(file).mtime.toISOString();
  } catch {
    return undefined;
  }
};

// git は "+09:00" 付き、fs は "Z" 付きの文字列を返すので、文字列比較でなく時刻で比べる
const newest = (...dates) =>
  dates.filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b)).pop();

// frontmatter の slug を読む（ページのURLはファイル名でなく slug で決まるため）
const slugOf = (file) => {
  const head = fs.readFileSync(file, 'utf8').slice(0, 600);
  return head.match(/^slug:\s*["']?([^"'\n\r]+)["']?\s*$/m)?.[1]?.trim();
};

const listFiles = (dir) => {
  try {
    return fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.md') || name.endsWith('.mdx'))
      .map((name) => path.join(dir, name));
  } catch {
    return [];
  }
};

const buildLastmodMap = () => {
  const map = new Map();
  const src = path.join(root, 'src');

  for (const lang of ['jp', 'en']) {
    // 記事ページ: src/content/<lang>/<section>/*.md(x) → /<lang>/<section>/<slug>/
    for (const section of ['story', 'rabithole']) {
      for (const file of listFiles(path.join(src, 'content', lang, section))) {
        const slug = slugOf(file);
        if (slug) map.set(`${SITE}/${lang}/${section}/${slug}/`, lastModified(file));
      }
    }
    for (const file of listFiles(path.join(src, 'content', lang, 'community', 'blog'))) {
      const slug = slugOf(file);
      if (slug) map.set(`${SITE}/${lang}/community/blog/${slug}/`, lastModified(file));
    }

    // 本文を content から読んでいる固定ページは、ページと本文の新しいほうを採る
    const page = (...p) => path.join(src, 'pages', lang, ...p);
    const content = (...p) => path.join(src, 'content', lang, ...p);
    const pair = (url, pageFile, contentFile) => {
      const date = newest(lastModified(pageFile), lastModified(contentFile));
      if (date) map.set(url, date);
    };
    pair(`${SITE}/${lang}/`, page('index.astro'), content('00-preface.mdx'));
    pair(`${SITE}/${lang}/community/`, page('community', 'index.astro'), content('community', 'community.mdx'));
    pair(`${SITE}/${lang}/kunisakiology/`, page('kunisakiology', 'index.astro'), content('kunisakiology', 'challenge.mdx'));
  }

  // 残りの固定ページ（一覧ページなど）はページファイルそのもの
  const plain = {
    [`${SITE}/jp/read/`]: 'src/pages/jp/read/index.astro',
    [`${SITE}/jp/about/`]: 'src/pages/jp/about/index.astro',
    [`${SITE}/jp/story/`]: 'src/pages/jp/story/index.astro',
    [`${SITE}/en/read/`]: 'src/pages/en/read/index.astro',
    [`${SITE}/en/about/`]: 'src/pages/en/about/index.astro',
    [`${SITE}/en/walk/`]: 'src/pages/en/walk/index.astro',
    [`${SITE}/en/story/`]: 'src/pages/en/story/index.astro',
    [`${SITE}/jp/walk/`]: 'src/pages/jp/walk/index.astro',
    [`${SITE}/jp/walk/long-trail/`]: 'src/pages/jp/walk/long-trail.astro',
    [`${SITE}/jp/stay/`]: 'src/pages/jp/stay/index.astro',
    [`${SITE}/en/stay/`]: 'src/pages/en/stay/index.astro',
  };
  for (const [url, rel] of Object.entries(plain)) {
    const date = lastModified(path.join(root, rel));
    if (date) map.set(url, date);
  }

  return map;
};

const lastmodByUrl = buildLastmodMap();

// --- 旧URLの転送（2026-12 の構成変更） -----------------------------------
// 国東物語（全11章）→ 国東千年のものがたり。対応は KunisakiBooks/サイト/ の対応表による。
// ねほりはほり・国東愛を試す・国東とつながるは日本語版から削除した。
const redirects = {
  '/jp/story/01-volcano': '/jp/story/00-intro/',
  '/jp/story/02-accros-sea': '/jp/story/01-takusen/',
  '/jp/story/03-yamato': '/jp/story/02-hachiman/',
  '/jp/story/05-anotherBudism': '/jp/story/03-shinbutsu/',
  '/jp/story/06-shinbutsu': '/jp/story/03-shinbutsu/',
  '/jp/story/07-rokugo': '/jp/story/05-ninmon/',
  '/jp/story/08-rokugo-peak': '/jp/story/05-ninmon/',
  '/jp/story/09-rokugo-collapse': '/jp/story/06-tensho/',
  '/jp/story/10-after-fes': '/jp/story/07-edo/',
  '/jp/story/11-revive': '/jp/story/08-bunri/',
  '/jp/rabithole/01-top': '/jp/read/',
  '/jp/rabithole/01-rokugomanzan': '/jp/story/05-ninmon/',
  '/jp/rabithole/02-ninmon': '/jp/story/05-ninmon/',
  '/jp/rabithole/03-hachiman': '/jp/story/01-takusen/',
  '/jp/rabithole/04-shinbutsu': '/jp/story/03-shinbutsu/',
  '/jp/rabithole/05-mineiri': '/jp/story/07-edo/',
  '/jp/kunisakiology': '/jp/',
  '/jp/community': '/jp/about/',
  '/jp/community/blog/kunisaki-journal-start': '/jp/about/',
  // The Kunisaki Chronicle も日本語版と同じ章立て・slug にした（04-shoen は同じ URL のまま）
  '/en/story/01-volcano': '/en/story/00-intro/',
  '/en/story/02-across-sea': '/en/story/01-takusen/',
  '/en/story/03-yamato': '/en/story/02-hachiman/',
  '/en/story/05-anotherBuddhism': '/en/story/03-shinbutsu/',
  '/en/story/06-shinbutsu': '/en/story/03-shinbutsu/',
  '/en/story/07-rokugoStarted': '/en/story/05-ninmon/',
  '/en/story/08-rokugo-peak': '/en/story/05-ninmon/',
  '/en/story/09-rokugo-collapse': '/en/story/06-tensho/',
  '/en/story/10-after-fire': '/en/story/07-edo/',
  '/en/story/11-revive': '/en/story/08-bunri/',
  // Down the Rabbit Hole も日本語版と同じく削除した（原稿は git の履歴にある）
  '/en/rabithole/01-top': '/en/read/',
  '/en/rabithole/01-rokugomanzan': '/en/story/05-ninmon/',
  '/en/rabithole/02-ninmon': '/en/story/05-ninmon/',
  '/en/rabithole/03-hachiman': '/en/story/01-takusen/',
  '/en/rabithole/04-shinbutsu': '/en/story/03-shinbutsu/',
  '/en/rabithole/05-mineiri': '/en/story/07-edo/',
};

export default defineConfig({
  site: SITE,
  redirects,
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => !excludedFromSitemap.includes(page) && !page.includes('/soshi-'),
      serialize: (item) => {
        const lastmod = lastmodByUrl.get(item.url);
        return lastmod ? { ...item, lastmod } : item;
      },
    }),
  ],
});
