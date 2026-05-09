# 大乐透网页版模拟器常用命令

适用于服务器部署目录为 `/opt/daletou` 的场景。如果你的实际目录不同，把下面命令里的路径替换掉即可。

## 1. 进入项目

```bash
cd /opt/daletou
pwd
ls -la
```

## 2. 环境与依赖检查

```bash
node -v
npm -v
cat .env
```

项目要求 Node.js `22+`。

## 3. 首次部署

```bash
cd /opt/daletou
npm ci
npm run build
npm start
```

如果需要自定义配置，可以创建 `.env`:

```bash
cd /opt/daletou
cp .env.example .env
```

建议生产环境至少关注:

```env
PORT=3000
TZ=Asia/Shanghai
DB_PATH=./data/dlt.sqlite
SYNC_HISTORY_ON_BOOT=true
SYNC_PAGE_SIZE=30
SYNC_PAGE_COUNT=20
```

## 4. 日常开发命令

```bash
cd /opt/daletou
npm run dev
```

```bash
cd /opt/daletou
npm run typecheck
```

```bash
cd /opt/daletou
npm run test
```

```bash
cd /opt/daletou
npm run build
```

## 5. 生产启动命令

前台启动:

```bash
cd /opt/daletou
npm start
```

直接执行构建产物:

```bash
cd /opt/daletou
node dist/server.js
```

后台启动:

```bash
cd /opt/daletou
nohup npm start > app.log 2>&1 &
```

查看后台日志:

```bash
cd /opt/daletou
tail -f app.log
```

## 6. 推荐使用 pm2 常驻运行

安装:

```bash
npm install -g pm2
```

启动:

```bash
cd /opt/daletou
pm2 start npm --name daletou -- start
```

查看状态:

```bash
pm2 status
pm2 show daletou
```

查看日志:

```bash
pm2 logs daletou
```

重启:

```bash
pm2 restart daletou
```

停止:

```bash
pm2 stop daletou
```

删除:

```bash
pm2 delete daletou
```

保存开机自启配置:

```bash
pm2 save
pm2 startup
```

## 7. 健康检查与接口调试

网页入口:

```bash
curl -I http://127.0.0.1:3000/
```

本机健康检查:

```bash
curl http://127.0.0.1:3000/health
```

查询最新一期:

```bash
curl http://127.0.0.1:3000/api/v1/dlt/latest
```

查询历史数据:

```bash
curl "http://127.0.0.1:3000/api/v1/dlt/history?limit=10&offset=0"
```

按期号查询:

```bash
curl http://127.0.0.1:3000/api/v1/dlt/issues/25001
```

手动同步最新一期:

```bash
curl -X POST http://127.0.0.1:3000/api/v1/dlt/sync/latest
```

如果配置了 `SYNC_API_KEY`:

```bash
curl -X POST \
  -H "x-api-key: your_api_key" \
  http://127.0.0.1:3000/api/v1/dlt/sync/latest
```

手动同步历史数据:

```bash
curl -X POST "http://127.0.0.1:3000/api/v1/dlt/sync/history?pages=1&pageSize=30"
```

## 8. 账户、积分与投注调试

注册账户。新用户会获得 `100` 虚拟积分:

```bash
curl -s -X POST http://127.0.0.1:3000/api/v1/auth/register \
  -H "content-type: application/json" \
  -d '{"username":"alice","password":"secret1"}'
```

登录账户:

```bash
curl -s -X POST http://127.0.0.1:3000/api/v1/auth/login \
  -H "content-type: application/json" \
  -d '{"username":"alice","password":"secret1"}'
```

保存 token 到 shell 变量:

```bash
TOKEN=$(curl -s -X POST http://127.0.0.1:3000/api/v1/auth/login \
  -H "content-type: application/json" \
  -d '{"username":"alice","password":"secret1"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).data.token")
```

查看当前账户积分:

```bash
curl -s http://127.0.0.1:3000/api/v1/account \
  -H "authorization: Bearer $TOKEN"
```

创建一笔模拟投注。每注消耗 `2` 积分:

```bash
curl -s -X POST http://127.0.0.1:3000/api/v1/dlt/bets \
  -H "authorization: Bearer $TOKEN" \
  -H "content-type: application/json" \
  -d '{"frontNumbers":["01","02","03","04","05"],"backNumbers":["01","02"]}'
```

查询投注记录:

```bash
curl -s "http://127.0.0.1:3000/api/v1/dlt/bets?limit=20&offset=0" \
  -H "authorization: Bearer $TOKEN"
```

只查询待开奖投注:

```bash
curl -s "http://127.0.0.1:3000/api/v1/dlt/bets?status=pending&limit=20&offset=0" \
  -H "authorization: Bearer $TOKEN"
```

查看积分流水:

```bash
curl -s "http://127.0.0.1:3000/api/v1/account/transactions?limit=20&offset=0" \
  -H "authorization: Bearer $TOKEN"
```

手动触发待开奖投注结算:

```bash
curl -s -X POST http://127.0.0.1:3000/api/v1/dlt/bets/settle \
  -H "authorization: Bearer $TOKEN"
```

说明:

- 投注后不会立即中奖结算。
- 系统同步到真实开奖数据后会自动结算。
- 手动结算接口主要用于测试或补偿。
- 积分是虚拟积分，不能充值、提现或兑奖。

## 9. Docker 常用命令

构建镜像:

```bash
cd /opt/daletou
docker build -t daletou-web-simulator .
```

运行容器:

```bash
cd /opt/daletou
docker run -d \
  --name daletou-web-simulator \
  -p 3000:3000 \
  -e PORT=3000 \
  -e TZ=Asia/Shanghai \
  -e SYNC_HISTORY_ON_BOOT=true \
  -e SYNC_PAGE_SIZE=30 \
  -e SYNC_PAGE_COUNT=20 \
  -v $(pwd)/data:/app/data \
  daletou-web-simulator
```

查看日志:

```bash
docker logs -f daletou-web-simulator
```

停止并删除容器:

```bash
docker stop daletou-web-simulator
docker rm daletou-web-simulator
```

## 10. 数据库与备份

默认 SQLite 数据库:

```bash
ls -lh /opt/daletou/data/dlt.sqlite
```

备份数据库:

```bash
cd /opt/daletou
mkdir -p backup
cp data/dlt.sqlite backup/dlt.sqlite.$(date +%Y%m%d%H%M%S)
```

数据库内包含:

- 开奖数据
- 注册账户
- 虚拟积分余额
- 投注记录
- 积分流水

升级前建议先备份 `data/dlt.sqlite`。服务启动时会自动补齐新增字段和表结构。

## 11. 外网访问测试

把下面的 `your_server_ip` 替换成服务器公网 IP:

```bash
curl http://your_server_ip:3000/health
```

网页访问:

```text
http://your_server_ip:3000/
```

如果本机能访问，外网不能访问，重点检查:

1. 服务是否监听在 `0.0.0.0`
2. 服务器防火墙是否放行 `3000`
3. 阿里云安全组是否放行 `3000`

查看监听端口:

```bash
ss -lntp | grep 3000
```

如果系统装了 `lsof`，也可以执行:

```bash
lsof -iTCP:3000 -sTCP:LISTEN -P -n
```

## 12. 防火墙常用命令

CentOS / Alibaba Cloud Linux 常见:

```bash
firewall-cmd --permanent --add-port=3000/tcp
firewall-cmd --reload
firewall-cmd --list-ports
```

Ubuntu 常见:

```bash
ufw allow 3000/tcp
ufw status
```

## 13. 进程排查

查看 Node 进程:

```bash
ps -ef | grep node
```

查看 npm 进程:

```bash
ps -ef | grep npm
```

结束指定进程:

```bash
kill -15 PID
```

强制结束:

```bash
kill -9 PID
```

## 14. 为什么服务会自己退出

如果你是直接在 SSH 或宝塔终端里执行 `npm start`，关闭窗口后进程通常会退出。建议用 `pm2` 或 `nohup`。

查看最近系统日志:

```bash
journalctl -n 200 --no-pager
```

检查是否被系统 OOM 杀掉:

```bash
dmesg -T | grep -Ei "killed process|out of memory|oom"
```

## 15. 数据文件检查

数据库默认位置:

```bash
cd /opt/daletou
ls -la data
```

查看数据库文件大小:

```bash
du -h data/dlt.sqlite
```

如果系统安装了 sqlite3:

```bash
sqlite3 data/dlt.sqlite ".tables"
sqlite3 data/dlt.sqlite "select issue, draw_date, winning_numbers from lottery_draws order by draw_date desc limit 10;"
```

## 16. 更新代码后的常用流程

```bash
cd /opt/daletou
git pull
npm ci
npm run build
pm2 restart daletou
```

如果不是用 pm2:

```bash
cd /opt/daletou
pkill -f "node dist/server.js"
nohup npm start > app.log 2>&1 &
```

## 17. 一组最常用的排查顺序

```bash
cd /opt/daletou
node -v
cat .env
pm2 status
pm2 logs daletou --lines 100
ss -lntp | grep 3000
curl http://127.0.0.1:3000/health
curl http://your_server_ip:3000/health
```
