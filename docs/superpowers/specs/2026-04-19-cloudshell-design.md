# CloudShell 设计文档

**日期：** 2026-04-19  
**项目：** CloudShell — 基于 Web 的持久化终端系统

---

## 概述

一个轻量级 Web 版 Linux 终端管理系统。用户通过浏览器访问，支持会话保持（关闭浏览器或网络中断后，后台 Shell 进程继续存活，重连后可继续操作）。支持密码认证和多标签页。

---

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React + Vite, xterm.js, xterm-addon-fit, socket.io-client, Tailwind CSS |
| 后端 | Node.js + Express, socket.io, node-pty, jsonwebtoken |
| 部署 | 本地服务器，单端口，后端 serve 前端静态文件 |

---

## 项目结构

```
cloudshell/
├── backend/
│   ├── src/
│   │   ├── index.js            # 入口：Express + socket.io 启动，serve 前端静态文件
│   │   ├── auth.js             # 密码认证接口 + JWT 工具函数
│   │   ├── sessionManager.js   # PTY 会话生命周期管理（Map + 计时器）
│   │   └── terminalHandler.js  # socket 事件处理（input/resize/disconnect）
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx             # 路由：登录页 / 终端页（检查 JWT 有效性）
│   │   ├── pages/
│   │   │   ├── Login.jsx       # 密码输入页，成功后存 JWT 到 localStorage
│   │   │   └── Terminal.jsx    # 多标签终端主页
│   │   └── components/
│   │       ├── TabBar.jsx      # 标签栏：新建、切换、关闭标签
│   │       └── TerminalPane.jsx# 单个 xterm.js 实例 + fitAddon
│   └── package.json
├── .env                        # 环境变量（不提交到 git）
└── .env.example                # 环境变量模板
```

---

## 认证设计

- 前端提交密码 → `POST /api/auth`
- 后端对比 `.env` 中的 `ACCESS_PASSWORD`
- 匹配成功 → 返回签名 JWT（有效期 24 小时，secret 来自 `JWT_SECRET`）
- JWT 存入前端 `localStorage`
- 所有 socket 连接握手时携带 JWT，后端验证后才允许建立 PTY
- 未认证或 token 过期的连接立即断开

---

## 会话管理设计

### 数据结构

```js
// sessionManager.js 内存 Map
Map<sessionId, {
  pty,              // node-pty 实例
  lastActive,       // 最后活跃时间戳
  disconnectTimer,  // 断线后的回收计时器
}>
```

### 生命周期流转

```
用户连接（携带 sessionId）
  ├── sessionId 存在且 PTY 存活 → 复用 PTY，清除回收计时器，重新绑定输出流
  └── 无 sessionId 或已过期   → 创建新 PTY，生成新 UUID 作为 sessionId

用户断线（WebSocket 断开）
  └── 解绑 socket 监听器，PTY 继续运行，启动 240 分钟回收计时器

超过 240 分钟无重连
  └── pty.kill()，从 Map 中删除，通知前端（若存在连接）

用户主动关闭标签页
  └── 前端发送 close-session 事件 → 后端立即 kill PTY，清理 Map
```

### 超时配置

- 默认 240 分钟，由 `.env` 中 `SESSION_TIMEOUT_MINUTES` 控制

---

## 前端多标签页设计

- `TabBar` 维护标签列表，每个标签包含 `{ id, sessionId, title }`
- `sessionId` 列表持久化到 `localStorage`，页面刷新后自动恢复
- 新建标签：生成新 sessionId，后端创建新 PTY
- 切换标签：隐藏/显示对应 `TerminalPane`（xterm 实例保持存活，不销毁重建）
- 关闭标签：发送 `close-session` 事件，从 localStorage 移除，销毁 xterm 实例

### 终端自适应

- 监听 `window.resize` → `fitAddon.fit()` → 通过 socket 发送 `{ rows, cols }` → 后端 `pty.resize(rows, cols)`

---

## 数据流

```
用户键盘输入
  → xterm.js onData
  → socket.emit('input', data)
  → 后端 socket.on('input') → pty.write(data)

PTY 输出
  → pty.onData
  → socket.emit('output', data)
  → 前端 socket.on('output') → xterm.write(data)
```

---

## 环境配置

**.env（不提交 git）：**
```
ACCESS_PASSWORD=your_password_here
JWT_SECRET=random_secret_string
PORT=3001
SESSION_TIMEOUT_MINUTES=240
```

**.env.example（提交 git）：**
```
ACCESS_PASSWORD=
JWT_SECRET=
PORT=3001
SESSION_TIMEOUT_MINUTES=240
```

---

## 生产运行

1. 前端 `npm run build` → 生成 `frontend/dist/`
2. 后端 `index.js` serve `frontend/dist/` 静态文件
3. 单一端口（默认 3001）对外暴露

---

## 安全边界

- JWT secret 和访问密码仅从 `.env` 读取
- PTY 以运行 Node.js 的用户身份执行（本地服务器场景）
- 开发模式：Vite 代理 `/api` 和 socket 请求到 `localhost:3001`
- `.env` 加入 `.gitignore`
