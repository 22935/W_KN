# 第三方组件与参考项目

本项目公开博客和本地工作台采用独立实现。没有将完整第三方博客主题或多平台分发项目复制进源代码。

- PDF 阅读使用 Mozilla PDF.js（pdfjs-dist 5.7.284，Apache-2.0），来源：https://github.com/mozilla/pdf.js 。本地构建包含 worker、CMap、标准字体及 WASM；文本层样式参考该项目，作用域限定在阅读页。依赖附带的字体和解码器许可保留在安装包中，分发时应一并遵守。
- Zotero 仅作为文献组织与阅读流程的产品参考；当前阅读页及数据模型为独立实现，没有复制 Zotero 客户端源码，没有连接其账号或宣称兼容双向同步。

- 砚山统一工作台使用 React（MIT）、Vite（MIT）、Lucide React（ISC）、Zod（MIT）、Mermaid（MIT）及 KaTeX（MIT）；实际版本以 `package-lock.json` 为准。Mermaid 通过严格模式渲染本地源码，并在进入图解模块时按需加载。
- 组件画布使用 dnd-kit（MIT，@dnd-kit/core 6.3.1、sortable 10.0.0、utilities 3.2.2）提供鼠标、触控与键盘排序，源代码：https://github.com/clauderic/dnd-kit 。Markdown 分块与画布界面为本项目实现，未接入 Tiptap。
- SQLite 由 Node.js 的 `node:sqlite` 提供，数据库文件仅在本机数据目录中生成。
- draw.io 当前仅支持用户自己的源文件上传与下载，尚未嵌入上游编辑器或复制其代码。Tiptap 为后续块编辑器候选，当前没有接入；本版本拖拽使用 dnd-kit 实现。

- Astro、Pagefind、KaTeX、Express、Cheerio、Turndown、marked、sanitize-html、Playwright 等依赖的许可详见各 npm 包及安装后的 LICENSE 文件。
- Fuwari：博客功能参考（Astro、文章目录、主题、静态搜索），未复制其界面代码。仓库：https://github.com/saicaca/fuwari
- Wechatsync：可选外部分发集成。通过其网页 SDK 的 `window.syncPost` 接口转交用户明确选择的文章。仓库：https://github.com/wechatsync/Wechatsync
- article-syncjs：用户点击确认后，在独立本地端口的交付页面中从上游 CDN 加载，不在创作台会话所在页面加载。SDK 路径与接口来自上游 README：https://github.com/wechatsync/article-syncjs

Wechatsync 的部分文档较旧，平台兼容性需要本机验证。没有把网页接口调用当成远端已发布的证明。其许可证信息需要针对具体代码核对；当前未复制其适配器源代码。

山水 SVG 插画、版式和工作台页面为本项目创建。工作台使用本地可用的中文衬线与无衬线字体栈，并配置宋体等系统回退，不从 Google Fonts 加载在线字体。PDF 内部字体由文件自身及 PDF.js 本地标准字体处理。
