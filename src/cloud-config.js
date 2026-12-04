const fs = require('node:fs');
const path = require('node:path');

function cloudConfig() {
  const filename = path.join(__dirname, '..', 'bi-cloud.local.json');
  const local = fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8')) : {};
  const url = (process.env.BI_SUPABASE_URL || local.url || '').trim();
  const publishableKey = (process.env.BI_SUPABASE_PUBLISHABLE_KEY || local.publishableKey || '').trim();
  if (!url && !publishableKey) return null;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !/^sb_publishable_[\w-]+$/.test(publishableKey)) {
    throw new Error('Cấu hình BI cần URL Supabase và Publishable key hợp lệ.');
  }
  return { url, publishableKey };
}

module.exports = { cloudConfig };
