# CloudShell 卡片视图设计文档

**日期：** 2026-04-19
**功能：** 终端卡片面板模式（Card Dashboard Mode）

---

## 概述

将现有的全屏标签页终端改造为"卡片仪表盘"模式：默认页面以网格卡片展示所有会话，每张卡片显示实时状态信息；点击卡片后进入全屏交互终端；ESC 或返回按钮回到卡片视图。

---

## 视觉风格

- **主题：** 亮色简洁（非暗黑）
- **背景：** `bg-gray-50`（浅灰白）
- **卡片：** 白色背景 + 细灰边框 + 轻阴影，hover 时边框变蓝、阴影加深
- **字体：** 系统 sans-serif（页面 UI）；monospace 仅用于终端内容（cwd、lastLine）
- **状态指示：** 绿点（已连接）/ 黄点（连接中）/ 灰点（已断开）
- **终端区域：** 保留 xterm.js 黑色背景，符合终端使用习惯

---

## 页面结构

### 卡片视图（默认）

```
┌─────────────────────────────────────────────┐
│  CloudShell                    [+ 新建终端]  │  ← 顶部导航栏（白色）
├─────────────────────────────────────────────┤
│                                             │
│  ┌────────────┐  ┌────────────┐             │
│  │ Terminal 1  │  │ Terminal 2  │  [+ 新建]  │
│  │ ● 已连接    │  │ ○ 已断开    │            │
│  │ ~/projects  │  │ ~/home      │            │
│  │ $ echo hi   │  │ $ ls -la    │            │
│  │ 2分钟前  [×]│  │ 5分钟前  [×]│            │
│  └────────────┘  └────────────┘             │
└─────────────────────────────────────────────┘
```

### 终端视图（点击卡片后）

```
┌─────────────────────────────────────────────┐
│  [←] Terminal 1    ● 已连接    ~/projects   │  ← 顶部状态栏（白色）
├─────────────────────────────────────────────┤
│                                             │
│  [xterm.js 全屏交互终端]                    │
│                                             │
└─────────────────────────────────────────────┘
```

---

## 卡片信息

每张卡片显示：

| 字段 | 来源 | 说明 |
|------|------|------|
| 标题 | 本地状态 | 默认 "Terminal N"，后续可编辑 |
| 状态点 | socket 连接状态 | 绿/黄/灰 |
| cwd | 后端推送 | 当前工作目录，monospace |
| lastLine | 后端推送 | 最近一行非空输出，最多 60 字符，monospace |
| lastActive | 本地计算 | "N 分钟前"，基于 timestamp |
| 关闭按钮 | 前端 | 发送 close-session，销毁 PTY |

---

## 后端变更：`terminalHandler.js`

新增逻辑：

1. **cwd 检测：** 每次 `pty.onData` 时，用正则提取 shell prompt 中的路径（匹配 `~` 或 `/` 开头的路径模式），更新 session 元数据中的 `cwd`。
2. **lastLine 更新：** `pty.onData` 时过滤 ANSI escape 序列，保留最后一行非空文本（最多 60 字符），存入 session 元数据。
3. **状态推送：** 以下时机向当前 socket 发送 `session-status` 事件：
   - `session-ready` 后（初始状态）
   - `pty.onData` 时（节流，最多每秒一次，避免频繁推送）
   - `disconnect` 时（推送 `status: 'disconnected'`，若有其他连接存在则无法推送，忽略）

**新增 socket 事件（后端 → 前端）：**
```js
socket.emit('session-status', {
  sessionId,
  status: 'connected' | 'disconnected',
  cwd: '~/projects',
  lastLine: '$ echo hello',
  lastActive: 1706000000000, // Date.now()
})
```

**session 元数据扩展（sessionManager.js）：**
```js
Map<sessionId, {
  pty,
  lastActive,
  disconnectTimer,
  cwd,        // 新增
  lastLine,   // 新增
}>
```

---

## 前端组件变更

### 删除
- `TabBar.jsx` — 不再需要

### 新增
- `SessionCard.jsx` — 单张卡片 UI，接收 `{ tab, status, onOpen, onClose }` props

### 修改
- `Terminal.jsx` — 重写：
  - 状态：`tabs[]`、`openedTabId`（null 表示卡片视图）、`statuses{}`（sessionId → status 对象）
  - 卡片视图：网格渲染 `SessionCard`
  - 终端视图：渲染顶部状态栏 + `TerminalPane`
- `TerminalPane.jsx` — 移除 `isActive` hide/show 逻辑，改为完全挂载/卸载控制；新增 `onStatusUpdate` 回调向上传递 session-status 数据

### 数据流

```
后端 pty.onData
  → 节流 → socket.emit('session-status', {...})
  → TerminalPane socket.on('session-status')
  → onStatusUpdate(data) 回调
  → Terminal.jsx statuses 状态更新
  → SessionCard 重新渲染（显示最新 cwd/lastLine）
```

---

## 文件变更清单

| 操作 | 文件 |
|------|------|
| 删除 | `frontend/src/components/TabBar.jsx` |
| 新增 | `frontend/src/components/SessionCard.jsx` |
| 修改 | `frontend/src/pages/Terminal.jsx` |
| 修改 | `frontend/src/components/TerminalPane.jsx` |
| 修改 | `backend/src/terminalHandler.js` |
| 修改 | `backend/src/sessionManager.js`（扩展 metadata） |

---

## 交互细节

- **打开终端：** 点击卡片任意区域（除 × 按钮）→ 设置 `openedTabId` → 渲染终端视图
- **返回卡片：** 点击顶部 "←" 按钮 → 清空 `openedTabId` → 回到卡片视图；TerminalPane 卸载（PTY 保持存活）
- **新建：** 顶部 "+ 新建终端" 按钮 → 创建新 tab → 直接打开终端视图
- **关闭（卡片上 ×）：** 发送 `close-session`，从列表移除
- **关闭（终端视图内）：** 顶部关闭按钮，同上，并返回卡片视图
- **刷新恢复：** localStorage 中保存的 sessionId 列表恢复，卡片以"已断开"状态显示，点击后尝试重连

---

## 不变部分

- 后端会话管理逻辑（240 分钟超时、PTY 存活）保持不变
- JWT 认证流程不变
- localStorage 持久化策略不变（key: `cloudshell_tabs`）
