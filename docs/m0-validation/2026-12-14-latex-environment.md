# M0 LaTeX 隔离编译环境证据（任务 7）

日期：2026-12-15（执行日）。依据：`docs/superpowers/plans/2026-12-14-editor-m0-validation.md` 任务 7 与 `docs/superpowers/specs/2026-11-21-editor-upgrade-proposal.md` §6。机器原始输出位于被忽略的 `test-results/m0/`（`latex-build.log`、`latex-fclist.log`、`latex-20261215-163937/`）。

## 1. 环境与镜像构建摘要

- 宿主：Windows（砚山），Docker Desktop；`docker version`：client=29.6.2 server=29.6.2。
- Registry mirror：`docker info` 显示 `RegistryConfig.Mirrors` 为空（未配置镜像加速），但基础镜像 `texlive/texlive:latest`（9.27GB，`sha256:4817e449593b3a0ae547200910a337721633926d5dbcd3116ec718e3be1f988d`）已存在于本地，构建无需拉取。
- 构建命令：`docker build -t m0-texlive-cjk scripts/m0/latex-samples`（镜像构建属环境准备阶段，允许联网）。
- Dockerfile 内容：`FROM texlive/texlive:latest` + `apt-get install -y --no-install-recommends fonts-noto-cjk`（安装 `fonts-noto-cjk 1:20240730+repack1-1`，56.7 MB，下载速率约 4740 kB/s）。
- 结果：构建退出码 0，总耗时约 52 秒（基础层全部命中本地缓存）。
- 产出镜像：`m0-texlive-cjk:latest`，`id=sha256:b28add1406ab7c13be7aedde89b163e621fa3bdcfdff65c003de3d3b23ddd5a4`，大小 2893685812 字节（约 2.89GB）。

## 2. 中文字体核对（`fc-list :lang=zh`）

在 `m0-texlive-cjk` 内运行 `fc-list :lang=zh`，关键条目：

```text
/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc: Noto Serif CJK SC:style=Regular
/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc: Noto Serif CJK SC:style=Bold
/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc: Noto Sans CJK SC:style=Regular
/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc: Noto Sans CJK SC:style=Bold
```

另含 FandolSong/FandolHei/FandolKai/FandolFang、AR PL、LXGW 等 CJK 字体。`chinese/main.tex` 的 `\setCJKmainfont{Noto Serif CJK SC}` / `\setCJKsansfont{Noto Sans CJK SC}` 与镜像实际字体族名一致，**无需调整样例**（计划允许的唯一样例改动未触发）。完整输出：`test-results/m0/latex-fclist.log`。

## 3. 隔离编译运行结果

运行目录：`test-results/m0/latex-20261215-163937/`（由 `scripts/m0/latex-samples` 完整复制，含金丝雀 `.latexmkrc`）。两条命令均为：

```powershell
docker run --rm --network none --memory 2g --cpus 2 --pids-limit 256 -v "${run}:/work" -w /work/<sample> m0-texlive-cjk latexmk -norc -xelatex -interaction=nonstopmode main.tex
```

### 3.1 英文样例

- 退出码：**0**（`Latexmk: All targets (main.pdf) are up-to-date`）。
- PDF：`test-results/m0/latex-20261215-163937/english/main.pdf`，**15371 字节**，文件头 `%PDF-` 有效。
- 参考文献工具：**bibtex**（latexmk 输出 `Latexmk: Using bibtex to make bibliography file(s)`；`main.blg` 显示 `This is BibTeX, Version 0.99e (TeX Live 2026)`，`warning$ -- 0`，无警告）。未使用 biber。
- 日志警告/错误摘录：首轮 `LaTeX Warning: Citation 'yanshan2026' on page 1 undefined`（bibtex 前正常现象）；bibtex 生成 `main.bbl` 并重跑后，最终 `main.log` 无 Warning/Error，输出 `Output written on main.xdv (1 page, 3856 bytes)` → xdvipdfmx 转 `main.pdf`。完整日志：`test-results/m0/latex-20261215-163937/english/main.log`、`english-latexmk.log`。

### 3.2 中文样例

- 退出码：**0**（`Latexmk: All targets (main.pdf) are up-to-date`）。
- PDF：`test-results/m0/latex-20261215-163937/chinese/main.pdf`，**21679 字节**，文件头 `%PDF-` 有效。
- 参考文献工具：**bibtex**（同英文样例，`main.blg` 无警告）。
- 日志警告/错误摘录：仅一条 fontspec Info —— `Could not resolve font "Noto Serif CJK SC/I" (it probably doesn't exist)`（Noto CJK 无斜体字形，属预期提示，非错误）；随后 `Font family 'NotoSerifCJKSC(0)' created for font 'Noto Serif CJK SC' with options [Script={CJK}]`，字体解析成功；无 Error，输出 `Output written on main.xdv (1 page, 3384 bytes)`。完整日志：`test-results/m0/latex-20261215-163937/chinese/main.log`、`chinese-latexmk.log`。

## 4. 金丝雀判定

`chinese/.latexmkrc` 内容为 `$xelatex = 'exit 1;';`（若被读取则编译必然失败）。两次运行 latexmk 开头均输出：

```text
Rc files read (in order):
  NONE
```

即 `-norc` 生效、金丝雀被忽略；中文样例编译成功同时证明金丝雀未被读取。**判定：通过。**

## 5. 隔离标志逐项核对（提案 §6）

| 标志 | 期望 | 实际 | 结论 |
| --- | --- | --- | --- |
| `--network none` | 编译运行无网络 | 两条 `docker run` 均带 `--network none` | ✅ |
| `--memory 2g` | 内存限制 | 两条均带 | ✅ |
| `--cpus 2` | CPU 限制 | 两条均带 | ✅ |
| `--pids-limit 256` | 进程数限制 | 两条均带 | ✅ |
| 仅挂载任务目录 | 不暴露项目外路径 | `-v "${run}:/work"`，绝对路径仅挂载 `latex-20261215-163937/` 样例目录 | ✅ |
| `-norc` | 禁止读取项目/用户 latexmk 配置 | `Rc files read: NONE`（金丝雀未被读取） | ✅ |
| 无 shell-escape | latexmk 默认关闭 | 未传 `-shell-escape`；日志 `restricted \write18 enabled`（受限模式，shell escape 未启用） | ✅ |

## 6. 缺口与修复路径

不适用。Docker daemon 可用（29.6.2）、镜像构建成功、中英文样例均隔离编译成功，无需处置（计划步骤 4 未触发）。M0 退出条件「中英文论文均能编译」判定为**通过**（依据本文件第 3 节）。