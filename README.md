# CloudShell

基于 Web 的持久化终端系统。通过浏览器访问服务器终端，支持会话保持——关闭标签页或网络中断后，后台 Shell 进程继续运行，重新打开后可无缝恢复。

## 功能特性

- **会话持久化**：断线后 PTY 进程在后台保活 240 分钟，重连后继续上次会话
- **卡片仪表盘**：以卡片形式展示所有终端会话，实时显示连接状态、当前目录、最后输出
- **多会话管理**：同时管理多个独立终端会话，每个会话独立隔离
- **密码认证**：JWT 认证保护，token 有效期 24 小时
- **自适应尺寸**：终端窗口随浏览器大小自动调整

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 19, Vite, xterm.js, socket.io-client, Tailwind CSS |
| 后端 | Node.js, Express, socket.io, node-pty, jsonwebtoken |

## 快速启动

### 前置要求

- Node.js 18+
- 支持 node-pty 编译的环境（需要 Python、make、C++ 编译工具）

### 开发模式

```bash
# 1. 复制环境变量文件并填写
cp .env.example .env
# 编辑 .env，设置 ACCESS_PASSWORD 和 JWT_SECRET

# 2. 安装后端依赖
cd backend && npm install

# 3. 安装前端依赖
cd ../frontend && npm install

# 4. 启动后端（新终端）
cd backend && node src/index.js

# 5. 启动前端开发服务器（新终端）
cd frontend && npm run dev
```

访问 http://localhost:5173

### 生产部署

```bash
# 1. 构建前端
cd frontend && npm run build

# 2. 启动后端（自动 serve 前端静态文件）
cd ../backend && node src/index.js
```

访问 http://localhost:3001（或 `.env` 中配置的端口）

### 使用 PM2 持久运行

```bash
npm install -g pm2

# 在项目根目录
pm2 start backend/src/index.js --name cloudshell

# 开机自启
pm2 save
pm2 startup
```

### 使用 systemd 部署

创建 `/etc/systemd/system/cloudshell.service`：

```ini
[Unit]
Description=CloudShell
After=network.target

[Service]
Type=simple
User=your-user
WorkingDirectory=/path/to/cloudshell
ExecStart=/usr/bin/node backend/src/index.js
EnvironmentFile=/path/to/cloudshell/.env
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```bash
systemctl enable cloudshell
systemctl start cloudshell
```

### 反向代理（Nginx）

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

## 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `ACCESS_PASSWORD` | 登录密码 | 必填 |
| `JWT_SECRET` | JWT 签名密钥 | 必填，建议随机生成 |
| `PORT` | 后端监听端口 | `3001` |
| `SESSION_TIMEOUT_MINUTES` | 无连接会话保活时长（分钟） | `240` |

生成安全的 JWT_SECRET：
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 项目结构

```
cloudshell/
├── backend/
│   └── src/
│       ├── index.js           # 服务器入口
│       ├── auth.js            # JWT 认证
│       ├── sessionManager.js  # PTY 会话生命周期
│       └── terminalHandler.js # Socket 事件处理
├── frontend/
│   └── src/
│       ├── pages/
│       │   ├── Login.jsx      # 登录页
│       │   └── Terminal.jsx   # 卡片仪表盘 + 终端视图
│       └── components/
│           ├── SessionCard.jsx   # 会话卡片
│           └── TerminalPane.jsx  # xterm.js 终端
├── .env.example
└── .env               # 本地配置（不提交）
```
