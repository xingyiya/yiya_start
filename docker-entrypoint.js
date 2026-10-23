import { execFileSync } from 'node:child_process';

function numericEnv(name, fallback) {
  const raw = process.env[name];
  if (raw == null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    console.error(`[entrypoint] ${name} 必须是非负整数，收到：${raw}`);
    process.exit(64);
  }
  return value;
}

const PUID = numericEnv('PUID', 1000);
const PGID = numericEnv('PGID', 1000);

function chown(path) {
  execFileSync('chown', ['-R', `${PUID}:${PGID}`, path], { stdio: 'inherit' });
}

try {
  // 应用文件默认属主是 node(1000)；自定义 PUID/PGID 时也需要可读
  if (PUID !== 1000 || PGID !== 1000) chown('/app');
  chown('/data');
} catch (err) {
  console.error('[entrypoint] 调整目录归属失败：', err.message);
  process.exit(1);
}

if (PUID === 0) {
  console.warn('[entrypoint] PUID=0，应用将以 root 运行');
} else {
  process.setgid(PGID);
  process.setuid(PUID);
  console.log(`[entrypoint] 已切换为 UID ${PUID} / GID ${PGID}`);
}

await import('/app/server/index.js');
