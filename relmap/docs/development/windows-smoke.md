# Windows 桌面回归

在一次性 Windows x64 用户环境（Node 24，允许下载锁定版本的 Electron）运行：

```powershell
npm ci --ignore-scripts --no-audit --no-fund
npm rebuild better-sqlite3
npm test
npm rebuild electron
npm run build:bundle
npm run native:electron
npm exec -- electron-builder --win portable --x64 --publish never
npm run smoke:windows
```

先用 Node ABI 执行单元和真实 SQLite 测试，再按锁文件中的 Electron ABI 重建数据库模块；本地若要重新运行单元测试，先执行 `npm rebuild better-sqlite3`。Windows 工作流不发布 Release、不签名，也不使用任何服务商账号。

冒烟测试启动 portable 包内部同一份 `win-unpacked/RelMap.exe`，检查 React 页面挂载和 preload 桥，使用联系人 IPC 写入虚构记录，通过配置 IPC 保存禁用的测试供应商密钥。重启后检查联系人与 Windows safeStorage 的系统往返。只使用独立临时目录。portable 自解压外壳、SmartScreen、签名、安装/卸载、macOS/Linux 钥匙串和真实服务商联网应单独验收；标准 Windows 产物是 portable，并非安装程序。

覆盖率表涵盖前端及选定的凭据、数据库连接、联系人、群组和标签模块；不是整仓覆盖率，不表示 GUI 人工验收或外部安全审计。
