/** Static, unauthenticated sign-in page resources served by the Host plugin. */

export const LOGIN_PAGE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>登录 · 和邦知化 AI</title>
  <link rel="stylesheet" href="./auth/thingsboard/login.css">
</head>
<body>
  <main class="login-shell">
    <section class="brand-story" aria-label="和邦知化 AI">
      <div class="brand-lockup">
        <span class="brand-mark" aria-hidden="true">知</span>
        <span>和邦知化 AI</span>
      </div>
      <div class="brand-copy">
        <p class="eyebrow">HEBANG INDUSTRIAL INTELLIGENCE</p>
        <h1>让工业数据<br>成为智能生产力</h1>
        <p>连接生产现场、知识与智能体，为每一次决策提供可靠支撑</p>
      </div>
    </section>

    <section class="login-card" aria-labelledby="login-title">
      <div class="mobile-brand">
        <span class="brand-mark" aria-hidden="true">知</span>
        <span>和邦知化 AI</span>
      </div>
      <header>
        <p class="eyebrow">WELCOME BACK</p>
        <h2 id="login-title">登录智能工作台</h2>
        <p>使用 ThingsBoard 账户继续</p>
      </header>

      <form id="login-form" novalidate
        data-invalid="用户名或密码错误"
        data-unavailable="认证服务暂时不可用，请稍后重试"
        data-invalid-input="请输入用户名和密码"
        data-failed="登录失败，请稍后重试">
        <label for="username">用户名</label>
        <input id="username" name="username" type="text" autocomplete="username"
          inputmode="email" placeholder="请输入用户名" required>

        <label for="password">密码</label>
        <input id="password" name="password" type="password" autocomplete="current-password"
          placeholder="请输入密码" required>

        <p id="login-error" class="login-error" role="alert" aria-live="polite"></p>
        <button id="login-button" type="submit">
          <span class="button-label">登录</span>
          <span class="button-loading" aria-hidden="true">正在验证…</span>
        </button>
      </form>

      <footer>化工生产智能化平台</footer>
    </section>
  </main>
  <script src="./auth/thingsboard/login.js" defer></script>
</body>
</html>
`

/** Responsive page styling, including the packaged industrial background. */
export const LOGIN_PAGE_CSS = `:root {
  color-scheme: light dark;
  font-family: Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-synthesis: none;
  --card: rgba(255, 255, 255, 0.92);
  --card-border: rgba(255, 255, 255, 0.62);
  --ink: #15241f;
  --muted: #67756f;
  --field: rgba(247, 250, 249, 0.94);
  --field-border: #d8e0dc;
  --primary: #176b4c;
  --primary-hover: #125a40;
  --danger: #b42318;
  --focus: rgba(23, 107, 76, 0.22);
}

* { box-sizing: border-box; }

html, body { min-height: 100%; }

body {
  margin: 0;
  color: var(--ink);
  background: #18342b url("./chemistry-bg.jpg") center / cover fixed no-repeat;
}

body::before {
  position: fixed;
  inset: 0;
  content: "";
  background: linear-gradient(90deg, rgba(8, 31, 24, 0.66) 0%, rgba(8, 31, 24, 0.22) 52%, rgba(8, 31, 24, 0.44) 100%);
}

.login-shell {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(360px, 440px);
  align-items: stretch;
  min-height: 100vh;
  padding: clamp(24px, 5vw, 72px);
  gap: clamp(40px, 8vw, 128px);
}

.brand-story {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  color: #fff;
  padding: 4px 0 5vh;
  text-shadow: 0 2px 24px rgba(0, 0, 0, 0.24);
}

.brand-lockup, .mobile-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 20px;
  font-weight: 500;
  letter-spacing: 0.04em;
}

.brand-mark {
  display: inline-grid;
  width: 42px;
  height: 42px;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.56);
  border-radius: 13px;
  color: #fff;
  background: rgba(255, 255, 255, 0.16);
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.16);
  backdrop-filter: blur(14px);
}

.brand-copy { max-width: 640px; }
.eyebrow { margin: 0 0 14px; font-size: 12px; letter-spacing: 0.18em; }
.brand-copy h1 { margin: 0; font-size: clamp(42px, 5vw, 72px); font-weight: 500; line-height: 1.13; letter-spacing: -0.035em; }
.brand-copy > p:last-child { max-width: 520px; margin: 24px 0 0; font-size: 17px; line-height: 1.8; color: rgba(255, 255, 255, 0.84); }

.login-card {
  align-self: center;
  width: 100%;
  padding: clamp(32px, 4vw, 48px);
  border: 1px solid var(--card-border);
  border-radius: 24px;
  background: var(--card);
  box-shadow: 0 28px 80px rgba(3, 24, 17, 0.28);
  backdrop-filter: blur(24px) saturate(1.1);
}

.mobile-brand { display: none; margin-bottom: 32px; color: var(--ink); }
.mobile-brand .brand-mark { color: #fff; border-color: transparent; background: var(--primary); }
.login-card header .eyebrow { color: var(--primary); }
.login-card h2 { margin: 0; font-size: 29px; font-weight: 500; letter-spacing: -0.025em; }
.login-card header > p:last-child { margin: 12px 0 32px; color: var(--muted); font-size: 14px; }

form { display: grid; }
label { margin: 0 0 8px; font-size: 13px; color: var(--ink); }
label:not(:first-child) { margin-top: 20px; }

input {
  width: 100%;
  height: 48px;
  padding: 0 15px;
  border: 1px solid var(--field-border);
  border-radius: 12px;
  outline: none;
  color: var(--ink);
  background: var(--field);
  font: inherit;
  font-size: 14px;
  transition: border-color 150ms ease, box-shadow 150ms ease, background 150ms ease;
}

input::placeholder { color: #9aa6a1; }
input:focus { border-color: var(--primary); box-shadow: 0 0 0 4px var(--focus); background: #fff; }
input[aria-invalid="true"] { border-color: var(--danger); }

.login-error { min-height: 20px; margin: 12px 0 8px; color: var(--danger); font-size: 13px; line-height: 20px; }

button {
  position: relative;
  height: 48px;
  border: 0;
  border-radius: 12px;
  color: #fff;
  background: var(--primary);
  font: inherit;
  font-size: 15px;
  font-weight: 500;
  cursor: pointer;
  transition: background 150ms ease, transform 150ms ease, opacity 150ms ease;
}

button:active:not(:disabled) { transform: translateY(1px); }
button:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
button:disabled { cursor: wait; opacity: 0.72; }
.button-loading { display: none; }
form[data-loading="true"] .button-label { display: none; }
form[data-loading="true"] .button-loading { display: inline; }

footer { margin-top: 32px; color: var(--muted); font-size: 12px; text-align: center; letter-spacing: 0.08em; }

@media (prefers-color-scheme: dark) {
  :root {
    --card: rgba(17, 32, 27, 0.92);
    --card-border: rgba(255, 255, 255, 0.14);
    --ink: #eef5f1;
    --muted: #a8b6b0;
    --field: rgba(8, 20, 16, 0.72);
    --field-border: #415149;
    --primary: #36a579;
    --primary-hover: #2d936b;
    --danger: #ff8a80;
    --focus: rgba(54, 165, 121, 0.28);
  }
  input:focus { background: rgba(8, 20, 16, 0.9); }
  input::placeholder { color: #7f8d87; }
}

@media (max-width: 760px) {
  body::before { background: rgba(6, 27, 20, 0.48); }
  .login-shell { display: flex; align-items: center; justify-content: center; min-height: 100dvh; padding: 20px; }
  .brand-story { display: none; }
  .mobile-brand { display: flex; }
  .login-card { max-width: 440px; padding: 30px 24px; border-radius: 20px; }
  .login-card h2 { font-size: 25px; }
}

@media (max-height: 650px) {
  .login-shell { align-items: start; }
  .login-card { margin: 12px 0; }
  .brand-story { padding-bottom: 0; }
}

@media (hover: hover) {
  input:hover { border-color: #aab8b2; }
  button:hover:not(:disabled) { background: var(--primary-hover); }
}

@media (pointer: coarse) {
  input { font-size: 16px; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { scroll-behavior: auto !important; transition: none !important; }
}
`

/** Same-origin form submission and localized inline feedback behavior. */
export const LOGIN_PAGE_JAVASCRIPT = `(() => {
  const form = document.querySelector('#login-form');
  const username = document.querySelector('#username');
  const password = document.querySelector('#password');
  const button = document.querySelector('#login-button');
  const error = document.querySelector('#login-error');
  if (!(form instanceof HTMLFormElement) || !(username instanceof HTMLInputElement)
    || !(password instanceof HTMLInputElement) || !(button instanceof HTMLButtonElement)
    || !(error instanceof HTMLElement)) return;

  const message = (code) => {
    if (code === 'invalid-credentials') return form.dataset.invalid;
    if (code === 'invalid-input') return form.dataset.invalidInput;
    if (code === 'thingsboard-unavailable') return form.dataset.unavailable;
    return form.dataset.failed;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.textContent = '';
    username.removeAttribute('aria-invalid');
    password.removeAttribute('aria-invalid');
    if (username.value.trim() === '' || password.value === '') {
      error.textContent = message('invalid-input') || '';
      if (username.value.trim() === '') username.setAttribute('aria-invalid', 'true');
      if (password.value === '') password.setAttribute('aria-invalid', 'true');
      return;
    }
    form.dataset.loading = 'true';
    button.disabled = true;
    try {
      const response = await fetch('./auth/thingsboard/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: username.value.trim(), password: password.value }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || typeof result.completionUrl !== 'string') {
        error.textContent = message(result.code) || '';
        password.select();
        return;
      }
      window.location.assign(result.completionUrl);
    } catch {
      error.textContent = message('thingsboard-unavailable') || '';
    } finally {
      form.dataset.loading = 'false';
      button.disabled = false;
    }
  });
})();
`
