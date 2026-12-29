const fs = require('fs');
const https = require('https');
const jalaali = require('jalaali-js');

const DATA_FILE = 'live_data.js';
const TGJU = 'https://www.tgju.org/profile/';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const TR = '۰۱۲۳۴۵۶۷۸۹';
const PM = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];

// No item currently needs stale-value fallback
const LIVE_FALLBACK = new Set();

// Canonical display order and source labels
const ORDER = [
  'دلار — تیجیو',
  'دلار — الان‌چند',
  'تتر — تیجیو',
  'تتر — الان‌چند',
  'طلای ۱۸ عیار — تیجیو',
    'طلای ۱۸ عیار — آلان‌چند',
    'سکه تمام بهار',
    'سکه بهار آزادی — الان‌چند',
    'سکه امامی',
    'سکه امامی — الان‌چند',
  'نیم سکه — تیجیو',
  'نیم سکه — الان‌چند',
  'ربع سکه — تیجیو',
  'ربع سکه — الان‌چند',
  'مس — تیجیو (USD/تن)',
    'مس — جهانی (USD/تن)'
];
const SRC = {
  'دلار — تیجیو': 'تیجیو · معامله آخر',
  'دلار — الان‌چند': 'الان‌چند · قیمت فروش',
  'تتر — تیجیو': 'تیجیو · معامله آخر',
  'تتر — الان‌چند': 'الان‌چند · قیمت فروش',
  'طلای ۱۸ عیار — تیجیو': 'تیجیو · معامله آخر',
  'طلای ۱۸ عیار — آلان‌چند': 'الان‌چند · قیمت فروش ۱۸ عیار',
  'سکه تمام بهار': 'تیجیو · معامله آخر',
  'سکه امامی': 'تیجیو · معامله آخر',
  'سکه امامی — الان‌چند': 'الان‌چند · قیمت فروش',
  'سکه بهار آزادی — الان‌چند': 'الان‌چند · قیمت فروش',
  'نیم سکه — تیجیو': 'تیجیو · معامله آخر',
  'نیم سکه — الان‌چند': 'الان‌چند · قیمت فروش',
  'ربع سکه — تیجیو': 'تیجیو · معامله آخر',
  'ربع سکه — الان‌چند': 'الان‌چند · قیمت فروش',
  'مس — تیجیو (USD/تن)': 'تیجیو · مس لندن (LME)',
    'مس — جهانی (USD/تن)': 'COMEX HG (فوچرز، ساعتی)'
};

function get(url, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'fa,en;q=0.9' },
      timeout,
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => data += c);
      res.on('end', () => resolve(data));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

function col(body, key) {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = body.match(new RegExp('data-col="' + esc + '"[^>]*>\\s*([\\d.,]+)'));
  return m ? m[1].replace(/,/g, '') : null;
}

function rowVal(body, label) {
  const m = body.match(new RegExp(label + '</td>\\s*<td[^>]*>\\s*([\\d.,]+)'));
  return m ? m[1].replace(/,/g, '') : null;
}

function num(s) {
  if (s === null || s === undefined) return null;
  const v = parseFloat(String(s).replace(/[^0-9.\-]/g, ''));
  return isFinite(v) ? v : null;
}

function faNum(n) {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  const s = String(n);
  return s.split('').map(c => (c >= '0' && c <= '9') ? TR[+c] : c).join('');
}

function parseNum(s) {
  if (s === null || s === undefined) return null;
  const t = String(s)
    .replace(/[\u06F0-\u06F9]/g, c => String(c.charCodeAt(0) - 0x06F0))
    .replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 0x0660))
    .replace(/,/g, '');
  const v = parseFloat(t);
  return isFinite(v) ? v : null;
}


async function getAlanGold() {
  try {
    const b = await get('https://alanchand.com/gold-price', 15000);
    // AlanChand already quotes toman/gram; no /10 conversion
    const m = b.match(/data-live="g\.18ayar"[^>]*>\s*([۰-۹۰-۹.,]+)/);
    if (m) return parseNum(m[1]);
  } catch (e) { console.error('AlanGold error', e); }
  return null;
}

async function getAlanUsd() {
  try {
    const b = await get('https://alanchand.com/currencies-price/usd', 15000);
    // data-f="s" = sale price, already in toman
    const m = b.match(/data-live="c\.usd" data-f="s"[^>]*>\s*([۰-۹۰-۹.,]+)/);
    if (m) return parseNum(m[1]);
  } catch (e) { console.error('AlanUsd error', e); }
  return null;
}

async function getAlanTether() {
  try {
    const b = await get('https://alanchand.com/crypto-price/usdt', 15000);
    const m = b.match(/data-live="x\.usdt"[^>]*>\s*([۰-۹۰-۹.,]+)/);
    if (m) return parseNum(m[1]);
  } catch (e) { console.error('AlanTether error', e); }
  return null;
}

async function getAlanCoins() {
  try {
    const b = await get('https://alanchand.com/gold-price', 15000);
    const em = b.match(/data-live="g\.sekkeh"[^>]*>\s*([۰-۹۰-۹.,]+)/);
        const bh = b.match(/data-live="g\.bahar"[^>]*>\s*([۰-۹۰-۹.,]+)/);
        const nm = b.match(/data-live="g\.nim"[^>]*>\s*([۰-۹۰-۹.,]+)/);
        const rb = b.match(/data-live="g\.rob"[^>]*>\s*([۰-۹۰-۹.,]+)/);
        return {
          emami: em ? parseNum(em[1]) : null,
          bahar: bh ? parseNum(bh[1]) : null,
          nim: nm ? parseNum(nm[1]) : null,
          rob: rb ? parseNum(rb[1]) : null
        };
  } catch (e) { console.error('AlanCoins error', e); }
    return { emami: null, bahar: null, nim: null, rob: null };
}

function nowTehranParts() {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  });
  const parts = fmt.formatToParts(new Date());
  const get = t => parts.find(p => p.type === t).value;
  return {
    year: +get('year'), month: +get('month'), day: +get('day'),
    hour: (+get('hour')) % 24, minute: +get('minute')
  };
}

function persianDate(gy, gm, gd) {
  const j = jalaali.toJalaali(gy, gm, gd);
  return `${faNum(j.jd)} ${PM[j.jm - 1]} ${faNum(j.jy)}`;
}

async function fetchCol(slug, ckey) {
  for (let i = 0; i < 2; i++) {
    try {
      const b = await get(TGJU + slug, 14000);
      const v = num(col(b, ckey));
      if (v !== null) return v;
    } catch (e) {
      if (i === 1) throw e;
    }
  }
  return null;
}

async function getTetherRiyal() {
  const b = await get(TGJU + 'crypto-tether', 14000);
  return num(rowVal(b, 'قیمت ریالی'));
}

function loadData() {
  const content = fs.readFileSync(DATA_FILE, 'utf8');
  const m = content.match(/window\.LIVE_DATA\s*=\s*(\{.*\})\s*;/);
  if (!m) throw new Error('LIVE_DATA block not found');
  const data = JSON.parse(m[1]);

  // Ensure AlanChand items exist
  if (!data.items.some(it => it.n === 'طلای ۱۸ عیار — آلان‌چند')) {
    data.items.push({
      n: 'طلای ۱۸ عیار — آلان‌چند',
      u: 'تومان/گرم',
      icon: '✦',
      dec: 0,
      p: [],
      ch: { h1: null, h3: null, h24: null }
    });
  }
  for (const it of [
    { n: 'دلار — الان‌چند', u: 'تومان', dec: 0, icon: '💵' },
    { n: 'تتر — الان‌چند', u: 'تومان', dec: 0, icon: '🪙' },
    { n: 'سکه امامی — الان‌چند', u: 'تومان', dec: 0, icon: '🏅' },
    { n: 'سکه بهار آزادی — الان‌چند', u: 'تومان', dec: 0, icon: '🏅' },
    { n: 'نیم سکه — تیجیو', u: 'تومان', dec: 0, icon: '🪙' },
    { n: 'ربع سکه — تیجیو', u: 'تومان', dec: 0, icon: '🪙' },
    { n: 'نیم سکه — الان‌چند', u: 'تومان', dec: 0, icon: '🪙' },
    { n: 'ربع سکه — الان‌چند', u: 'تومان', dec: 0, icon: '🪙' }
  ]) {
    if (!data.items.some(x => x.n === it.n)) {
      data.items.push({ n: it.n, u: it.u, icon: it.icon || '💵', dec: it.dec, p: [], ch: { h1: null, h3: null, h24: null } });
    }
  }

  // Canonical order + source label
  const known = ORDER.filter(n => data.items.some(it => it.n === n));
  const rest = data.items.filter(it => !ORDER.includes(it.n));
  data.items = known.map(n => data.items.find(it => it.n === n)).concat(rest);
  for (const it of data.items) it.src = SRC[it.n] || '';

  return data;
}

function saveData(data) {
  const tmp = DATA_FILE + '.tmp';
  const js = 'window.LIVE_DATA = ' + JSON.stringify(data) + ';';
  fs.writeFileSync(tmp, js, 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}

function pctChange(last, prev) {
  if (last === null || prev === null || prev === 0) return null;
  return (last - prev) / prev * 100;
}

async function main() {
  const now = nowTehranParts();
  const hour = now.hour;
  const minute = now.minute;
  const todayStr = persianDate(now.year, now.month, now.day);

  const force = process.argv.includes('force');
    // Skip if the current Tehran hour is already recorded (allows 5-minute scheduler runs)
    const existing = loadData();
    const lastHour = existing.hours[existing.hours.length - 1];
    if (!force && existing.date === todayStr && lastHour === hour &&
        existing.items.every(it => it.p[it.p.length - 1] !== null && it.p[it.p.length - 1] !== undefined)) {
      console.log(`Skip: ${todayStr} — ساعت ${faNum(hour)}:۰۰ ثبت شده`);
      process.exit(0);
    }

  const errs = [];

  async function getCopperHourlyUsdPerTon() {
    const url = 'https://query1.finance.yahoo.com/v8/finance/chart/HG=F?interval=1h&range=5d&includePrePost=false';
    const j = JSON.parse(await get(url));
    const r = j.chart && j.chart.result && j.chart.result[0];
    if (!r) throw new Error('yahoo no result');
    const q = r.indicators && r.indicators.quote && r.indicators.quote[0];
    const closes = (q && q.close) || [];
    for (let i = (r.timestamp || []).length - 1; i >= 0; i--) {
      const v = closes[i];
      if (v !== null && v !== undefined && isFinite(v)) return v * 2204.62262; // USD/lb -> USD/metric ton
    }
    throw new Error('yahoo no close');
  }

  // Fetch live values
  let dollarRial = null, gold18Rial = null, tetherRial = null;
  let coinBaharRial = null, coinEmamiRial = null, lme = null, tjCopper = null;
  let alanGold18 = null, alanUsd = null, alanTether = null, alanCoins = null;
  let nimRial = null, robRial = null;

  try { dollarRial = await fetchCol('price_dollar_rl', 'info.last_trade.PDrCotVal'); } catch (e) { errs.push('dollar'); }
  try { gold18Rial = await fetchCol('geram18', 'info.last_trade.PDrCotVal'); } catch (e) { errs.push('gold'); }
  try { tetherRial = await getTetherRiyal(); } catch (e) { errs.push('tether'); }
  try { coinBaharRial = await fetchCol('sekeb', 'info.last_trade.PDrCotVal'); } catch (e) { errs.push('bahar'); }
  try { coinEmamiRial = await fetchCol('sekee', 'info.last_trade.PDrCotVal'); } catch (e) { errs.push('emami'); }
  try { tjCopper = await fetchCol('basemetal-london-copper', 'info.last_trade.PDrCotVal'); } catch (e) { errs.push('copper-tj'); }
    try { lme = await getCopperHourlyUsdPerTon(); }
    catch (e) {
      lme = tjCopper;
      if (!lme) errs.push('copper');
    }
  try { alanGold18 = await getAlanGold(); } catch (e) { errs.push('alangold'); }
  try { alanUsd = await getAlanUsd(); } catch (e) { errs.push('alanusd'); }
  try { alanTether = await getAlanTether(); } catch (e) { errs.push('alantether'); }
  try { alanCoins = await getAlanCoins(); } catch (e) { errs.push('alancoins'); }
  try { nimRial = await fetchCol('nim', 'info.last_trade.PDrCotVal'); } catch (e) { errs.push('nim'); }
  try { robRial = await fetchCol('rob', 'info.last_trade.PDrCotVal'); } catch (e) { errs.push('rob'); }

  if (!dollarRial || !gold18Rial) {
    console.error('Missing core prices (dollar/gold); not updating');
    process.exit(1);
  }

  // Derived
  const copperRialPerTon = (lme && dollarRial) ? lme * dollarRial : null;
  const copperTomanPerKg = copperRialPerTon ? copperRialPerTon / 1000 / 10 : null;

  // Convert to app units
  const itemsValues = {
    'دلار — تیجیو': dollarRial ? dollarRial / 10 : null,         // toman
    'تتر — تیجیو': tetherRial ? tetherRial / 10 : null,         // toman
        'طلای ۱۸ عیار — تیجیو': gold18Rial ? gold18Rial / 10 : null,        // toman/gram
    'طلای ۱۸ عیار — آلان‌چند': alanGold18,                            // toman/gram (already toman)
    'دلار — الان‌چند': alanUsd,                                    // toman (sale)
    'تتر — الان‌چند': alanTether,                                  // toman
    'سکه امامی — الان‌چند': alanCoins ? alanCoins.emami : null,   // toman
    'سکه بهار آزادی — الان‌چند': alanCoins ? alanCoins.bahar : null, // toman
    'نیم سکه — تیجیو': nimRial ? nimRial / 10 : null,             // toman
    'ربع سکه — تیجیو': robRial ? robRial / 10 : null,             // toman
    'نیم سکه — الان‌چند': alanCoins ? alanCoins.nim : null,       // toman
    'ربع سکه — الان‌چند': alanCoins ? alanCoins.rob : null,       // toman
    'سکه تمام بهار': coinBaharRial ? coinBaharRial / 10 : null,  // toman
    'سکه امامی': coinEmamiRial ? coinEmamiRial / 10 : null,      // toman
    'مس — تیجیو (USD/تن)': tjCopper,                                      // USD/ton
        'مس — جهانی (USD/تن)': lme,                                           // USD/ton
  };

  // Load existing data
  const data = loadData();
    // Every history day shows the full 16-asset list; missing data stays empty ("—")
    const currentItems = data.items || [];
    Object.keys(data.history || {}).forEach(k => {
      const day = data.history[k];
      if (!day || !Array.isArray(day.items)) return;
      const n = (day.hours || []).length;
      const have = new Set(day.items.map(it => it.n));
      currentItems.forEach(it => {
        if (have.has(it.n)) return;
        day.items.push({
          n: it.n, u: it.u, icon: it.icon, dec: it.dec,
          p: new Array(n).fill(null),
          ch: { h1: null, h3: null, h24: null },
          h24base: null,
          src: it.src || ''
        });
      });
    });
    // Copper: TGJU per-ton (purchase reference) + hourly COMEX (global market)
    const CU_TJ = 'مس — تیجیو (USD/تن)';
    const CU_GLOBAL_OLD = 'مس — ساعتی (USD/تن)';
    const CU_GLOBAL = 'مس — جهانی (USD/تن)';
    const CU_PERKG = 'مس — هر کیلوگرم';

    if (!data.items.some(it => it.n === CU_GLOBAL)) {
      data.items.forEach(it => { if (it.n === CU_GLOBAL_OLD) it.n = CU_GLOBAL; });
    }
    Object.keys(data.history || {}).forEach(k => {
      const d = data.history[k];
      if (!d || !Array.isArray(d.items)) return;
      if (d.items.some(it => it.n === CU_GLOBAL)) return;
      d.items.forEach(it => { if (it.n === CU_GLOBAL_OLD) it.n = CU_GLOBAL; });
    });

    data.items = data.items.filter(it => it.n !== CU_PERKG);
    Object.keys(data.history || {}).forEach(k => {
      const d = data.history[k];
      if (!d || !Array.isArray(d.items)) return;
      d.items = d.items.filter(it => it.n !== CU_PERKG);
    });

    if (!data.items.some(it => it.n === CU_TJ)) {
      data.items.push({ n: CU_TJ, u: 'دلار/تن', icon: '⚒', dec: 1, p: [], ch: { h1: null, h3: null, h24: null } });
    }

    data.items.forEach(it => { it.src = SRC[it.n] || ''; });
    Object.keys(data.history || {}).forEach(k => (data.history[k].items || []).forEach(it => { it.src = SRC[it.n] || ''; }));
    // Ensure the new AlanGold item exists in data.items
    if (!data.items.some(it => it.n === 'طلای ۱۸ عیار — آلان‌چند')) {
      data.items.push({
        n: 'طلای ۱۸ عیار — آلان‌چند',
        u: 'تومان/گرم',
        icon: '✦',
        dec: 0,
        p: [],
        ch: { h1: null, h3: null, h24: null }
      });
    }
    const newDay = data.date !== todayStr;
    const history = data.history || {};
    if (newDay) {
      const oldHours = data.hours || [];
      const has24 = oldHours.includes(24);
      const keepHours = oldHours.filter(h => h !== 24);
      if (data.date && keepHours.length) {
        const historyItems = (data.items || []).map(it => {
          const p = it.p.slice();
          if (has24 && p.length === oldHours.length) p.pop();
          return { ...it, p: p.slice(0, keepHours.length) };
        });
        history[data.date] = { date: data.date, hours: keepHours, items: historyItems };
        const keys = Object.keys(history);
        if (keys.length > 7) delete history[keys[0]];
      }
    }
    data.history = history;
    const oldItems = data.items.map(it => ({ ...it, p: it.p.slice(), ch: { ...it.ch } }));
  let hours = data.hours.slice();
  let items = oldItems.map(it => ({ ...it, p: it.p.slice(), ch: { ...it.ch } }));

  const fallback = new Set();

  if (newDay) {
    // New trading day: reset hours to [0..hour]
    const startHour = 0;
    const endHour = hour;
    hours = [];
    for (let h = startHour; h <= endHour; h++) hours.push(h);

    items = oldItems.map(it => {
      const val = itemsValues[it.n];
      const base = it.p.findLast(v => v !== null) ?? null;
      const lastIdx = hours.length - 1;
      const p = hours.map((h, i) => {
        if (i !== lastIdx) return null;
        if (val !== null) return val;
        if (LIVE_FALLBACK.has(it.n)) return base;
        return null;
      });
      if (val === null && LIVE_FALLBACK.has(it.n) && base !== null) fallback.add(it.n);
      return { ...it, p, ch: { h1: null, h3: null, h24: null } };
    });
  } else {
    // Same day: remove any stale hours beyond the current one (e.g. a 24:00 marker)
    if (hour < hours[hours.length - 1]) {
      hours = hours.slice(0, hour + 1);
      items = items.map(it => ({ ...it, p: it.p.slice(0, hour + 1) }));
    }
    // ensure hour exists
    if (hour < hours[0]) {
      // before first hour (unlikely), prepend
      hours.unshift(hour);
      items.forEach(it => it.p.unshift(null));
    } else if (hour > hours[hours.length - 1]) {
      // append missing hours up to current hour
      for (let h = hours[hours.length - 1] + 1; h <= hour; h++) {
        hours.push(h);
        items.forEach(it => {
          if (LIVE_FALLBACK.has(it.n)) {
            const last = it.p.findLast(v => v !== null);
            it.p.push(last !== undefined ? last : null);
          } else {
            it.p.push(null);
          }
        });
      }
    }
    // Update the current hour's slot
    const slotIdx = hours.indexOf(hour);
    if (slotIdx >= 0) {
      items.forEach((it) => {
        const val = itemsValues[it.n];
        if (val !== null) {
          it.p[slotIdx] = val;
        } else if (LIVE_FALLBACK.has(it.n)) {
          const last = it.p.slice(0, slotIdx).findLast(v => v !== null);
          it.p[slotIdx] = last !== undefined ? last : null;
          if (it.p[slotIdx] !== null) fallback.add(it.n);
        }
      });
    }
  }

  // Yesterday's date (for the 24h comparison)
    const y = new Date(Date.UTC(now.year, now.month - 1, now.day - 1));
    const yStr = persianDate(y.getUTCFullYear(), y.getUTCMonth() + 1, y.getUTCDate());
    const yDay = data.history[yStr];

    // Recompute ch for each item; fallback items keep no change
    items.forEach((it) => {
      it.h24base = null;
      if (fallback.has(it.n)) {
        it.ch = { h1: null, h3: null, h24: null };
        return;
      }
      const p = it.p;
      const len = p.length;
      const last = p[len - 1];
      let h1 = null, h3 = null, h24 = null;
      if (len >= 2) h1 = pctChange(last, p[len - 2]);
      if (len >= 4) h3 = pctChange(last, p[len - 4]);
      if (yDay) {
        const yIt = yDay.items.find(x => x.n === it.n);
        const v = yIt ? yIt.p[hour] : null;
        if (v !== null && v !== undefined) {
          it.h24base = v;
          h24 = pctChange(last, v);
        }
      }
      it.ch = { h1, h3, h24 };
    });

  data.date = todayStr;
  data.hours = hours;
  items.sort((a, b) => {
    const ia = ORDER.indexOf(a.n), ib = ORDER.indexOf(b.n);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });
  data.items = items;

  saveData(data);

  // Keep the page self-contained (works even when external scripts are blocked)
  try {
    let html = fs.readFileSync('live_price.html', 'utf8');
    const json = JSON.stringify(data).replace(/</g, '\\u003c');
    const re = /<script>window\.LIVE_DATA = .*?<\/script>/s;
    if (!re.test(html)) throw new Error('data script missing');
    html = html.replace(re, '<script>window.LIVE_DATA = ' + json + ';</script>');
    fs.writeFileSync('live_price.html', html, 'utf8');
  } catch (e) { console.error('inject failed:', e.message); }

  // Summary line
  const dStr = `${todayStr} — ساعت ${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;
  const parts = [];
  for (const [name, val] of Object.entries(itemsValues)) {
    if (val !== null) parts.push(`${name}=${val}`);
  }
  console.log(`OK | ${dStr} | ${parts.join(' ')} | errs=${errs.length ? errs.join(',') : '-'}`);
}

main().catch(e => {
  console.error('ERROR:', e.message);
  process.exit(1);
});