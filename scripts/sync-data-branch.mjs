/**
 * 수집 완료된 public/data JSON을 독립 orphan `data` 브랜치로 증분 동기화하는 스크립트
 *
 * 특징:
 * - 현재 작업 중인 main 브랜치 워킹 트리를 건드리지 않고 임시 git worktree에서 안전하게 커밋
 * - .tmp 파일 제외 및 JSON 파싱 검증을 통과한 완료 파일만 복사
 * - GitHub Pages 앱 재빌드(deploy.yml) 없이 라이브 사이트에 즉시 데이터 반영 가능
 *
 * 사용법:
 *   node scripts/sync-data-branch.mjs                          # 1회 로컬 data 브랜치 커밋 (푸시 안 함)
 *   node scripts/sync-data-branch.mjs --push                   # 1회 커밋 후 origin/data 푸시
 *   node scripts/sync-data-branch.mjs --watch --interval=60 --push  # 60초마다 변경 감지 시 자동 커밋·푸시
 */

import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { DATA_DIR, getKstIsoNow } from './lib/data-store.mjs';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const WORKTREE_DIR = path.join(REPO_ROOT, '.git', 'homeshopping-data-worktree');
const BRANCH_NAME = 'data';

function parseCliArgs(argv) {
  let push = false;
  let watch = false;
  let intervalSec = 60;

  for (const a of argv) {
    if (a === '--push') push = true;
    else if (a === '--watch' || a === '-w') watch = true;
    else if (a.startsWith('--interval=')) {
      const n = Number(a.slice(11));
      if (Number.isFinite(n) && n >= 15) intervalSec = Math.floor(n);
    }
  }
  return { push, watch, intervalSec };
}

async function git(args, cwd = REPO_ROOT) {
  const { stdout, stderr } = await execFileAsync('git', args, {
    cwd,
    maxBuffer: 10 * 1024 * 1024,
  });
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

async function gitOk(args, cwd = REPO_ROOT) {
  try {
    await git(args, cwd);
    return true;
  } catch {
    return false;
  }
}

async function cleanupWorktree() {
  await gitOk(['worktree', 'remove', '--force', WORKTREE_DIR]);
  try {
    await fs.rm(WORKTREE_DIR, { recursive: true, force: true });
  } catch (rmErr) {
    if (rmErr?.code !== 'ENOENT') {
      console.warn(`[sync-data-branch] 임시 worktree 정리 실패 (${WORKTREE_DIR}):`, rmErr.message);
    }
  }
}

async function prepareWorktree() {
  await cleanupWorktree();

  const hasLocal = await gitOk(['show-ref', '--verify', '--quiet', `refs/heads/${BRANCH_NAME}`]);
  if (hasLocal) {
    await git(['worktree', 'add', WORKTREE_DIR, BRANCH_NAME]);
    return;
  }

  const hasRemote = await gitOk([
    'show-ref',
    '--verify',
    '--quiet',
    `refs/remotes/origin/${BRANCH_NAME}`,
  ]);
  if (hasRemote) {
    await git(['worktree', 'add', '-b', BRANCH_NAME, WORKTREE_DIR, `origin/${BRANCH_NAME}`]);
    return;
  }

  // 최초 실행: 독립 orphan data 브랜치 생성
  await git(['worktree', 'add', '--detach', WORKTREE_DIR]);
  await git(['checkout', '--orphan', BRANCH_NAME], WORKTREE_DIR);
  await gitOk(['rm', '-rf', '.'], WORKTREE_DIR);
  const entries = await fs.readdir(WORKTREE_DIR);
  for (const entry of entries) {
    if (entry === '.git') continue;
    await fs.rm(path.join(WORKTREE_DIR, entry), { recursive: true, force: true });
  }
}

/**
 * public/data에서 파싱 검증을 통과한 완료 JSON만 worktree로 복사한다.
 */
async function copyValidatedData(destDir) {
  let validDateFiles = 0;
  let skippedFiles = 0;

  const copyIfValidJson = async (srcPath, dstPath) => {
    try {
      const raw = await fs.readFile(srcPath, 'utf-8');
      JSON.parse(raw);
      await fs.mkdir(path.dirname(dstPath), { recursive: true });
      await fs.writeFile(dstPath, raw, 'utf-8');
      return true;
    } catch {
      skippedFiles++;
      return false;
    }
  };

  const entries = await fs.readdir(DATA_DIR, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.json')) {
      await copyIfValidJson(path.join(DATA_DIR, entry.name), path.join(destDir, entry.name));
      continue;
    }
    if (!entry.isDirectory()) continue;
    const chSrcDir = path.join(DATA_DIR, entry.name);
    const chDstDir = path.join(destDir, entry.name);
    const files = await fs.readdir(chSrcDir);
    for (const file of files) {
      if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(file)) continue;
      const ok = await copyIfValidJson(path.join(chSrcDir, file), path.join(chDstDir, file));
      if (ok) validDateFiles++;
    }
  }

  return { validDateFiles, skippedFiles };
}

async function syncOnce({ push }) {
  try {
    await prepareWorktree();
    const { validDateFiles, skippedFiles } = await copyValidatedData(WORKTREE_DIR);

    const status = await git(['status', '--porcelain'], WORKTREE_DIR);
    if (!status.stdout) {
      console.log(
        `[DataSync ${getKstIsoNow().slice(11, 19)}] 변경 없음 (누적 ${validDateFiles}개 일자 파일)`
      );
      return { committed: false, validDateFiles };
    }

    await git(['add', '-A'], WORKTREE_DIR);
    const msg = `data: sync ${validDateFiles} schedule files (${getKstIsoNow().slice(0, 16)} KST)`;
    await git(['commit', '-m', msg], WORKTREE_DIR);
    console.log(
      `[DataSync ${getKstIsoNow().slice(11, 19)}] 커밋 완료: ${msg}${skippedFiles > 0 ? ` (미완료/오류 ${skippedFiles}건 제외)` : ''}`
    );

    if (push) {
      await git(['push', '-u', 'origin', BRANCH_NAME], WORKTREE_DIR);
      console.log(`[DataSync ${getKstIsoNow().slice(11, 19)}] origin/${BRANCH_NAME} 푸시 완료`);
    } else {
      console.log(`  ↳ 원격 반영 명령: git push -u origin ${BRANCH_NAME}`);
    }

    return { committed: true, validDateFiles };
  } finally {
    await cleanupWorktree();
  }
}

async function main() {
  const { push, watch, intervalSec } = parseCliArgs(process.argv.slice(2));

  if (!watch) {
    await syncOnce({ push });
    return;
  }

  console.log(
    `[DataSync] 감시 모드 시작 (주기: ${intervalSec}초, 원격 푸시: ${push ? 'ON' : 'OFF'}, Ctrl+C로 종료)`
  );

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await syncOnce({ push });
    } catch (err) {
      console.error(`[DataSync] 동기화 오류: ${err.message}`);
    } finally {
      running = false;
    }
  };

  await tick();
  setInterval(tick, intervalSec * 1000);
}

main().catch((err) => {
  console.error(`[DataSync] 치명적 오류: ${err.message}`);
  process.exitCode = 1;
});
