# 前端联调入口

后端完整接口见[frontend-api.md](frontend-api.md)，机器可读定义见[OpenAPI](frontend-api.openapi.json)。成员5按[三端联调交接](MEMBER5-HANDOFF.md)执行，成员4负责全部后端代码和问题修复。

默认API地址http://localhost:8080/api，默认允许前端http://localhost:5173。钱包交易由前端发起，后端自动核验和同步。先检查/config/network及/chain/sync-status，再开始页面联调。
