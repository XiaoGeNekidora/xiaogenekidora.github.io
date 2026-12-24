# XGN's Blog (3rd Gen)
By Gemini 4

Text below is written by Gemini:

--- 
# Notion + GitHub Actions + Astro 增量静态博客

在 Notion 中写作，通过 **手动触发 GitHub Actions** 增量同步为本地 Markdown 与 WebP 图片，并自动构建部署到 **GitHub Pages**。

## 核心特点

- **极低 Notion API 负担**：使用 Notion API `2026-12-01`（`data_sources` + `filter_properties` 极简查询 + 原生 `GET /v1/pages/:id/markdown`），**1 篇文章仅需 1 次正文请求**；配合 `.notion-sync-manifest.json` 做增量 Diff，未修改文章 0 次正文请求。
- **极低 GitHub Actions 负担**：无文章变更时 5 秒内短路退出，不产生空 Commit、不触发构建与部署；修改前端 UI 代码时走独立的 `deploy-site.yml`（0 次 Notion 请求）。
- **图片防过期 & 哈希去重**：自动将 Notion 临时 S3 签名图片下载并压缩为 WebP 存入 `src/assets/posts/<slug>/`（SVG/GIF 原样保留）。按去除签名参数后的稳定 URL 哈希去重，避免重复下载，并在文章删除/下架时自动清理孤儿文件。
- **自定义 Astro 前端**：默认零客户端 JS、深浅色主题切换、文章目录（TOC）、归档、标签、RSS、Sitemap、Shiki 双主题代码高亮、KaTeX 数学公式、Notion Callout 与 Toggle 原生样式。

---

## 快速接入生产 Notion

### 1. 创建 Notion Integration 并授权数据库

1. 打开 [Notion Integrations](https://www.notion.so/my-integrations) 创建一个 **Internal Integration**。
2. 仅勾选 **Read content** 权限即可，复制生成的 Secret（即 `NOTION_TOKEN`）。
3. 在 Notion 中创建一个**专用于博客的 Database**（切勿直接授权整个私人笔记根页面），在数据库右上角 `···` → `Connections` → 连接刚才创建的 Integration。

### 2. 配置 Database 字段

默认字段映射如下（如果你的数据库列名不同，直接修改 [notion.config.json](./notion.config.json) 即可，无需改代码）：

| Notion 属性名 | 推荐类型 | 说明 |
| :--- | :--- | :--- |
| `title`（主标题列） | Title | 通过 Notion API 通用稳定 ID `"title"` 读取，无论列名是 `Title`、`Name` 还是中文均自动兼容 |
| `Slug` | Text | URL 短路径（强烈建议填写英文/短横线；留空则自动回退为 `page_id` 前 12 位） |
| `Status` | Status 或 Select | 仅同步值为 `Published` 的文章（`Draft` 不会同步到公开仓库） |
| `CreatedAt` | Created time 或 Date | 创建/发布日期（留空则回退为页面 `created_time`） |
| `LastEdit` | Last edited time 或 Date | 最后编辑时间（写入 `updatedAt`；增量比对仍以页面顶层 `last_edited_time` 为准） |
| `CustomTime` | Date（可选，可为空） | 若不为空，同时覆盖文章的 `publishedAt` 与 `updatedAt`（常用于迁移历史文章保留原始发布时间） |
| `Tag` | Multi-select 或 Select | 标签列表（同时兼容多选与单选） |
| `Language` | Multi-select（兼容 Select / Status / Text） | 贴文语言列表（如 `中文`、`English`，支持多语言；卡片与详情页可点击按语言筛选） |

> 提示：Notion API `2026-12-01` 的 `filter_properties` 会严格校验列名是否存在，因此默认未启用 `Category` / `Summary` / `Cover` 列。如果后续新增了这些列，再添加到 [notion.config.json](./notion.config.json) 的 `properties` 中即可；页面顶部 Cover（`page.cover`）无需配置列也会自动拉取。

### 3. 配置 GitHub Secrets 与 Pages

1. 进入 GitHub 仓库 `Settings` → `Secrets and variables` → `Actions` → 添加以下 Secrets：
   - `NOTION_TOKEN`: 你的 Integration Secret
   - `NOTION_DATABASE_ID`: 你的博客 Database ID（链接中的 32 位 ID）
     - 或直接填写 `NOTION_DATA_SOURCE_ID`（跳过一次解析请求）
2. 进入 `Settings` → `Pages` → `Build and deployment` → `Source` 选择 **GitHub Actions**。

### 4. 手动触发同步

进入 GitHub 仓库 `Actions` → 选择 **Sync Notion & Deploy Blog** → 点击 **Run workflow**：
- `sync_mode`: 默认 `incremental`（增量），必要时选 `full`（全量重拉）
- `page_id`: 可选，只拉取指定单篇（0 次全库查询）
- `force_deploy`: 可选，无内容变更时强制重新构建部署

---

## 本地开发与常用命令

```bash
# 安装依赖
npm install

# 本地预览博客
npm run dev

# 运行类型检查 / 单元测试 / 生产构建
npm run check
npm test
npm run build

# 本地模拟同步（需先复制 .env.example 为 .env 并填入 Token）
npm run sync:dry   # 仅预览变更计划，不写入文件
npm run sync       # 执行增量同步
npm run sync:full  # 强制全量重同步
```

## 自定义博客

- 站名、作者、导航栏、社交链接：[src/site.config.ts](./src/site.config.ts)
- 关于页面：[src/pages/about.astro](./src/pages/about.astro)
- 全局样式与主题色：[src/styles/global.css](./src/styles/global.css)
- 正文与 Notion 组件样式：[src/styles/prose.css](./src/styles/prose.css)
- Notion 列名与图片压缩参数：[notion.config.json](./notion.config.json)
