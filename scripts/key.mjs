import { KeyError, checkKey, keyAgeHours, loadKey } from './riot/api.mjs';
import { RENEW_HELP, promptForKey } from './riot/prompt.mjs';

const args = process.argv.slice(2);
const pi = args.indexOf('--platform');
const platform = (pi >= 0 && args[pi + 1] ? args[pi + 1] : 'tw2').toLowerCase();

let current = null;
try {
  current = await loadKey();
} catch {
}

if (current) {
  const age = await keyAgeHours();
  let ok = false;
  try {
    ok = await checkKey(current, platform);
  } catch (e) {
    if (!(e instanceof KeyError)) throw e;
  }
  const ageText = age == null ? '' : `，${age.toFixed(1)} 小時前設定`;
  console.log(ok ? `目前的金鑰可以用${ageText}。` : `目前的金鑰已失效${ageText}。`);
  if (ok && age != null && age > 20) console.log('開發金鑰 24 小時過期，快到期了，可以先更新。');
  if (args.includes('--check')) process.exit(ok ? 0 : 1);
} else {
  console.log('還沒有設定金鑰。');
  if (args.includes('--check')) process.exit(1);
}

console.log(RENEW_HELP);
const key = await promptForKey(platform);
if (!key) console.log('已取消，金鑰沒有變更。');
