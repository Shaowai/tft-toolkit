import readline from 'node:readline';
import { KeyError, checkKey, looksLikeKey, saveKey } from './api.mjs';

let rl = null;
let lines = null;
let muted = false;

function getLines() {
  if (lines) return lines;
  rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
  rl._writeToOutput = (s) => {
    if (!muted) rl.output.write(s);
  };
  rl.on('SIGINT', () => rl.close());
  lines = rl[Symbol.asyncIterator]();
  return lines;
}

function closePrompt() {
  rl?.close();
  rl = null;
  lines = null;
  muted = false;
}

export async function askHidden(question) {
  const it = getLines();
  process.stdout.write(question);
  muted = true;
  const { value, done } = await it.next();
  muted = false;
  if (process.stdin.isTTY) process.stdout.write('\n');
  return done ? '' : String(value).trim();
}

export const RENEW_HELP = [
  '  1. 打開 https://developer.riotgames.com 並登入',
  '  2. 勾選「我不是機器人」，按 REGENERATE API KEY',
  '  3. 按金鑰旁的複製鈕，回到這裡貼上（右鍵或 Ctrl+V，畫面不會顯示）',
].join('\n');

export async function promptForKey(platform = 'tw2', log = console.log) {
  try {
    return await askUntilValid(platform, log);
  } finally {
    closePrompt();
  }
}

async function askUntilValid(platform, log) {
  for (;;) {
    const key = await askHidden('貼上新的 API 金鑰（直接按 Enter 取消）：');
    if (!key) return null;
    if (!looksLikeKey(key)) {
      log('格式不對，金鑰應該像 RGAPI-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx，請再貼一次。');
      continue;
    }
    try {
      await checkKey(key, platform);
    } catch (e) {
      if (e instanceof KeyError) {
        log('這組金鑰無法使用（可能複製到舊的，或還沒按 Regenerate），請再試一次。');
        continue;
      }
      throw e;
    }
    await saveKey(key);
    log('金鑰可用，已存到 .env。');
    return key;
  }
}
