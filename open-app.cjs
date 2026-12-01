const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

const url = 'http://127.0.0.1:3000/';

function isReady() {
  return new Promise(resolve => {
    const request = http.get(`${url}api/health`, response => {
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        try { resolve(response.statusCode === 200 && JSON.parse(body).ok === true); }
        catch { resolve(false); }
      });
    });
    request.setTimeout(1000, () => request.destroy());
    request.on('error', () => resolve(false));
  });
}

async function main() {
  let server;
  if (!(await isReady())) {
    server = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
      cwd: __dirname,
      stdio: 'inherit',
    });
    server.on('error', error => console.error('Không khởi động được app:', error.message));
    for (let attempt = 0; attempt < 40 && !(await isReady()); attempt++) {
      if (server.exitCode !== null) break;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    if (!(await isReady())) {
      console.error('App chưa khởi động. Hãy kiểm tra xem cổng 3000 có đang được dùng không.');
      process.exitCode = 1;
      return;
    }
  }

  const browser = spawn('explorer.exe', [url], { detached: true, stdio: 'ignore', windowsHide: true });
  browser.on('error', () => console.log(`Hãy mở ${url} trong trình duyệt.`));
  browser.unref();
  console.log(`BI - Sức khỏe siêu thị đang mở tại ${url}`);
  if (server) console.log('Giữ cửa sổ này mở trong lúc dùng app. Đóng cửa sổ để tắt app.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
