# 大乐透服务端项目

一个基于 `Node.js + TypeScript + Fastify` 的服务端项目，用来抓取并提供超级大乐透开奖号码，默认使用中国体彩网公开接口同步数据，适合后续部署到阿里云 ECS 或容器环境。

## 功能

- 抓取超级大乐透最新一期开奖数据
- 支持按页拉取历史开奖数据并入库
- 使用 `SQLite` 本地持久化，便于单机部署
- 提供 HTTP 查询接口和手动同步接口
- 内置定时任务，默认每天 `21:40` 自动同步一次
- 提供 `Dockerfile`，方便直接容器化部署

## 官方数据源

- 最新一期: [getDigitalDrawInfoV1.qry](https://webapi.sporttery.cn/gateway/lottery/getDigitalDrawInfoV1.qry?param=85,0&isVerify=1)
- 历史开奖: [getHistoryPageListV1.qry](https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry?gameNo=85&provinceId=0&pageSize=30&isVerify=1&pageNo=1)

## 本地启动

```bash
npm install
cp .env.example .env
npm run dev
```

默认监听 `http://127.0.0.1:3000`。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 服务监听地址 |
| `PORT` | `3000` | 服务端口 |
| `TZ` | `Asia/Shanghai` | 定时任务时区 |
| `DB_PATH` | `./data/dlt.sqlite` | SQLite 文件路径 |
| `SYNC_ON_BOOT` | `true` | 启动时是否同步最新一期 |
| `SYNC_HISTORY_ON_BOOT` | `false` | 启动时是否拉取历史分页 |
| `SYNC_CRON` | `40 21 * * *` | 自动同步 cron 表达式 |
| `SYNC_PAGE_SIZE` | `30` | 历史同步每页条数 |
| `SYNC_PAGE_COUNT` | `1` | 历史同步页数 |
| `REQUEST_TIMEOUT_MS` | `10000` | 请求官方接口超时 |
| `SYNC_API_KEY` | 空 | 如果设置，`POST` 同步接口需要 `x-api-key` |
| `USER_AGENT` | `daletou-service/1.0` | 请求官方接口时的 UA |

## API

### `GET /health`

健康检查。

### `GET /api/v1/dlt/latest`

返回最新一期开奖号码。如果本地数据库为空，会先拉取一次官方最新数据。

### `GET /api/v1/dlt/history?limit=20&offset=0`

分页读取已入库的历史开奖数据。

### `GET /api/v1/dlt/issues/:issue`

按期号查询某一期开奖信息。

### `POST /api/v1/dlt/sync/latest`

手动同步最新一期。

### `POST /api/v1/dlt/sync/history?pages=1&pageSize=30`

手动同步历史开奖分页。

如果配置了 `SYNC_API_KEY`，请求头需要带上：

```text
x-api-key: 你的密钥
```

## 构建与测试

```bash
npm run typecheck
npm run test
npm run build
```

## Docker 部署

```bash
docker build -t daletou-service .
docker run -d \
  --name daletou-service \
  -p 3000:3000 \
  -e PORT=3000 \
  -e TZ=Asia/Shanghai \
  -v $(pwd)/data:/app/data \
  daletou-service
```

## 阿里云 ECS 部署建议

1. 安装 `Node.js 22`
2. 上传项目到服务器
3. 执行 `npm ci && npm run build`
4. 配置 `.env`
5. 使用 `pm2`、`systemd` 或 Docker 常驻运行

如果你准备直接跑在 `systemd` 下，可以让服务执行：

```bash
node /path/to/project/dist/server.js
```
