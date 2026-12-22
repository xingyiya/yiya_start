#!/bin/bash
# yiya_start API 冒烟测试（需服务已启动，BASE 可覆盖）
BASE=${BASE:-http://127.0.0.1:3100}
JAR_A=/tmp/cookies-alice.txt
JAR_B=/tmp/cookies-bob.txt
rm -f $JAR_A $JAR_B
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ✔ $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  ✘ $1 —— $2"; }
check(){ # $1=描述 $2=实际 $3=期望
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "期望 $3，实际 $2"; fi
}

echo "== 1. 注册与登录 =="
R=$(curl -s -c $JAR_A -X POST $BASE/api/auth/register -H 'Content-Type: application/json' -d '{"username":"alice","password":"pass1234"}')
echo "$R" | grep -q '"role":"admin"' && ok "首个注册用户 alice 为管理员" || bad "注册 alice" "$R"
R=$(curl -s -c $JAR_B -X POST $BASE/api/auth/register -H 'Content-Type: application/json' -d '{"username":"bob","password":"pass1234"}')
echo "$R" | grep -q '"role":"user"' && ok "第二个用户 bob 为普通用户" || bad "注册 bob" "$R"
R=$(curl -s -X POST $BASE/api/auth/register -H 'Content-Type: application/json' -d '{"username":"alice","password":"pass1234"}')
check "重复用户名返回 409" "$(echo $R | grep -o '已被占用')" "已被占用"
R=$(curl -s -X POST $BASE/api/auth/register -H 'Content-Type: application/json' -d '{"username":"carol","password":"weak"}')
check "弱密码被拒绝" "$(echo $R | grep -o '至少 8 位')" "至少 8 位"

echo "== 2. 数据文档 =="
R=$(curl -s -b $JAR_A $BASE/api/data)
check "alice 初始 3 个预置引擎" "$(echo $R | grep -o '"builtin":true' | wc -l)" "3"
check "初始含默认分组" "$(echo $R | grep -o 'g_default' | head -1)" "g_default"
BASE_TS=$(echo $R | grep -o '"updatedAt":[0-9]*' | grep -o '[0-9]*')

# alice 添加一个书签后保存
NEW_DOC='{"version":1,"settings":{"theme":"dark","networkMode":"public"},"groups":[{"id":"g_default","name":"默认分组","order":0,"hidden":false,"collapsed":false,"isPrivate":false}],"bookmarks":[{"id":"b_t1","groupId":"g_default","name":"测试站","publicUrl":"https://example.com","intranetUrl":"http://192.168.1.1:8080","order":0}],"engines":[]}'
R=$(curl -s -b $JAR_A -X PUT $BASE/api/data -H 'Content-Type: application/json' -d "{\"doc\":$NEW_DOC,\"baseUpdatedAt\":$BASE_TS}")
NEW_TS=$(echo $R | grep -o '"updatedAt":[0-9]*' | grep -o '[0-9]*')
[ -n "$NEW_TS" ] && ok "PUT /api/data 保存成功" || bad "保存数据" "$R"
R=$(curl -s -b $JAR_A $BASE/api/data)
check "读取到已保存的书签" "$(echo $R | grep -o '测试站')" "测试站"
check "公网地址已保存" "$(echo $R | grep -o '"publicUrl":"https://example.com"')" '"publicUrl":"https://example.com"'
check "内网地址已保存" "$(echo $R | grep -o '"intranetUrl":"http://192.168.1.1:8080"')" '"intranetUrl":"http://192.168.1.1:8080"'
# 用旧 base 再保存 → 应 409
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_A -X PUT $BASE/api/data -H 'Content-Type: application/json' -d "{\"doc\":$NEW_DOC,\"baseUpdatedAt\":$BASE_TS}")
check "过期 baseUpdatedAt 触发 409 冲突" "$CODE" "409"
# bob 的数据与 alice 隔离
R=$(curl -s -b $JAR_B $BASE/api/data)
echo "$R" | grep -q '测试站' && bad "数据隔离" "bob 看到了 alice 的书签" || ok "bob 与 alice 数据隔离"

echo "== 3. 登录限流 =="
for i in 1 2 3 4 5; do curl -s -o /dev/null -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"username":"bob","password":"wrong123"}'; done
R=$(curl -s -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"username":"bob","password":"pass1234"}')
check "5 次失败后正确密码也被锁定(429 文案)" "$(echo $R | grep -o '分钟后再试')" "分钟后再试"

echo "== 4. 上传与访问控制 =="
# 1x1 PNG
PNG_B64="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
R=$(curl -s -b $JAR_A -X POST $BASE/api/upload -H 'Content-Type: application/json' -d "{\"kind\":\"background\",\"filename\":\"bg.png\",\"dataBase64\":\"$PNG_B64\"}")
UP_PATH=$(echo $R | grep -o '/uploads/[^"]*')
[ -n "$UP_PATH" ] && ok "上传背景图成功: $UP_PATH" || bad "上传" "$R"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_A "$BASE$UP_PATH")
check "本人可访问上传文件" "$CODE" "200"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_B "$BASE$UP_PATH")
check "他人访问上传文件被 403" "$CODE" "403"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$UP_PATH")
check "未登录访问上传文件被 401" "$CODE" "401"

# 头像上传（kind=avatar）与私有读取
R=$(curl -s -b $JAR_A -X POST $BASE/api/upload -H 'Content-Type: application/json' -d "{\"kind\":\"avatar\",\"filename\":\"av.png\",\"dataBase64\":\"$PNG_B64\"}")
AV_PATH=$(echo $R | grep -o '/uploads/[^"]*')
[ -n "$AV_PATH" ] && ok "上传头像图成功: $AV_PATH" || bad "上传头像" "$R"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_A "$BASE$AV_PATH")
check "本人可读取头像图" "$CODE" "200"

echo "== 5. 共享站点 =="
R=$(curl -s "$BASE/api/shared")
check "未登录可读取共享站点" "$(echo $R | grep -o '"canEdit":false')" '"canEdit":false'
SHARED_TS=$(echo $R | grep -o '"updatedAt":[0-9]*' | grep -o '[0-9]*' | head -1)
SHARED_DOC='{"version":1,"groups":[{"id":"sg_default","name":"共享站点","order":0,"hidden":false,"collapsed":false,"isPrivate":false}],"bookmarks":[{"id":"sb_t1","groupId":"sg_default","name":"共享测试站","publicUrl":"https://example.com","intranetUrl":"http://10.0.0.5:9000","icon":"","order":0}]}'
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_B -X PUT "$BASE/api/shared" -H 'Content-Type: application/json' -d "{\"doc\":$SHARED_DOC,\"baseUpdatedAt\":$SHARED_TS}")
check "普通用户不能修改共享站点" "$CODE" "403"
SHARED_NEW_TS=$(curl -s -b $JAR_A -X PUT "$BASE/api/shared" -H 'Content-Type: application/json' -d "{\"doc\":$SHARED_DOC,\"baseUpdatedAt\":$SHARED_TS}" | grep -o '"updatedAt":[0-9]*' | grep -o '[0-9]*')
[ -n "$SHARED_NEW_TS" ] && ok "管理员可修改共享站点" || bad "管理员修改共享站点" "失败"
R=$(curl -s "$BASE/api/shared")
check "游客可见共享网址" "$(echo $R | grep -o '共享测试站')" "共享测试站"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/favicon?url=https://github.com")
check "游客不能抓取非共享站点图标" "$CODE" "404"
R=$(curl -s -b $JAR_A -X POST $BASE/api/upload -H 'Content-Type: application/json' -d "{\"kind\":\"icon\",\"filename\":\"i.png\",\"shared\":true,\"dataBase64\":\"$PNG_B64\"}")
SHARED_UP=$(echo $R | grep -o '/uploads/shared/[^"]*')
[ -n "$SHARED_UP" ] && ok "管理员可上传共享图标: $SHARED_UP" || bad "上传共享图标" "$R"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$SHARED_UP")
check "未登录可访问共享图标" "$CODE" "200"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_B -X POST $BASE/api/upload -H 'Content-Type: application/json' -d "{\"kind\":\"icon\",\"shared\":true,\"dataBase64\":\"$PNG_B64\"}")
check "普通用户不能上传共享图标" "$CODE" "403"

echo "== 6. 管理员用户管理 =="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_B "$BASE/api/admin/users")
check "普通用户不能查看用户列表" "$CODE" "403"
R=$(curl -s -b $JAR_A "$BASE/api/admin/users")
check "管理员可查看用户列表" "$(echo $R | grep -o '"username":"alice"')" '"username":"alice"'

ALICE_ID=$(curl -s -b $JAR_A "$BASE/api/auth/me" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
R=$(curl -s -b $JAR_A -X POST $BASE/api/admin/users -H 'Content-Type: application/json' -d '{"username":"dave","password":"davepass1","role":"user"}')
check "管理员可创建用户" "$(echo $R | grep -o '"username":"dave"')" '"username":"dave"'
DAVE_ID=$(echo $R | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
R=$(curl -s -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"username":"dave","password":"davepass1"}')
check "新建用户可登录" "$(echo $R | grep -o '"username":"dave"')" '"username":"dave"'

R=$(curl -s -b $JAR_A -X POST $BASE/api/admin/users/update -H 'Content-Type: application/json' -d "{\"id\":\"$DAVE_ID\",\"disabled\":true}")
check "管理员可禁用用户" "$(echo $R | grep -o '"disabled":true')" '"disabled":true'
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"username":"dave","password":"davepass1"}')
check "禁用用户无法登录" "$CODE" "401"

R=$(curl -s -b $JAR_A -X POST $BASE/api/admin/users/password -H 'Content-Type: application/json' -d "{\"id\":\"$DAVE_ID\",\"password\":\"newdave12\"}")
check "管理员可重置密码" "$(echo $R | grep -o '"ok":true')" '"ok":true'
curl -s -b $JAR_A -X POST $BASE/api/admin/users/update -H 'Content-Type: application/json' -d "{\"id\":\"$DAVE_ID\",\"disabled\":false}" > /dev/null
R=$(curl -s -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"username":"dave","password":"newdave12"}')
check "新密码可登录" "$(echo $R | grep -o '"username":"dave"')" '"username":"dave"'

R=$(curl -s -b $JAR_A -X POST $BASE/api/admin/users/update -H 'Content-Type: application/json' -d "{\"id\":\"$DAVE_ID\",\"role\":\"admin\"}")
check "管理员可设置角色" "$(echo $R | grep -o '"role":"admin"')" '"role":"admin"'
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_A -X POST $BASE/api/admin/users/update -H 'Content-Type: application/json' -d "{\"id\":\"$ALICE_ID\",\"disabled\":true}")
check "不能禁用当前登录账号" "$CODE" "400"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_A -X POST $BASE/api/admin/users/delete -H 'Content-Type: application/json' -d "{\"id\":\"$ALICE_ID\"}")
check "不能删除当前登录账号" "$CODE" "400"

R=$(curl -s -b $JAR_A -X POST $BASE/api/admin/users/delete -H 'Content-Type: application/json' -d "{\"id\":\"$DAVE_ID\"}")
check "管理员可删除用户" "$(echo $R | grep -o '"ok":true')" '"ok":true'
R=$(curl -s -b $JAR_A "$BASE/api/admin/users")
echo $R | grep -q '"username":"dave"' && bad "删除后用户列表" "仍存在 dave" || ok "删除后用户列表中不再存在"

echo "== 7. 服务监控（Uptime Kuma）=="
R=$(curl -s -b $JAR_A "$BASE/api/admin/kuma")
check "管理员可读取监控配置" "$(echo $R | grep -o '"enabled":false')" '"enabled":false'
check "默认监控配置状态页列表为空" "$(echo $R | grep -o '"pages":\[\]')" '"pages":[]'
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_B "$BASE/api/admin/kuma")
check "普通用户不能读取监控配置" "$CODE" "403"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_B -X PUT "$BASE/api/admin/kuma" -H 'Content-Type: application/json' -d '{"enabled":true,"url":"http://127.0.0.1:1","slug":"default"}')
check "普通用户不能修改监控配置" "$CODE" "403"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_A "$BASE/api/kuma")
check "未启用监控时 /api/kuma 返回 400" "$CODE" "400"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_A -X PUT "$BASE/api/admin/kuma" -H 'Content-Type: application/json' -d '{"enabled":true,"url":"ftp://bad","slug":"default"}')
check "监控地址协议校验" "$CODE" "400"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_A -X PUT "$BASE/api/admin/kuma" -H 'Content-Type: application/json' -d '{"enabled":true,"url":"http://127.0.0.1:1","pages":["a/b"]}')
check "状态页 Slug 校验" "$CODE" "400"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_A -X PUT "$BASE/api/admin/kuma/icons" -H 'Content-Type: application/json' -d '{"monitorId":"1","icon":"javascript:alert(1)"}')
check "监控图标协议校验" "$CODE" "400"
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_B -X PUT "$BASE/api/admin/kuma/icons" -H 'Content-Type: application/json' -d '{"monitorId":"1","icon":""}')
check "普通用户不能修改监控图标" "$CODE" "403"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/kuma")
check "未登录不能读取监控状态" "$CODE" "401"

echo "== 8. 其他 =="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b $JAR_A "$BASE/api/favicon?url=http://nonexistent-host-12345.invalid")
check "favicon 抓取失败返回 404（前端回退字母图标）" "$CODE" "404"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/js/app.js")
check "静态文件可访问" "$CODE" "200"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/../server/index.js")
check "路径穿越被拒绝" "$CODE" "404"
R=$(curl -s -b $JAR_A -X POST $BASE/api/auth/password -H 'Content-Type: application/json' -d '{"oldPassword":"pass1234","newPassword":"newpass123"}')
check "修改密码成功" "$(echo $R | grep -o 'ok' | head -1)" "ok"
R=$(curl -s -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"username":"alice","password":"newpass123"}')
check "新密码可登录" "$(echo $R | grep -o '"username":"alice"')" '"username":"alice"'

echo ""
echo "通过 $PASS 项，失败 $FAIL 项"
[ $FAIL -eq 0 ]
