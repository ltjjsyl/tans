# Tans — 无缝英文阅读与双语翻译浏览器插件

专为经常阅读 **英文技术网站、英文视频（YouTube 等）、学术与技术 PDF** 的开发者和学习者打造的 Chrome / Edge（Manifest V3）无缝双语阅读插件。

## 核心功能

1. **技术网站双语对照阅读**
   - 快捷键 `Alt+T` 或点击悬浮球一键开启/关闭网页双语对照，支持「双语对照 / 仅看译文」秒级切换。
   - **智能跳过代码块与数学公式**：自动识别 `<pre>`、`<code>`、KaTeX、MathJax，内联代码保持原样不破坏语义。
   - **视口懒加载 + 本地缓存**：基于 `IntersectionObserver` 仅翻译当前阅读区域，流畅省 Token，支持 GitHub / Medium / MDN / Hacker News / arXiv HTML 等 SPA 站点。

2. **英文视频双语字幕**
   - 自动发现并拦截 YouTube 字幕轨（支持手动字幕与自动生成字幕），智能合并碎片短句后预翻译，与视频进度毫秒级同步。
   - 兼容全屏模式，并提供 HTML5 `<video>` `<track>` 与实时 DOM 字幕回退（适配 Coursera、Udemy、Vimeo 等平台）。

3. **内置 PDF 双语阅读器**
   - 基于本地打包的 `pdfjs-dist`，支持拖入本地 PDF 或直接打开在线 PDF（如 `arxiv.org/pdf/...`）。
   - **智能段落重组 & 双向高亮联动**：自动识别双栏学术论文阅读顺序、拼接断行连字符（如 `transfor-\nmers` → `transformers`）；点击左右任意段落可**双向高亮定位**。
   - **一键导出双语 Markdown 笔记**：导出包含 AI 本页总结、中英双语对照正文与相关生词的 `.md` 笔记，可直接导入 Obsidian / Notion。

4. **AI 阅读增强（长难句拆解 / 全文总结 / 上下文追问 / 截图精讲）**
   - **长难句 AI 语法拆解**：在网页或 PDF 划词卡片中一键拆解主谓宾骨架、从句结构与上下文技术术语。
   - **全文 / PDF 要点总结 & 多轮追问**：侧边栏一键提炼 TL;DR、核心要点与关键概念，并可基于当前文档上下文继续多轮追问。
   - **框选截图 AI 翻译与图表精讲（`Alt+S`）**：框选视频 PPT、论文架构图、数学公式或扫描版 PDF 区域，调用视觉大模型（GPT-4o / Gemini / Qwen-VL / Ollama）直接识别翻译并精讲图表原理。

5. **划词查词与轻量化生词本**
   - 任意网页或 PDF 中选中英文即可查词/翻译，单词自动附带音标、真人发音与英英释义。
   - 一键收藏到生词本（自动保存上下文例句与来源链接），支持 **闪卡复习**、**Anki TSV / JSON 导出**，以及在英文文章中弱高亮未掌握生词。

6. **多引擎自由切换**
   - **开箱即用**：内置免费 Google 翻译、微软 Edge 翻译、MyMemory 备用，并支持失败自动回退。
   - **AI 大模型支持**：一键预设 DeepSeek、OpenAI、硅基流动、OpenRouter、Gemini、本地 Ollama 及任意 OpenAI 兼容接口，内置技术阅读专用 Prompt。

## 快速安装（Chrome / Edge）

```bash
npm install
npm run icons
npm run build
```

1. 打开 Chrome `chrome://extensions/`（或 Edge `edge://extensions/`）。
2. 开启右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择本项目的 `dist/` 目录即可使用。

## 快捷键

- `Alt+T`：开启 / 关闭当前网页双语翻译
- `Alt+S`：框选截图 AI 翻译与图表精讲
- `Alt+P`：打开 Tans PDF 双语阅读器

## 开发与测试

```bash
npm run typecheck   # TypeScript 类型检查
npm test            # 运行 Vitest 单元测试
npm run build       # 构建 dist/ 扩展包
```
