# 成员5三端联调交接 v0.4

分工已确认：成员4完成全部后端，成员5负责前端、后端、合约三端联调。本工程已实现交易核验、事件扫描、确认数、重组恢复、历史查询、DAO、AMM、质押与统计。

## 交付文件

- backend/README.md：启动、环境变量、测试方法。
- backend/docs/frontend-api.md：37个HTTP操作、状态和字段约定。
- backend/docs/frontend-api.openapi.json：导入Apifox/Postman等工具。
- backend/src/main/resources/deployments/sepolia/platform.json：9个合约的地址和ABI，chainId=11155111，起始区块12410237。
- backend/docs/TEST-REPORT.md：已执行验证和仍需真实联合验证的范围。

## 环境准备

先在后端所在电脑启动MySQL和backend，访问http://localhost:8080/api/health及/config/network。确认/chain/sync-status中enabled=true、lastError=null，等待caughtUp=true后核对历史数据。首次启动自动执行V1和V2，含Flyway记录共14张表。无需手动导入表结构。

目前服务只用于同机访问。localhost在每台电脑上都指各自电脑。可把前端代码放到后端电脑联调，或成员5在自己电脑准备独立MySQL并启动本仓库后端。异地共享后端的部署和公开访问方案以后另行确定，目前未公开端口。

前端本地默认来源http://localhost:5173。更换前端来源后设置FRONTEND_ORIGINS为实际来源，多个来源逗号分隔，重启后端。前端API基础地址包含/api。JWT签名密钥和MySQL密码仅由后端本机保存，不发送给前端。

## 必须逐项联调

1. 钱包切换Sepolia，前后端使用同一platform.json。钱包地址或部署变化后清除旧JWT并重新登录。challenge返回的message原样signMessage，不重新拼接。登录后只保存accessToken。
2. 发布者上传附件并创建草稿，取得数据库taskId和metadataId。金额使用最小单位字符串，mUSDC为6位、BOUNTY为18位。钱包执行approve后调用createTask，metadataId必须沿用草稿值，得到txHash后立即登记CREATE。
3. 轮询单笔交易确认接口直到CONFIRMED，再读详情取得chainTaskId。数据库taskId用于HTTP路径，chainTaskId用于合约。用户拒签不登记，超时不显示成功，失败查看failureReason。
4. 第二个钱包领取任务并登记CLAIM。保存成果快照取得resultHash，原样传给submitWork并登记SUBMIT，关联snapshotId。确认后检查审核期reviewEndsAt和领取者身份。
5. 发布者approveWork并登记APPROVE，核对Completed和领取者mUSDC余额。另测审核期满领取CLAIM_AFTER_REVIEW、取消CANCEL、过期退款REFUND_EXPIRED。
6. 双方之一保存证据快照，用evidenceHash调用openDispute，登记OPEN_DISPUTE和snapshotId。DAO按照合约交接流程delegate、propose、vote、execute。执行使用原始targets/values/calldatas/descriptionHash；结果由后台同步为Resolved，不伪造普通用户resolveDispute交易。
7. AMM用报价结果设置滑点，钱包approve并执行swap/add/remove liquidity。核对pool、history和资产余额；代币approve不计作任务业务交易。上述交易由事件索引自动发现。
8. 质押approve、stake、unstake和claimReward由钱包执行，核对summary、history和assets。DAO核对提案详情、票数、quorum及状态，投票权来自合约而非代币余额推测。
9. 首页/个人页使用statistics接口，等待sync覆盖到交易区块。历史任务没有链下文字时从chain/tasks展示链上事实，offchainTaskId=null，不创建虚假业务资料。
10. 覆盖钱包拒签、回退交易、重复登记、错误链、RPC断连、无权文件、旧JWT、草稿版本冲突；页面不能把PENDING、REORGED或同步中的空列表当成最终结果。

## 联调记录

每条用例记录钱包地址、数据库taskId、chainTaskId、txHash、区块号、接口requestId、预期与实际状态。可提交截图和脱敏日志。不要提交私钥、数据库密码、JWT签名密钥或仍有效的accessToken。

后端自动化测试已覆盖重组恢复。真实Sepolia测试仅只读，尚未代替以上新交易三端验收；这些由成员5完成并记录。发现接口缺陷回报具体请求、响应、requestId及txHash，由成员4修复后端。
