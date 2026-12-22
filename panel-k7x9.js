/* =========================================================
   arakesit 3D — Şifreli Yönetici Paneli
   - Doğrudan link erişimine karşı gizli kapı (404 kalkanı)
   - Google Apps Script sunucu tarafı şifre doğrulaması
   - XSS korumalı DOM oluşturma (sıfır innerHTML)
   ========================================================= */
(() => {
  'use strict';

  if (window.top !== window.self) {
    document.documentElement.hidden = true;
    return;
  }

  const $ = (s) => document.querySelector(s);
  const GATE_KEY = 'arakesit3d_panel_gate';
  const SESSION_KEY = 'arakesit3d_panel_auth';
  const LOCAL_REVIEWS_KEY = 'arakesit3d_local_reviews_v1';
  const GATE_TTL_MS = 10 * 60 * 1000; // 10 dakika

  // Yerel test modu şifre özeti ("arakesit2026" — sadece apiUrl boşken geçerlidir)
  const LOCAL_TEST_HASH = '748150b62ab6c241927977cf811ad3ef404b183207036cb324e59a1096e75cf3';

  const decoyView = $('#decoy-404');
  const loginView = $('#login-view');
  const dashView = $('#dashboard-view');
  const loginModeNote = $('#login-mode-note');
  const loginForm = $('#login-form');
  const passInput = $('#admin-pass');
  const togglePassBtn = $('#toggle-pass');
  const loginErr = $('#login-err');
  const loginBtn = $('#login-btn');

  const modePill = $('#mode-pill');
  const refreshBtn = $('#refresh-btn');
  const exportBtn = $('#export-btn');
  const logoutBtn = $('#logout-btn');
  const searchInput = $('#search-input');
  const sortSelect = $('#sort-select');
  const filterBtns = document.querySelectorAll('[data-filter]');
  const dashStatus = $('#dash-status');
  const reviewsList = $('#reviews-list');
  const emptyState = $('#empty-state');

  const delDialog = $('#confirm-delete-dialog');
  const delDesc = $('#del-desc');
  const delCancel = $('#del-cancel');
  const delConfirm = $('#del-confirm');

  const apiUrl = () => (window.ARAKESIT_CONFIG?.apiUrl || '').trim();
  const isLive = () => Boolean(apiUrl());

  let currentPassword = '';
  let allReviews = [];
  let activeFilter = 'all';
  let pendingDeleteId = null;

  /* ---------- Yardımcılar ---------- */
  async function sha256Hex(str) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function hasGateAccess() {
    if (sessionStorage.getItem(SESSION_KEY)) return true;
    const ts = Number(sessionStorage.getItem(GATE_KEY) || 0);
    return ts > 0 && Date.now() - ts < GATE_TTL_MS;
  }

  function unlockGate() {
    sessionStorage.setItem(GATE_KEY, String(Date.now()));
    showLogin();
  }

  function showDecoy() {
    decoyView.hidden = false;
    loginView.hidden = true;
    dashView.hidden = true;
    document.title = '404 — Sayfa bulunamadı';
  }

  function showLogin() {
    decoyView.hidden = true;
    loginView.hidden = false;
    dashView.hidden = true;
    loginModeNote.hidden = isLive();
    document.title = 'arakesit 3D — Yönetim';
    passInput.focus();
  }

  function showDashboard() {
    decoyView.hidden = true;
    loginView.hidden = true;
    dashView.hidden = false;
    modePill.textContent = isLive() ? '● Canlı · Google Sheets' : '● Yerel Test Modu';
    modePill.classList.toggle('mode-pill--live', isLive());
    document.title = 'arakesit 3D — Değerlendirmeler';
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso || '');
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  }

  let statusTimer = 0;
  function flashStatus(msg) {
    dashStatus.textContent = msg;
    clearTimeout(statusTimer);
    if (msg) statusTimer = setTimeout(() => { dashStatus.textContent = ''; }, 3500);
  }

  /* ---------- API / Yerel Veri Katmanı ---------- */
  async function apiCall(payload) {
    if (isLive()) {
      const res = await fetch(apiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sunucu yanıt vermedi.');
      return data;
    }

    // Yerel test modu
    const hash = await sha256Hex(String(payload.password || ''));
    if (hash !== LOCAL_TEST_HASH) {
      return { ok: false, error: 'Test şifresi hatalı. (Yerel mod şifresi: arakesit2026)' };
    }

    const list = JSON.parse(localStorage.getItem(LOCAL_REVIEWS_KEY) || '[]');
    if (payload.action === 'list') {
      return { ok: true, reviews: list };
    }
    if (payload.action === 'toggleRead') {
      const next = list.map((r) => (r.id === payload.id ? { ...r, read: Boolean(payload.read) } : r));
      localStorage.setItem(LOCAL_REVIEWS_KEY, JSON.stringify(next));
      return { ok: true };
    }
    if (payload.action === 'delete') {
      const next = list.filter((r) => r.id !== payload.id);
      localStorage.setItem(LOCAL_REVIEWS_KEY, JSON.stringify(next));
      return { ok: true };
    }
    return { ok: false, error: 'Geçersiz işlem.' };
  }

  /* ---------- KPI & Liste Çizimi (Sıfır innerHTML) ---------- */
  function updateKpis() {
    const total = allReviews.length;
    const unread = allReviews.filter((r) => !r.read).length;
    const consent = allReviews.filter((r) => r.publishConsent).length;

    $('#kpi-total').textContent = String(total);
    $('#kpi-unread').textContent = `${unread} okunmamış`;
    $('#kpi-consent').textContent = `${consent} / ${total}`;

    const setBar = (idBar, idVal, val) => {
      const pct = total ? Math.round((val / 5) * 100) : 0;
      $(idBar).style.setProperty('--w', pct + '%');
      $(idVal).textContent = total ? val.toFixed(1) : '—';
    };

    if (!total) {
      $('#kpi-avg').textContent = '—';
      setBar('#bar-process', '#val-process', 0);
      setBar('#bar-design', '#val-design', 0);
      setBar('#bar-print', '#val-print', 0);
      return;
    }

    const avgProcess = allReviews.reduce((s, r) => s + Number(r.process || 0), 0) / total;
    const avgDesign = allReviews.reduce((s, r) => s + Number(r.design || 0), 0) / total;
    const avgPrint = allReviews.reduce((s, r) => s + Number(r.print || 0), 0) / total;
    const overall = (avgProcess + avgDesign + avgPrint) / 3;

    $('#kpi-avg').textContent = overall.toFixed(2);
    setBar('#bar-process', '#val-process', avgProcess);
    setBar('#bar-design', '#val-design', avgDesign);
    setBar('#bar-print', '#val-print', avgPrint);
  }

  function makeEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function renderReviews() {
    const q = searchInput.value.trim().toLowerCase();
    const sort = sortSelect.value;

    let items = allReviews.filter((r) => {
      if (activeFilter === 'unread' && r.read) return false;
      if (activeFilter === 'consent' && !r.publishConsent) return false;
      if (activeFilter === 'five' && Number(r.avg) < 4.99) return false;
      if (q) {
        const hay = `${r.name} ${r.service} ${r.comment}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    items = [...items].sort((a, b) => {
      if (sort === 'highest') return Number(b.avg) - Number(a.avg);
      if (sort === 'lowest') return Number(a.avg) - Number(b.avg);
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });

    reviewsList.replaceChildren();
    emptyState.hidden = items.length > 0;

    const frag = document.createDocumentFragment();
    for (const r of items) {
      const card = makeEl('article', r.read ? 'rv-card' : 'rv-card rv-card--unread');

      // Üst satır: isim + tarih + hizmet + KVKK yayın izni
      const top = makeEl('div', 'rv-card__top');
      const who = makeEl('div', 'rv-card__who');
      const nameRow = makeEl('div', 'rv-card__name');
      if (!r.read) nameRow.append(makeEl('span', 'unread-dot'));
      nameRow.append(document.createTextNode(r.name));
      who.append(nameRow);

      const meta = makeEl('div', 'rv-card__meta');
      meta.append(makeEl('span', '', formatDate(r.date)));
      meta.append(makeEl('span', 'tag tag--service', r.service));
      who.append(meta);
      top.append(who);

      const consentTag = makeEl(
        'span',
        r.publishConsent ? 'tag tag--consent' : 'tag tag--private',
        r.publishConsent ? '✓ Yayın İzni Var' : 'Gizli · Sadece İç Kullanım'
      );
      top.append(consentTag);
      card.append(top);

      // Puan rozetleri
      const scores = makeEl('div', 'rv-scores');
      const addScore = (label, val, extraClass = '') => {
        const chip = makeEl('span', `score-chip ${extraClass}`.trim());
        chip.append(document.createTextNode(label + ' '));
        chip.append(makeEl('strong', '', val));
        scores.append(chip);
      };
      addScore('İş Süreci', `${r.process}/5`);
      addScore('Tasarım', `${r.design}/5`);
      addScore('Baskı', `${r.print}/5`);
      const avgNum = Number(r.avg || 0);
      addScore('Ortalama', `${avgNum.toFixed(1)}/5`, avgNum >= 4.99 ? 'score-chip--gold' : 'score-chip--avg');
      card.append(scores);

      // Yorum metni
      card.append(makeEl('p', 'rv-comment', r.comment));

      // Alt aksiyonlar
      const foot = makeEl('div', 'rv-card__foot');
      foot.append(makeEl('span', 'rv-id', r.id));

      const acts = makeEl('div', 'rv-card__actions');
      const readBtn = makeEl('button', 'btn btn--ghost btn--sm', r.read ? 'Okunmadı yap' : 'Okundu işaretle');
      readBtn.type = 'button';
      readBtn.addEventListener('click', () => handleToggleRead(r.id, !r.read, readBtn));

      const copyBtn = makeEl('button', 'btn btn--ghost btn--sm', 'Kopyala');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', () => handleCopy(r));

      const delBtn = makeEl('button', 'btn btn--danger-soft btn--sm', 'Sil (KVKK)');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => openDeleteModal(r));

      acts.append(readBtn, copyBtn, delBtn);
      foot.append(acts);
      card.append(foot);

      frag.append(card);
    }

    reviewsList.append(frag);
  }

  /* ---------- Aksiyonlar ---------- */
  async function loadReviews(silent = false) {
    if (!silent) flashStatus('Yükleniyor...');
    refreshBtn.disabled = true;
    try {
      const res = await apiCall({ action: 'list', password: currentPassword });
      if (!res.ok) {
        if (res.locked) logout();
        throw new Error(res.error || 'Veriler alınamadı.');
      }
      allReviews = Array.isArray(res.reviews) ? res.reviews : [];
      updateKpis();
      renderReviews();
      if (!silent) flashStatus('');
    } catch (err) {
      flashStatus(err?.message || 'Bağlantı hatası.');
    } finally {
      refreshBtn.disabled = false;
    }
  }

  async function handleToggleRead(id, nextRead, btn) {
    btn.disabled = true;
    try {
      const res = await apiCall({ action: 'toggleRead', password: currentPassword, id, read: nextRead });
      if (!res.ok) throw new Error(res.error || 'Güncellenemedi.');
      allReviews = allReviews.map((r) => (r.id === id ? { ...r, read: nextRead } : r));
      updateKpis();
      renderReviews();
    } catch (err) {
      flashStatus(err?.message || 'Güncelleme hatası.');
      btn.disabled = false;
    }
  }

  async function handleCopy(r) {
    const text = `“${r.comment}” — ${r.name} (${r.service})`;
    try {
      await navigator.clipboard.writeText(text);
      flashStatus(
        r.publishConsent
          ? 'Referans metni kopyalandı (yayın izni mevcut).'
          : 'Metin kopyalandı. Dikkat: Bu müşteri kamuya açık paylaşım izni vermemiş!'
      );
    } catch (_) {
      flashStatus('Panoya kopyalanamadı.');
    }
  }

  function openDeleteModal(r) {
    pendingDeleteId = r.id;
    delDesc.textContent = `${r.name} (${r.service}) kaydı kalıcı olarak silinecek. Bu işlem geri alınamaz.`;
    delDialog.showModal();
  }

  async function confirmDelete() {
    if (!pendingDeleteId) return;
    const id = pendingDeleteId;
    delConfirm.disabled = true;
    try {
      const res = await apiCall({ action: 'delete', password: currentPassword, id });
      if (!res.ok) throw new Error(res.error || 'Silme başarısız.');
      allReviews = allReviews.filter((r) => r.id !== id);
      updateKpis();
      renderReviews();
      delDialog.close();
      flashStatus('Kayıt kalıcı olarak silindi.');
    } catch (err) {
      flashStatus(err?.message || 'Silme hatası.');
    } finally {
      delConfirm.disabled = false;
      pendingDeleteId = null;
    }
  }

  function exportCsv() {
    if (!allReviews.length) {
      flashStatus('Dışa aktarılacak kayıt yok.');
      return;
    }
    const safeCsv = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const header = ['ID', 'Tarih', 'Isim', 'Hizmet', 'IsSureci', 'Tasarim', 'Baski', 'Ortalama', 'Yorum', 'KVKK', 'YayinIzni', 'Okundu'];
    const lines = [header.join(',')];
    for (const r of allReviews) {
      lines.push([
        r.id, r.date, r.name, r.service, r.process, r.design, r.print, r.avg, r.comment,
        r.kvkk ? 'Evet' : 'Hayir',
        r.publishConsent ? 'Evet' : 'Hayir',
        r.read ? 'Evet' : 'Hayir',
      ].map(safeCsv).join(','));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arakesit3d-degerlendirmeler-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function logout() {
    currentPassword = '';
    allReviews = [];
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(GATE_KEY);
    passInput.value = '';
    showLogin();
  }

  /* ---------- Olay Dinleyicileri ---------- */
  // 404 ekranındayken yedek gizli kilit açma (404 yazısına 5 tık veya Ctrl+Shift+L)
  const decoyCode = $('#decoy-code');
  if (decoyCode) {
    let taps = 0, timer = 0;
    decoyCode.addEventListener('click', () => {
      taps += 1;
      clearTimeout(timer);
      if (taps >= 5) { taps = 0; unlockGate(); return; }
      timer = setTimeout(() => { taps = 0; }, 1600);
    });
  }
  addEventListener('keydown', (e) => {
    if (!decoyView.hidden && e.ctrlKey && e.shiftKey && !e.altKey && (e.key === 'L' || e.key === 'l')) {
      e.preventDefault();
      unlockGate();
    }
  });

  // Şifre göster/gizle
  togglePassBtn.addEventListener('click', () => {
    const shown = passInput.type === 'text';
    passInput.type = shown ? 'password' : 'text';
    togglePassBtn.setAttribute('aria-pressed', String(!shown));
    togglePassBtn.setAttribute('aria-label', shown ? 'Şifreyi göster' : 'Şifreyi gizle');
  });

  // Giriş formu
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginErr.textContent = '';
    const pwd = passInput.value;
    if (!pwd) return;

    loginBtn.disabled = true;
    loginBtn.textContent = 'Kontrol ediliyor...';
    try {
      const res = await apiCall({ action: 'list', password: pwd });
      if (!res.ok) {
        loginErr.textContent = res.error || 'Şifre hatalı.';
        passInput.select();
        return;
      }
      currentPassword = pwd;
      sessionStorage.setItem(SESSION_KEY, pwd);
      allReviews = Array.isArray(res.reviews) ? res.reviews : [];
      showDashboard();
      updateKpis();
      renderReviews();
    } catch (err) {
      loginErr.textContent = err?.message || 'Sunucuya bağlanılamadı.';
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = 'Giriş Yap';
    }
  });

  refreshBtn.addEventListener('click', () => loadReviews(false));
  exportBtn.addEventListener('click', exportCsv);
  logoutBtn.addEventListener('click', logout);
  searchInput.addEventListener('input', renderReviews);
  sortSelect.addEventListener('change', renderReviews);

  filterBtns.forEach((b) => b.addEventListener('click', () => {
    activeFilter = b.dataset.filter;
    filterBtns.forEach((x) => x.classList.toggle('is-active', x === b));
    renderReviews();
  }));

  delCancel.addEventListener('click', () => delDialog.close());
  delConfirm.addEventListener('click', confirmDelete);

  // Safari light-dismiss fallback for delete dialog
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    delDialog.addEventListener('click', (e) => {
      if (e.target !== delDialog) return;
      const r = delDialog.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) delDialog.close();
    });
  }

  /* ---------- Başlatma ---------- */
  const savedPwd = sessionStorage.getItem(SESSION_KEY);
  if (savedPwd) {
    currentPassword = savedPwd;
    showDashboard();
    loadReviews(true);
  } else if (hasGateAccess()) {
    showLogin();
  } else {
    showDecoy();
  }
})();
