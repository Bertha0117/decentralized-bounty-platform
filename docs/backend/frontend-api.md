# 前后端接口文档 v0.4

本文供前端与成员4对齐开发，配套 `frontend-api.openapi.json` 可导入支持 OpenAPI 3.0 的接口工具。

**成员4接口已实现，版本为0.4.0。** 代码位于backend目录。默认端口8080，登录挑战5分钟，JWT两小时，单文件10MiB。具体测试结果见TEST-REPORT.md。

默认读取随工程附带的Sepolia部署清单，chainId为11155111，部署起始区块为12410237。Sepolia交接清单源自合约提交5b28d12。

本版提供按确认区块读取taskByMetadata及getTask的适配器。任务详情会尝试刷新链上投影，无法连接RPC时保留缓存及lastSyncedBlock。编辑草稿、保存成果和证据、读取双方私有快照等需要可信链上判断的操作在RPC故障时返回503。

全部后端由成员4实现，成员5负责三端联调。收据核验、确认数、事件补扫、重组恢复、AMM/质押/DAO查询和统计均已实现。交易状态由真实交易及收据核验决定，只读刷新任务状态不等于任意登记的txHash成功。

## 1. 谁调用什么

| 事项 | 调用路径 | 负责方 |
| --- | --- | --- |
| 钱包登录、个人资料、任务文本、附件、成果说明、证据 | Vue → Spring Boot → MySQL/文件存储 | 成员4 |
| 发交易、支付Gas、代币授权、任务领取、验收、争议 | Vue → MetaMask → 合约 | 前端与合约成员 |
| 交易核验、事件监听、确认数、重组恢复、链上状态同步 | 合约 → Web3j → MySQL | 成员4实现，成员5联调 |
| AMM、Staking、DAO历史与统计 | Vue → 后端查询，实时值读合约 | 成员4实现，成员5联调 |

成员4提供 JWT 只用于链下接口认证。链上交易由用户钱包签名。后台不接收钱包私钥。

## 2. 通用约定

- 建议 Base URL 为 `http://localhost:8080/api`。跨电脑联调时换成后端电脑可访问的地址，前端来源加入后端 CORS 允许列表。
- JSON 请求使用 `Content-Type: application/json`。文件上传使用 `multipart/form-data`，由浏览器生成 boundary。
- 登录接口除外，需要认证的请求带 `Authorization: Bearer <accessToken>`。
- JSON 中金额、链上 ID、区块号、chainId 均为十进制字符串。mUSDC 是 6 位精度，100 mUSDC 传 `"100000000"`。BOUNTY 是 18 位精度。
- `deadline`、`reviewEndsAt` 使用 Unix 秒。`createdAt`、`updatedAt`、`expiresAt` 使用 UTC ISO 8601 时间字符串。
- `taskId` 路径参数均指 MySQL 任务的 `id`。调用合约时使用返回的 `chainTaskId`，禁止互换。
- 地址用 `0x` 加40位十六进制表示，摘要和交易哈希用 `0x` 加64位十六进制表示。
- 列表页码从1开始，默认20条，上限100条，默认创建时间降序并以 ID 降序作为稳定排序条件。
- `null` 表示还没有对应链上值。草稿的 `chainTaskId`、`chainStatus`、`worker` 等可为空。
- 错误使用真实 HTTP 状态码，并返回稳定业务码。HTTP 2xx仍须按本接口的同步状态决定界面文案。

成功响应的形状如下，`data` 类型随接口变化。

```json
{"code":"OK","message":"success","data":{},"requestId":"req-example"}
```

错误响应的形状如下。

```json
{"code":"TASK_NOT_EDITABLE","message":"该任务已进入发布流程，无法修改草稿","data":null,"requestId":"req-example"}
```

| HTTP | 业务码示例 | 前端处理 |
| --- | --- | --- |
| 400 | VALIDATION_ERROR、INVALID_SIGNATURE、CHALLENGE_EXPIRED、CHALLENGE_USED、CHAIN_MISMATCH | 展示原因，登录挑战失效时重新申请 |
| 401 | UNAUTHORIZED、TOKEN_EXPIRED | 清理会话并重新登录 |
| 403 | FORBIDDEN | 禁止当前操作 |
| 404 | TASK_NOT_FOUND、FILE_NOT_FOUND | 显示记录不存在 |
| 409 | VERSION_CONFLICT、TASK_NOT_EDITABLE、STATE_CONFLICT、TX_CONFLICT | 刷新记录后重新判断操作 |
| 413 / 415 | FILE_TOO_LARGE / FILE_TYPE_NOT_ALLOWED | 提示文件限制 |
| 503 | CONFIG_NOT_READY、CHAIN_UNAVAILABLE | 展示服务暂不可用，保留用户输入 |

## 3. 接口清单

| 方法 | 路径（省略/api） | 功能 | 登录与权限 | 负责人 |
| --- | --- | --- | --- | --- |
| GET | `/config/network` | 获取当前部署配置 | 公开 | 成员4 |
| POST | `/auth/challenge` | 申请钱包登录消息 | 公开 | 成员4 |
| POST | `/auth/login` | 钱包签名登录 | 公开 | 成员4 |
| GET | `/user/profile` | 获取我的资料 | 需要JWT及业务权限 | 成员4 |
| PATCH | `/user/profile` | 修改我的资料 | 需要JWT及业务权限 | 成员4 |
| POST | `/files` | 上传文件 | 需要JWT及业务权限 | 成员4 |
| GET | `/files/{fileId}/content` | 读取有权限的文件 | 需要JWT及业务权限 | 成员4 |
| POST | `/tasks` | 创建任务草稿 | 需要JWT及业务权限 | 成员4 |
| GET | `/tasks` | 分页查询任务 | PUBLIC公开，MINE登录 | 成员4 |
| GET | `/tasks/{taskId}` | 获取任务详情 | 已发布公开，草稿本人 | 成员4 |
| PUT | `/tasks/{taskId}` | 更新本人任务草稿 | 需要JWT及业务权限 | 成员4 |
| POST | `/tasks/{taskId}/submissions` | 保存不可变成果快照 | 需要JWT及业务权限 | 成员4 |
| GET | `/tasks/{taskId}/submissions` | 读取任务成果快照 | 需要JWT及业务权限 | 成员4 |
| POST | `/tasks/{taskId}/disputes` | 保存不可变争议证据快照 | 需要JWT及业务权限 | 成员4 |
| GET | `/tasks/{taskId}/disputes` | 读取任务争议证据快照 | 需要JWT及业务权限 | 成员4 |
| POST | `/tasks/{taskId}/transactions` | 登记任务交易等待核验 | 需要JWT及业务权限 | 成员4 |
| GET | `/tasks/{taskId}/transactions/{txHash}` | 查询任务交易确认进度 | 需要JWT及业务权限 | 成员4 |


公开任务详情可以不登录读取，草稿只有作者可以读取。列表的 `scope=MINE` 需要登录。

## 4. 钱包登录与用户资料

先 `POST /auth/challenge`。

```json
{"walletAddress":"0x1111111111111111111111111111111111111111","chainId":"11155111"}
```

`data` 返回 `challengeId`、`message`、`expiresAt`。后端按 SIWE 生成消息，绑定钱包、当前链、允许的前端域名和 URI，包含随机 nonce、签发时间和到期时间。挑战建议5分钟有效，只能消费一次。地址示例仅用于展示格式。

前端原样签名返回的 `message`，不拼接、不trim、不改变换行。

```javascript
const signature = await signer.signMessage(challenge.message)
// POST /auth/login
const payload = { challengeId: challenge.challengeId, signature }
```

登录成功的 `data` 为 `{accessToken, tokenType:"Bearer", expiresIn:7200, user}`。JWT建议2小时有效，本版到期重新登录。后端恢复签名地址并核验保存的完整挑战，原子消费后创建或更新用户。当前范围为 MetaMask 普通EOA钱包，智能合约钱包验证另行扩展。

`GET /user/profile` 返回 `id`、`walletAddress`、`nickname`、`avatarFileId`、`bio`、`createdAt`。`PATCH /user/profile` 可传 `nickname`、`avatarFileId`、`bio` 中至少一项，`avatarFileId:null` 清空头像。昵称1至32字，简介最多500字。钱包地址从 JWT 取得。

## 5. 当前部署与文件

`GET /config/network` 返回当前 `networkKey`、`chainId`、`networkName`、`deploymentBlock`、`confirmationsRequired`、`contracts:[{name,address}]`、`tokens:[{address,symbol,decimals}]`。

已提供的Sepolia原始部署清单来自 `D:\Sepolia合约交接\Sepolia合约交接\platform.json`，后端默认读取其副本 `src/main/resources/deployments/sepolia/platform.json`，读取 `contracts.<名称>.address` 和 `contracts.<名称>.abi`。链ID为 `11155111`，部署起始区块为 `12410237`。前端和后端使用同一份清单，RPC通过环境变量配置。清单本身未包含rpcUrl。交接README中的公共RPC示例为 `https://ethereum-sepolia-rpc.publicnode.com`，可用性应在实际接入时检查。

| 合约 | Sepolia地址 |
| --- | --- |
| MockUSDC | `0x87C4dB2c9e34a7bc1b786d14202139c5A5B5d198` |
| BountyToken | `0x1DF1321C20F26254ee48F2bBd82A542b7019A90C` |
| BountyGovernor | `0xa8E29D268fC5573141ef3aFB337Dc5dFFB394f14` |
| BountyEscrow | `0x82Db6a88ccC5AA61Bb8fC2C17954cd23b4226c7e` |
| AMMFactory | `0xBd971358e24ECEc15CfD3eA9DdBeE6665eec3c11` |
| AMMPair | `0x501C7990a03DfB154fbb3681E6Aa41f68A82d6fC` |
| AMMRouter | `0xaD5Ac671EABA8Fbb1Cf3Aa434aBdB25B2f587a88` |
| Staking | `0x208c5EFBc249Ca38Ed960Ac2eFe8Ea87cbA1912f` |
| WETH | `0x1389AccA95A3DcE39253ADAb8758054A95aEdFa0` |

配置接口应把清单的数值deploymentBlock转换为接口约定的十进制字符串，并补充networkKey、tokens精度和confirmationsRequired等接口字段。networkKey可基于链ID、托管地址及部署交易标识构造，保持同一部署稳定。

交接包的独立ABI文件与已核对仓库中的ABI一致。独立文件使用constant/payable等较早格式，platform.json内ABI包含stateMutability及internalType。已核对两者的输入输出、事件和错误签名一致。前端优先使用platform.json内ABI，成员5生成Web3j包装类时选择其工具支持的格式。

交接包smoke-test.json列出12笔业务验证交易，README记录正常支付及DAO仲裁分账。它们作为接入时待复核的样例，不代表本次已重新查询链上成功结果。已有链上任务可能没有当前MySQL元数据，补扫事件时应记录为待关联数据，保留真实chainTaskId，不能假定数据库从任务1重新开始，也不能编造任务描述。

本地开发仍可使用独立Hardhat配置，chainId为31337。其RPC `http://127.0.0.1:8545` 仅访问本机。部署清单、数据库networkKey及钱包网络与Sepolia分别配置。本地链重置后重新部署并生成新的networkKey，避免混入旧记录。Sepolia联调使用交接地址，无需为后端开发重新部署这套合约。

`POST /files` 的 form字段叫 `file`，一次一个文件，建议上限10MiB，允许PNG/JPEG/PDF/TXT/ZIP。后端验证类型和归属，生成存储文件名，返回 `{id,originalName,contentType,sizeBytes,sha256,createdAt}`。`sha256` 为文件原始字节摘要。使用文件 ID 关联业务，读取内容使用 `GET /files/{fileId}/content` 并携带登录信息，可由前端请求Blob后展示或下载。

未关联的文件仅上传者可读。任务发布后任务附件按任务可见性开放，成果和证据本版仅任务双方可读。若DAO页面需要向投票人公开证据，应由团队补充脱敏公开稿及权限规则。

## 6. 任务草稿、列表和详情

创建草稿请求如下。所有字段必填，附件可以传空数组。

```json
{
  "chainId":"11155111",
  "escrowAddress":"0x82Db6a88ccC5AA61Bb8fC2C17954cd23b4226c7e",
  "title":"开发投票页面",
  "description":"实现钱包连接与投票交互",
  "category":"DEVELOPMENT",
  "bountyAmount":"100000000",
  "deadline":1800000000,
  "acceptanceCriteria":"提交源码、运行说明与演示截图",
  "attachmentIds":[]
}
```

此请求中的托管地址来自Sepolia交接清单。截止时间示例需替换为当前链上的未来时间。标题1至100字，说明1至20000字，验收标准1至10000字，最多10个附件。分类固定为 `DEVELOPMENT / DESIGN / WRITING / OTHER`。

成员4生成唯一、随机、非零 `bytes32 metadataId`，建议在当前部署内也保持唯一。数据库对 `(networkKey, escrowAddress, publisher, metadataId)` 建唯一约束。发布者由 JWT确定，合约仅要求同一发布者不重复使用metadataId。

创建返回完整 Task 对象，其字段以配套 OpenAPI 的 `Task` schema为准。关键字段如下。

| 字段 | 含义 |
| --- | --- |
| id | 链下记录ID，HTTP接口使用 |
| metadataId | 传入合约createTask的草稿标识 |
| chainTaskId | 确认事件后填入，传给合约getTask等方法 |
| publisher / worker | 发布者及领取者地址，worker初始为空 |
| bountyAmount | mUSDC最小单位字符串 |
| recordStatus | DRAFT或PUBLISHED，链下记录阶段 |
| chainStatus | 原始合约状态名，未发布时为空 |
| syncStatus | UNSYNCED、PENDING、CONFIRMED、FAILED、REORGED |
| reviewEndsAt | 成果提交后由链上读取的审核截止秒数 |
| version | 草稿乐观锁版本 |
| lastSyncedBlock | 最新同步区块号，未同步为空 |

`PUT /tasks/{taskId}` 完整替换可编辑字段，传创建请求中除 `chainId`、`escrowAddress` 外的所有字段，并传 `version`。成功后版本加1。只有本人、无待确认发布交易、从未确认发布的草稿可修改。前端在申请钱包发布交易前停止编辑，并在获得txHash后立即登记。后端登记CREATE时冻结该版本，若链上事件先到也必须立即冻结并关联。不能仅因前端超时而解除冻结，应由后端核验交易和链上关联结果后处理失败重试。`metadataId` 本身是关联标识，不是任务描述的内容哈希。

`GET /tasks` 可传 `page`、`pageSize`、`keyword`、`category`、`chainStatus`、`publisher`、`worker`、`scope`、`recordStatus`。默认 `scope=PUBLIC`，只列当前部署已确认发布的任务。`scope=MINE` 展示本人发布或领取记录并可含本人草稿。响应 `data` 为 `{items,page,pageSize,total}`。列表状态是缓存快照，关键操作前前端读取链上 `getTask(chainTaskId)`。

## 7. 发布任务和交易确认

完整发布顺序如下。

1. 登录，上传附件，创建链下草稿，取得 `id` 和 `metadataId`。
2. 前端核对钱包网络、当前部署、余额和任务参数，调用 `MockUSDC.approve(escrowAddress,bountyAmount)` 并等待授权交易成功。
3. 前端调用 `BountyEscrow.createTask(metadataId,bountyAmount,deadline)`。
4. 获得txHash后登记 `POST /tasks/{id}/transactions`，请求 `{"action":"CREATE","txHash":"0x…"}`。
5. 后端核验交易成功、调用目标、链ID、事件和确认数，按 `(networkKey, escrowAddress, publisher, metadataId)` 关联 `TaskCreated`，填入 `chainTaskId`、`chainStatus=Open`，把 `recordStatus` 更新为 `PUBLISHED`。
6. 前端查询 `GET /tasks/{id}/transactions/{txHash}`，显示确认进度，确认后重新读任务详情。

交易登记返回202和 `{id,taskId,action,txHash,status,blockNumber,confirmations,failureReason,createdAt}`，初始通常是 `PENDING`。同一部署内同一hash与同一任务、action、snapshot重复登记返回同一记录，若绑定内容冲突返回409。登记者应为合法调用方，CREATE是发布者、SUBMIT是领取者等。refundExpired合约允许任意人触发，已登录调用者可登记自己的该类交易。

后端会核验交易发送者、目标、解码参数、receipt成功状态及预期事件，不能仅凭前端上传的hash确认业务。SUBMIT必须匹配快照的resultHash，OPEN_DISPUTE必须匹配evidenceHash。RPC不可用时保留当前状态，并通过后台任务继续核验，禁止直接标记成功。

支持action为 `CREATE / CLAIM / SUBMIT / APPROVE / CLAIM_AFTER_REVIEW / CANCEL / REFUND_EXPIRED / OPEN_DISPUTE`。SUBMIT和OPEN_DISPUTE需同时传 `snapshotId`。代币授权交易无需计入此任务业务表。DAO执行由后端监听Governor及Escrow事件同步，不在此接口伪造一笔普通用户的resolveDispute调用。

前端建议每2秒查询确认进度，超过60秒仍未确认则提示仍在等待，并允许稍后继续查看。钱包拒签或没有txHash时不登记。链上失败返回 `FAILED`，重组返回 `REORGED`，并通过重新扫描恢复。登记接口只是补充线索，后台扫描覆盖用户未登记但已成功的链上交易。

## 8. 成果和争议证据

`POST /tasks/{taskId}/submissions` 接收下列内容。

```json
{"description":"已完成，附运行说明","repositoryUrl":"https://github.com/example/demo","fileIds":[]}
```

仅当前任务领取者，在链上状态Claimed且未截止时保存。后端创建不可变快照，返回 `id`、`taskId`、`author`、原始内容、`fileIds`、`hashAlgorithm`、`canonicalJson`、`resultHash`、`confirmationStatus`、`txHash`、`createdAt`。`repositoryUrl`可省略。

前端把返回的 `resultHash` 原样传入 `submitWork(chainTaskId,resultHash)`，再登记 `{"action":"SUBMIT","txHash":"0x…","snapshotId":"成果记录ID"}`。保存成功但尚未上链时，快照是 `OFFCHAIN_ONLY`，任务保持原链上状态。确认WorkSubmitted后快照更新为CONFIRMED，并读取合约给出的reviewEndsAt。允许重建新快照，历史快照不覆盖，只有链上摘要匹配的一份成为当前已提交成果。

`POST /tasks/{taskId}/disputes` 接收 `{"reason":"成果未满足验收项第二条","fileIds":[]}`，仅任务双方在Submitted且审核结束前使用。返回相同结构的证据快照，摘要字段名为 `evidenceHash`。前端调用 `openDispute(chainTaskId,evidenceHash)`，再登记 `OPEN_DISPUTE` 和证据 `snapshotId`。确认DisputeOpened后才展示已进入争议。

GET对应路径分别返回成果和证据数组，按创建时间倒序，只有任务双方可读。双方身份来自JWT，领取者身份来自已核验的合约数据。访问外部仓库链接仅展示给用户，后端不自动抓取链接内容。

本稿约定 `resultHash` 和 `evidenceHash` 使用SHA-256。合约只检查非零bytes32，没有指定具体摘要算法。后端保存一份固定的规范JSON字符串，前端无需自行重算。规范键顺序为 `schemaVersion`、`networkKey`、`taskId`、`author`、`kind`、`text`、`repositoryUrl`、`files`，文件清单项为 `{fileId,sha256}`，文件按fileId排序，键使用固定顺序，紧凑JSON、UTF-8编码。无可选URL时统一使用null，文本保存后不再归一化或trim。最终 `0x + SHA256(UTF8(canonicalJson))` 作为摘要。后端保存原始canonicalJson以便复核，禁止临时从已变化的数据库资料重建摘要。

## 9. 按实际合约展示任务状态与按钮

| 合约枚举值 | 状态 | 界面含义 |
| --- | --- | --- |
| 0 | Missing | 不存在，getTask未知ID返回此值 |
| 1 | Open | 待领取 |
| 2 | Claimed | 已领取，待提交 |
| 3 | Submitted | 已提交，待审核 |
| 4 | Disputed | 争议中，资金冻结 |
| 5 | Completed | 已支付领取者 |
| 6 | Cancelled | 已取消并退款 |
| 7 | Expired | 已触发过期退款 |
| 8 | Resolved | 已仲裁结算 |

时间经过本身不会把Open或Claimed自动改为Expired，需成功调用refundExpired。Submitted不走过期退款，依据reviewEndsAt处理。

| 前端合约调用 | 合法调用者与条件 | 建议展示按钮 |
| --- | --- | --- |
| claimTask(id) | Open，非发布者，链时间小于deadline | 领取任务 |
| submitWork(id,resultHash) | Claimed，领取者，链时间小于deadline | 提交成果 |
| approveWork(id) | Submitted，发布者。代码未限制必须在审核期内 | 验收通过 |
| claimAfterReview(id) | Submitted，领取者，链时间大于等于reviewEndsAt | 领取到期赏金 |
| cancelTask(id) | Open，发布者。代码未额外限制deadline | 取消并退款 |
| refundExpired(id) | Open或Claimed，任意账户，链时间大于等于deadline | 触发过期退款 |
| openDispute(id,evidenceHash) | Submitted，发布者或领取者，链时间小于reviewEndsAt | 发起争议 |
| resolveDispute(id,workerBps) | 只能由部署配置的Governor地址调用 | 前端走DAO提案和execute流程 |

前端使用最新区块时间判断边界，按钮显示只提供提示，最终以合约执行结果为准。审核期为提交后3天，不从任务deadline开始计算。

## 10. 与成员5的交付边界

成员4负责本工程全部后端、数据库迁移和接口文档。成员5负责前端、后端与Sepolia合约三端联调，具体执行步骤见MEMBER5-HANDOFF.md。

后端默认从部署起始区块12410237补扫，仅将达到确认数的区块写入索引。持久化游标和区块hash，日志去重后原子推进游标。发现重组后保留旧分支审计数据并重建当前投影。历史链上任务没有MySQL业务资料时仅出现在/chain/tasks，offchainTaskId为null，不编造标题、附件或证据。

后端只读合约并核验钱包发出的交易，不保存钱包私钥、不代发交易。成员5需验证授权、金额精度、部署配置、钱包签名、交易登记和页面状态之间的完整流程。

## 11. 前端联调验收

1. 同一部署配置，钱包链ID一致，前后端访问同一网络和同一套合约。Sepolia可以使用不同RPC服务商。
2. 登录成功、挑战过期、重复挑战、错误签名和切换钱包后重新登录都能处理。
3. 上传文件，创建草稿，MetaMask授权和发布，事件关联正确，列表出现Open任务。
4. 第二个账号领取、保存成果、submitWork、发布者验收，领取者mUSDC余额变化正确。
5. Submitted后审核超时领取、Open取消、Open/Claimed过期退款分别验证。
6. 双方均可在审核期发起争议，链上事件确认后变为Disputed，后续由DAO执行结果变为Resolved。
7. 钱包拒签、链上失败、同步延迟、重复登记、旧部署和无权访问文件/草稿不会显示为成功。

## 12. 核对来源

- [仓库目录](https://github.com/Bertha0117/decentralized-bounty-platform/tree/5b28d12bed5cbccc1aaa6bbb7dd0a92f69f15e7b)
- [BountyEscrow源码](https://github.com/Bertha0117/decentralized-bounty-platform/blob/5b28d12bed5cbccc1aaa6bbb7dd0a92f69f15e7b/contracts/src/BountyEscrow.sol)
- [核心赏金托管接口](https://github.com/Bertha0117/decentralized-bounty-platform/blob/5b28d12bed5cbccc1aaa6bbb7dd0a92f69f15e7b/contracts/docs/核心赏金托管接口.md)
- [本地统一部署与联调](https://github.com/Bertha0117/decentralized-bounty-platform/blob/5b28d12bed5cbccc1aaa6bbb7dd0a92f69f15e7b/contracts/docs/本地统一部署与联调.md)
- [治理与争议结算接口](https://github.com/Bertha0117/decentralized-bounty-platform/blob/5b28d12bed5cbccc1aaa6bbb7dd0a92f69f15e7b/contracts/docs/治理与争议结算接口.md)
- [AMM和Staking交接](https://github.com/Bertha0117/decentralized-bounty-platform/blob/5b28d12bed5cbccc1aaa6bbb7dd0a92f69f15e7b/contracts/docs/合约接口与事件.md)
- [SIWE规范](https://eips.ethereum.org/EIPS/eip-4361)

## 13. 当前实现补充

- GET /health公开返回进程状态和transactionVerification=IMPLEMENTED，不作为RPC健康证明。链同步覆盖范围见/chain/sync-status。
- PATCH头像必须为本人上传的PNG或JPEG，下载使用attachment响应。文件、成果和证据仍按任务参与方权限访问，外部链接不自动抓取。
- scope=MINE仅查询本人发布或领取的业务记录。PUBLIC任务列表仅展示有业务元数据的已发布任务，后台索引和详情只读刷新共享同一投影服务。
- 登记交易返回202，通常初始PENDING。每2秒查询单笔确认接口，后台也会定期核验。暂未找到交易或确认数不足时继续PENDING，不按等待时间伪造失败。
- CONFIRMED必须同时匹配发送者、合约、完整calldata、成功收据、规范区块hash、确认数和预期事件。FAILED表示核验不匹配或交易回退，REORGED表示先前区块已离开规范链。
- 新增历史、统计和提案列表属于索引数据，响应含sync。caughtUp=false时界面显示“正在同步”，空列表不能解读为链上没有记录。
- 旧业务交易DTO的blockNumber、confirmations保留数值或null，createdAt为ISO时间。新增链上查询的uint256、金额和区块号采用十进制字符串，事件blockTime为Unix秒数值。不要把代币金额转换为JavaScript Number计算。

## 14. 完整链上查询接口

全部路径省略/api，均为GET。除注明登录的路径外公开。分页统一page=1、pageSize=20，上限100，返回{items,page,pageSize,total,sync}。

| 路径 | 权限 | 查询参数与用途 |
| --- | --- | --- |
| /chain/sync-status | 公开 | enabled、deploymentBlock、nextBlock、lastSyncedBlock、observedHead、confirmationsRequired、caughtUp、lastSuccessAt、lastError |
| /chain/events | 公开 | 分页，walletAddress、event、contract、txHash、chainTaskId、proposalId筛选规范链事件 |
| /chain/tasks | 公开 | 分页，publisher、worker筛选链上任务，offchainTaskId可能为null |
| /transactions | 登录 | 分页，本人发送或相关收款的已确认平台交易，聚合events；不是钱包全部交易 |
| /transactions/registrations | 登录 | 分页，本人登记的任务交易，status可选PENDING/CONFIRMED/FAILED/REORGED，含blockHash和lastCheckedAt |
| /amm/history | 公开 | 分页，walletAddress及事件筛选，限定Mint/Burn/Swap，不重复统计LP Transfer |
| /amm/pairs | 公开 | 返回当前部署已知池地址数组 |
| /amm/pool | 公开 | pairAddress可选，默认交接池；返回token0/1、reserve0/1、totalSupply、lpDecimals、asOfBlock |
| /amm/quote | 公开 | 必填tokenIn、tokenOut、amountIn，slippageBps默认50，范围0至10000 |
| /staking/history | 登录 | 本人质押事件分页，支持事件筛选 |
| /staking/summary | 登录 | stakedBalance、earned、stakingDuration、availableRewards、totalStaked、aprBps、tokenAddress、decimals、asOfBlock |
| /user/assets | 登录 | walletAddress、nativeBalance、tokens[{address,symbol,decimals,balance}]、asOfBlock |
| /dao/proposals | 公开 | 分页，proposer可选；保留完整targets、values、calldatas、description、descriptionHash |
| /dao/proposals/{id} | 公开 | id为十进制链上proposalId，实时读取state、stateCode、snapshotBlock、deadlineBlock、againstVotes、forVotes、abstainVotes、quorum、asOfBlock |
| /dao/proposals/{id}/votes | 公开 | 规范链投票事件分页 |
| /dao/voting-power | 登录 | delegate、votes、proposalThreshold、meetsCurrentProposalThreshold、asOfBlock |
| /statistics/overview | 公开 | 当前已索引范围的平台统计 |
| /statistics/me | 登录 | 本人发布/领取任务、收入、退款、兑换与提案统计 |
| /statistics/activity | PUBLIC公开，MINE登录 | scope默认PUBLIC，days默认7，范围1至90，UTC逐日数据，缺失日补0 |

本版共37个HTTP操作，含/health。OpenAPI定义所有路径及响应字段。

事件记录形状为{id,chainId,txHash,blockNumber,blockHash,blockTime,logIndex,contract,contractAddress,event,actor,recipient,chainTaskId,proposalId,data}。actor/recipient按事件参与者建立索引，data为ABI事件的具名参数，具体参数以部署清单ABI为准。

AMM报价返回{tokenIn,tokenOut,pairAddress,amountIn,amountOut,slippageBps,minimumAmountOut,asOfBlock}。minimumAmountOut=floor(amountOut*(10000-slippageBps)/10000)，仅为该确认区块的报价，提交钱包前按最新情况重新检查。无池返回400 PAIR_NOT_FOUND，RPC故障返回503。

提案列表cachedState可能为Pending、Active、Executed、Canceled或AwaitingChainRead，投票结束不能单凭缓存推断通过。详情state为Governor真实状态Pending/Active/Canceled/Defeated/Succeeded/Queued/Expired/Executed。snapshot尚未成为历史区块时quorum为null。争议提案可返回dispute={escrowAddress,chainTaskId,workerBps}，无法识别则null。execute必须沿用原始descriptionHash和完整调用数组。

统计金额均为最小单位十进制字符串，赏金/支付/退款为mUSDC的6位精度，swapInputVolume分别统计mUSDC、BOUNTY输入量，不是美元估值。overview字段包括taskCount、taskStatusCounts、publishedTaskCount、claimedTaskCount、lockedBountyAmount、workerPaidAmount、publisherRefundAmount、swapCount、swapInputVolume、proposalCount、sync。个人lockedBountyAmount表示参与任务中仍锁定的总赏金，并非本人可提余额。

activity返回{timezone:"UTC",days,items:[{date,createdTasks,completedTasks,swapCount,stakingOperations,proposalCount,voteCount,workerPaidAmount}],sync}。completedTasks包括正常完成与争议结算，stakingOperations包括Staked/Unstaked/RewardPaid/RewardsFunded，不计代币Transfer。
