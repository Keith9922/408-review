# 408 · 考研复习中心

为计算机科学考研（408 + 数学一）做的**图文并茂 HTML PPT 复习站**。

🌐 **在线访问**：<https://408-sigma.vercel.app>

## 涵盖科目

| # | 学科 | 张数 | 主题 |
|---|------|-----|-----|
| 01 | 数据结构 | 15 | Tokyo Night |
| 02 | 操作系统 | 14 | Catppuccin Mocha |
| 03 | 计算机组成原理 | 14 | Blueprint |
| 04 | 计算机网络 | 14 | Aurora |
| 05 | 数学一（高数+线代+概统） | 18 | Minimal White + MathJax |

## 本地预览

```bash
# 任意 HTTP 服务器即可，例如：
python3 -m http.server 8000
# 然后浏览器打开 http://localhost:8000
```

## 站点结构

```
.
├── index.html                # 门户：5 学科卡片 + 三阶段路线图
├── assets/                   # 共用样式 / 字体 / 主题 / 键盘 runtime
│   ├── base.css
│   ├── fonts.css
│   ├── runtime.js
│   ├── animations/
│   └── themes/
├── data-structure/
├── operating-system/
├── computer-organization/
├── computer-network/
└── math/                     # 数学一公式用 MathJax 渲染
```

## 键盘操作

| 键 | 动作 |
|---|---|
| `→` / `Space` / `PgDn` | 下一页 |
| `←` / `PgUp` | 上一页 |
| `Home` / `End` | 跳到第一/最后页 |
| `T` | 切换主题 |
| `S` | 演讲者视图（双窗口） |
| `O` | 缩略图概览 |
| `F` | 全屏 |
| `#/N` | URL hash 深链到第 N 页 |

## 致谢

PPT 框架使用 [html-ppt](https://github.com/lewislulu/html-ppt-skill)；内容整理参考社区开源笔记（[Didnelpsun/Math](https://github.com/Didnelpsun/Math)、[ddy-ddy/cs-408](https://github.com/ddy-ddy/cs-408) 等）。

## 许可

内容仅供个人学习参考使用。
