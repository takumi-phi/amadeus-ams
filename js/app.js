import { buildView, jpDate, jpTime, TOP_N } from './view.js';
import { SCENARIOS, mockResponse } from './mock.js';
import { MODE, HOME_URL } from './config.js';
import { VERSION } from './version.js';

// ②（GitHub Pages）は架空データだけを読む。③（Cloudflare・本人認証の内側）は /api/today を読む。
const LIVE = MODE === 'live';
// 社長室（Notion）への入口。③では Worker が設定値から渡す。https 以外は使わない
const HOME = typeof HOME_URL === 'string' && /^https:\/\//.test(HOME_URL) ? HOME_URL : '';
function todayJST() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

const params = new URLSearchParams(location.search);
let scenario = SCENARIOS.some((s) => s.id === params.get('s')) ? params.get('s') : 'normal';
let changesOpen = false;
let restOpen = false;
let lastRes = null; // 直前の取得結果。残件の開閉では読み直さず、これで描き直す（端末には保存しない）

async function load() {
  if (!LIVE) return mockResponse(scenario, todayJST());
  const fetchedAt = new Date().toISOString();
  try {
    // 認証切れのとき Access はログイン画面へ転送する。追いかけずに「認証切れ」として扱う
    const r = await fetch('./api/today', { cache: 'no-store', credentials: 'same-origin', redirect: 'manual' });
    if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) return { ok: false, fetchedAt, authExpired: true };
    const body = await r.json();
    if (!r.ok || !body || body.ok !== true) return { ok: false, fetchedAt, error: body && body.error };
    return body;
  } catch {
    return { ok: false, fetchedAt };
  }
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

function sourceLink(href, label = '原典を開く') {
  return el('a', { class: 'src', href, target: '_blank', rel: 'noopener noreferrer' }, label);
}

function switcher() {
  return el('section', { class: 'switch', 'aria-label': '試作用の状態切替' },
    el('div', { class: 'switch-label' }, '試作用：状態（本番には出ない）'),
    el('div', { class: 'switch-row' },
      SCENARIOS.map((s) => el('button', {
        type: 'button', class: 'pill', 'aria-pressed': String(s.id === scenario),
        onclick: () => { scenario = s.id; history.replaceState(null, '', `?s=${s.id}`); render(); }
      }, s.label))
    )
  );
}

function fetchChip(v) {
  const map = { ok: ['取得 成功', 'ok'], partial: ['一部未確認', 'warn'], stale: ['前回分を表示', 'info'], missing: ['生成記録なし', 'warn'], failed: ['取得 失敗', 'error'] };
  const [label, tone] = map[v.status];
  return el('span', { class: `chip chip-${tone}` }, label);
}

function banner(b, tone, onRetry) {
  return el('div', { class: `banner banner-${tone}`, role: 'status' },
    el('div', { class: 'banner-title' }, b.title),
    el('div', { class: 'banner-body' }, b.body),
    b.retry ? el('div', { class: 'banner-actions' },
      el('button', { type: 'button', class: 'btn', onclick: (e) => onRetry(e.currentTarget) }, el('span', { class: 'btn-spin', 'aria-hidden': 'true' }), el('span', { class: 'btn-label' }, '再試行')),
      HOME ? sourceLink(HOME, 'Notionの社長室を開く') : LIVE ? null : el('span', { class: 'src-off' }, 'Notion社長室を開く（試作では無効）')
    ) : null
  );
}

function card(item, i) {
  const hero = i === 0;
  return el('article', { class: hero ? 'card hero' : 'card' },
    el('div', { class: 'card-head' },
      el('span', { class: 'kubun' }, `${i + 1}　${item.区分}`),
      item.dueLabel ? el('span', { class: item.dueLabel === '期限切れ' ? 'due due-over' : 'due' }, item.dueLabel) : null
    ),
    el(hero ? 'h2' : 'h3', { class: 'card-text' }, item.本文),
    item.完了の目安 ? el('p', { class: 'card-done' }, `完了の目安：${item.完了の目安}`) : null,
    el('div', { class: 'card-foot' },
      el('span', {}, `根拠：${item.根拠区分 || '未確認'}`),
      sourceLink(item.原典)
    )
  );
}

function view(v) {
  const main = el('main', { class: animateNext ? 'wrap enter' : 'wrap' });
  if (!LIVE) main.append(switcher());

  main.append(el('header', { class: 'head' },
    el('div', { class: 'head-row' }, el('span', { class: 'brand' }, 'AMS｜社長室'), fetchChip(v)),
    el('h1', {}, `${jpDate(v.date)}の対応`),
    el('p', { class: 'meta' },
      v.status === 'failed' ? `最終取得 失敗 ${jpTime(v.fetchedAt)}`
        : v.status === 'missing' ? `最終確認 ${jpTime(v.fetchedAt)} ／ 本日分の生成記録なし`
        : `原典の更新 ${jpTime(v.updatedAt)} ／ 取得 ${jpTime(v.fetchedAt)}`)
  ));

  const retry = async (btn) => {
    // 押したことが分かるよう、最低0.45秒は「再取得中」を見せる
    btn.disabled = true;
    btn.classList.add('is-busy');
    btn.querySelector('.btn-label').textContent = '再取得中…';
    // 取得と最短表示時間の両方を待ってから描き直す（先に描くとボタンごと消えて、押した手応えがなくなる）
    const [res] = await Promise.all([load(), new Promise((r) => setTimeout(r, 450))]);
    // 認証が切れていたら読み込み直して、Access のログインに進む
    if (res.authExpired) { location.reload(); return; }
    paint(res, true);
  };
  if (v.banner) main.append(banner(v.banner, v.banner.tone, retry));
  for (const w of v.warnings || []) main.append(banner({ ...w, retry: false }, 'warn', retry));

  if (v.status === 'failed' || v.status === 'missing') return main;

  if (v.isZero) {
    main.append(el('div', { class: 'zero' },
      el('h2', {}, '今日の対応なし'),
      el('p', {}, '本日分は正常に取得済み。拓未が動く案件、判断や確認が必要な案件はありません。')
    ));
  } else if (v.unconfirmedEmpty) {
    // 0件でも「対応なし」と言い切れない場合。空欄にせず、言い切れない理由は上の警告に出す
    main.append(el('div', { class: 'zero zero-unsure' },
      el('h2', {}, '表示できる対応はありません'),
      el('p', {}, '上の理由により、「今日の対応なし」とは確認できていません。必要なら社長室で原典を確認してください。')
    ));
  }

  const list = el('div', { class: v.status === 'stale' ? 'cards stale' : 'cards' });
  v.top.forEach((item, i) => list.append(card(item, i)));
  main.append(list);

  if (v.restCount > 0) {
    // 4件目以降は画面の中で開く。社長室への転記に頼らず、全件の原典に行けるようにする
    const sec = el('section', { class: 'rest' },
      el('button', { type: 'button', class: 'more', 'aria-expanded': String(restOpen), onclick: () => { restOpen = !restOpen; paint(lastRes, false); document.querySelector('.more')?.focus({ preventScroll: true }); } },
        el('span', {}, `ほか${v.restCount}件の本人対応`),
        el('span', { class: 'more-go' }, restOpen ? '閉じる' : '開く', el('span', { class: 'chev', 'aria-hidden': 'true' }, '›')))
    );
    if (restOpen) {
      sec.append(el('ol', { class: v.status === 'stale' ? 'rest-list reveal stale' : 'rest-list reveal', start: TOP_N + 1 }, v.rest.map((item, i) => el('li', {},
        el('div', { class: 'card-head' },
          el('span', { class: 'kubun' }, `${TOP_N + 1 + i}　${item.区分}`),
          item.dueLabel ? el('span', { class: item.dueLabel === '期限切れ' ? 'due due-over' : 'due' }, item.dueLabel) : null),
        el('p', { class: 'rest-text' }, item.本文),
        sourceLink(item.原典)))));
      if (HOME) sec.append(sourceLink(HOME, 'Notionの社長室を開く'));
    }
    main.append(sec);
  }

  if (v.changes.length) {
    const sec = el('section', { class: 'changes' },
      el('button', { type: 'button', class: 'changes-toggle', 'aria-expanded': String(changesOpen), onclick: () => { changesOpen = !changesOpen; render({ animate: false }); } },
        el('span', {}, `前回からの変化（${v.changes.length}件・対応不要）`),
        el('span', { class: 'more-go' }, changesOpen ? '閉じる' : '開く', el('span', { class: 'chev', 'aria-hidden': 'true' }, '›')))
    );
    if (changesOpen) {
      sec.append(el('ul', { class: 'reveal' }, v.changes.map((c) => el('li', {}, c.本文, '　', sourceLink(c.原典, '原典')))));
    }
    main.append(sec);
  }

  main.append(el('footer', { class: 'foot' }, LIVE ? '表示は読み取り専用。NotionのAMS日次DBの直近7日分を、本人認証の内側で読む。リンクを開いても承認・完了にはならない。' : '表示は読み取り専用。リンクを開いても承認・完了にはならない。架空データによる試作。', ` 版：${VERSION}`));
  return main;
}

let animateNext = true;

// 読み込み・状態切替のときだけ登場アニメーションを付ける。開閉では付けない（読み直しの邪魔になるため）。
async function render({ animate = true } = {}) {
  paint(await load(), animate);
}

function paint(res, animate) {
  lastRes = res;
  const v = buildView(res, todayJST());
  if (res.authExpired && v.banner) v.banner = { ...v.banner, title: '認証が切れました', body: '「再試行」でログインし直してください。本文は表示していません。「対応なし」ではありません。' };
  animateNext = animate;
  const node = view(v);
  if (animate) {
    node.querySelectorAll('.head, .banner, .zero, .card, .more, .changes').forEach((n, i) => n.style.setProperty('--i', i));
  }
  document.getElementById('app').replaceChildren(node);
}

// ---- A-UI-01 起動演出（Amadeus共通。?splash=1 で必ず表示） ----------------
// 三つの信号線が一点に収束し、選ばれた一本だけが先へ伸びる。タップ・キーで飛ばせる。
const SPLASH = { enabled: true, ms: 1900, oncePerLaunch: true };
const SPLASH_SEEN = 'ams.splashShown';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

async function splash() {
  const force = params.has('splash');
  let seen = false;
  try { seen = sessionStorage.getItem(SPLASH_SEEN) === '1'; } catch {}
  if (!force && (!SPLASH.enabled || (SPLASH.oncePerLaunch && seen))) return;
  try { sessionStorage.setItem(SPLASH_SEEN, '1'); } catch {}
  const s = document.getElementById('splash');
  s.hidden = false;
  let skip;
  const skipped = new Promise((r) => { skip = r; });
  s.addEventListener('pointerdown', skip, { once: true });
  addEventListener('keydown', skip, { once: true });
  await Promise.race([wait(reduced.matches ? 400 : SPLASH.ms), skipped]);
  removeEventListener('keydown', skip);
  s.classList.add('out');
  await wait(reduced.matches ? 0 : 350);
  s.hidden = true;
}

// 演出の裏で取得を済ませ、演出が明けた瞬間にカードの登場アニメーションを始める
const [first] = await Promise.all([load(), splash()]);
paint(first, true);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
