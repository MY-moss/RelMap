# 验证与升级说明

仓库根目录的 `.github/workflows/ci.yml` 是 GitHub Actions 入口。应用源码、锁文件及下列命令均在 `relmap/`。Node.js 24；从干净检出开始：

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm rebuild better-sqlite3
npm run lint
npm run typecheck
npm run test:coverage
npm run build:bundle
```

第一步仅用于无桌面的验证：不运行依赖安装脚本，也不安装 Electron 可执行程序。需要实际启动开发桌面时使用正常的 `npm ci`。构建产物为 `dist/index.html`、`dist-electron/main.mjs` 和 `dist-electron/preload.mjs`。生成这些文件不等同于安装包验证，也不证明各平台的原生数据库、桌面钥匙串、托盘或升级功能已测试。

- OAuth：测试调用应用实际读写函数与临时目录，只以模拟系统钥匙串替代 Electron。覆盖正常保存、删除、同库保留、钥匙串锁定、未知 Linux 后端、不可读和历史明文文件。不读取真实用户凭据，也不发起线上授权。旧版用户参见[安全设置](../guide/security.md)。
- BYOK：新密钥用系统钥匙串，兼容旧版受钥匙串保护的随机主密钥。测试实际配置和聊天 IPC；旧值无法读取时检查配置原样保留，且网络调用次数为零。
- 错误上报：主进程、渲染进程和隐私面板以同一个配置字段的一致布尔值为准。配置缺失、错误、未授权或无 DSN 都不会启用上报。改动开关后重启。首次“匿名使用数据”弹窗不代表同意上报错误。
- 数据库：CI 只给锁定的 SQLite 驱动执行重建。用崭新的临时 userData 和真实驱动，测试 schema 迁移、重复迁移、Drizzle 连接与联系人增删改查，关闭后重新打开验证数据保留。使用的驱动仍是 multiple-ciphers 分支，通过 npm alias 暴露 Drizzle 需要的模块名。
- 分组：使用合成数据库行调用产品实际公开的社区查询入口，检查空图、零权重、显示阈值、独立群组以及读取错误。此测试不涵盖原生 SQLite 驱动。
- 覆盖率：查看本次运行中的 `All files` 行，范围在 `tests/vitest.config.ts`。历史覆盖率报告记录的是当时的代码、不是当前或整机覆盖率。

尚需单独验证：全新 Windows 用户配置的启动与常用流程，真实系统钥匙串锁定与恢复，安装/卸载和升级。OAuth 和 BYOK 回归不代表整套应用或第三方插件已经全面安全审计。

## 本轮可复核结果

2026-12-27，临时 Linux 工作区，Node 24.24.0 / npm 11.21.3：锁文件安装成功；lint 无警告，前端和 Electron 类型检查通过；14 个测试文件、145 项测试通过。V8 统计范围内行覆盖率 5.48%、分支 4.08%，OAuth 凭据管理器行覆盖率 96.77%，BYOK 密钥存储模块行覆盖率 100%；该覆盖率不含全仓库所有模块。三个 bundle 入口均存在且非空。没有运行安装包、Windows GUI 或真实第三方 OAuth 授权。

仓库根目录历史快照和 2026-07-15 的覆盖率报告保留原日期，不能代替本轮运行结果。不同 Node 版本、平台、代码提交和覆盖文件范围会使这些数字变化。
