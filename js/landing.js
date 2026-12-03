(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    const Store = window.VoziaStore;

    initHeaderAuthState();
    window.addEventListener('storage', initHeaderAuthState);

    const dl = document.getElementById('cities-datalist') || document.getElementById('app-cities-datalist');
    if (dl && Store && Store.BG_CITIES) {
      dl.innerHTML = Object.keys(Store.BG_CITIES)
        .map((c) => `<option value="${Store.escapeHTML(c)}"></option>`)
        .join('');
    }

    const dateInput =
      document.getElementById('search-date') ||
      document.getElementById('landing-date') ||
      document.querySelector('input[type="date"]');

    if (dateInput) {
      const todayISO =
        Store && typeof Store.getOffsetDate === 'function'
          ? Store.getOffsetDate(0)
          : new Date().toISOString().split('T')[0];

      const setPlaceholderMode = () => {
        if (!dateInput.value) {
          dateInput.type = 'text';
          dateInput.readOnly = true;
          dateInput.placeholder = 'Избери дата';
        }
      };

      const openCalendarPicker = () => {
        dateInput.readOnly = false;
        if (dateInput.type !== 'date') {
          dateInput.type = 'date';
        }
        dateInput.min = todayISO;
        if (typeof dateInput.showPicker === 'function') {
          try {
            dateInput.showPicker();
          } catch (_) {}
        }
      };

      dateInput.style.cursor = 'pointer';
      setPlaceholderMode();

      dateInput.addEventListener('click', openCalendarPicker);
      dateInput.addEventListener('focus', openCalendarPicker);
      dateInput.addEventListener('blur', setPlaceholderMode);

      dateInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Tab') e.preventDefault();
      });
      dateInput.addEventListener('beforeinput', (e) => e.preventDefault());
      dateInput.addEventListener('paste', (e) => e.preventDefault());
      dateInput.addEventListener('drop', (e) => e.preventDefault());
    }

    const searchForm = document.getElementById('landing-search-form') || document.getElementById('hero-search-form');
    if (searchForm) {
      searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const from = (document.getElementById('search-from') || document.getElementById('landing-from'))?.value.trim() || '';
        const to = (document.getElementById('search-to') || document.getElementById('landing-to'))?.value.trim() || '';
        const date = dateInput ? dateInput.value : '';
        const seats = (document.getElementById('search-seats') || document.getElementById('landing-seats'))?.value || '1';
        const params = new URLSearchParams();
        if (from) params.set('from', from);
        if (to) params.set('to', to);
        if (date) params.set('date', date);
        if (seats) params.set('seats', seats);
        const qs = params.toString();
        window.location.href = qs ? `app.html?${qs}` : 'app.html';
      });
    }

    initPopularRoutesAnimations();
    initSavingsCalculator();
    initFaqAccordion();

    document.querySelectorAll('[data-route-from][data-route-to]').forEach((el) => {
      if (el.dataset.routeBound) return;
      el.dataset.routeBound = '1';
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const params = new URLSearchParams({
          from: el.dataset.routeFrom,
          to: el.dataset.routeTo
        });
        window.location.href = `app.html?${params.toString()}`;
      });
    });
  });

  function readStoredSessionUser() {
    const Store = window.VoziaStore;
    if (Store && typeof Store.getCurrentUser === 'function') {
      const u = Store.getCurrentUser();
      if (u) return u;
    }
    try {
      const token = localStorage.getItem('vozia_token_v1');
      const raw = localStorage.getItem('vozia_user_v1');
      if (!token || !raw) return null;
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function initHeaderAuthState() {
    const header = document.querySelector('header, nav');
    if (!header) return;

    const buttons = Array.from(header.querySelectorAll('a, button'));
    const loginBtn =
      document.getElementById('landing-login-btn') ||
      buttons.find((el) => el.textContent.trim() === 'Вход');

    if (!loginBtn) return;

    const existingProfileBtn = document.getElementById('landing-profile-btn');
    const user = readStoredSessionUser();

    if (!user) {
      loginBtn.style.display = '';
      if (existingProfileBtn) existingProfileBtn.remove();
      return;
    }

    // Скриваме бутона „Вход“
    loginBtn.style.display = 'none';

    const displayName = (user.name || user.full_name || user.username || 'Профил').trim();
    const initials = displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'V';

    let profileBtn = existingProfileBtn;
    if (!profileBtn) {
      profileBtn = document.createElement('a');
      profileBtn.id = 'landing-profile-btn';
      profileBtn.href ='profile.html';
      profileBtn.className = loginBtn.className;
      profileBtn.style.display = 'inline-flex';
      profileBtn.style.alignItems = 'center';
      profileBtn.style.gap = '8px';
      loginBtn.parentNode.insertBefore(profileBtn, loginBtn.nextSibling);
    }

    profileBtn.innerHTML = `
      <span style="width:24px;height:24px;border-radius:999px;background:#059669;color:#fff;font-size:0.75rem;font-weight:700;display:inline-flex;align-items:center;justify-content:center;">${initials}</span>
      <span>Профил</span>
    `;

    // Проверяваме в бекенда дали токенът още е валиден
    const Store = window.VoziaStore;
    if (Store && typeof Store.syncProfile === 'function' && !header.dataset.sessionChecked) {
      header.dataset.sessionChecked = '1';
      Store.syncProfile().then((freshUser) => {
        if (!freshUser) {
          loginBtn.style.display = '';
          const btn = document.getElementById('landing-profile-btn');
          if (btn) btn.remove();
        }
      });
    }
  }

  function initPopularRoutesAnimations() {
    const heading = Array.from(document.querySelectorAll('h1, h2, h3')).find((h) =>
      h.textContent.includes('Най-търсените маршрути')
    );
    if (!heading) return;

    const section = heading.closest('section') || heading.parentElement;
    if (!section) return;

    if (!document.getElementById('vozia-routes-fx')) {
      const style = document.createElement('style');
      style.id = 'vozia-routes-fx';
      style.textContent = `
        .vozia-routes-section {
          position: relative;
          overflow: hidden;
        }
        .vozia-routes-bg-fx {
          position: absolute;
          inset: 0;
          pointer-events: none;
          z-index: 0;
          overflow: hidden;
        }
        .vozia-routes-bg-fx .orb-1,
        .vozia-routes-bg-fx .orb-2 {
          position: absolute;
          border-radius: 999px;
          filter: blur(55px);
          opacity: 0.35;
          animation: voziaFloatOrb 9s ease-in-out infinite alternate;
        }
        .vozia-routes-bg-fx .orb-1 {
          width: 280px;
          height: 280px;
          background: radial-gradient(circle, rgba(16, 185, 129, 0.45), transparent 70%);
          top: -40px;
          left: 8%;
        }
        .vozia-routes-bg-fx .orb-2 {
          width: 320px;
          height: 320px;
          background: radial-gradient(circle, rgba(5, 150, 105, 0.35), transparent 70%);
          bottom: -60px;
          right: 8%;
          animation-delay: -4s;
        }
        .vozia-route-svg {
          position: absolute;
          top: 18px;
          left: 50%;
          transform: translateX(-50%);
          width: min(1100px, 100%);
          height: 180px;
          opacity: 0.45;
        }
        .vozia-route-dash {
          stroke-dasharray: 10 10;
          animation: voziaDashFlow 18s linear infinite;
        }
        .vozia-badge-pulse {
          position: relative;
          display: inline-flex !important;
          align-items: center;
          gap: 8px;
          box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.45);
          animation: voziaBadgeGlow 2.6s infinite;
        }
        .vozia-badge-pulse::before {
          content: '';
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #10b981;
          box-shadow: 0 0 10px #10b981;
          animation: voziaDotBlink 1.4s ease-in-out infinite;
        }
        .vozia-title-entrance {
          animation: voziaTitlePop 0.8s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .vozia-fallback-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
          gap: 18px;
          max-width: 1120px;
          margin: 34px auto 0;
          padding: 0 20px;
          position: relative;
          z-index: 1;
        }
        .vozia-fx-card {
          position: relative;
          overflow: hidden;
          opacity: 1 !important;
          visibility: visible !important;
          transform-style: preserve-3d;
          will-change: transform;
          transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
                      box-shadow 0.28s ease,
                      border-color 0.28s ease;
          cursor: pointer;
        }
        .vozia-fx-card.vozia-card-enter {
          animation: voziaCardSpringIn 0.72s cubic-bezier(0.22, 1, 0.36, 1) both;
          animation-delay: var(--stagger, 0ms);
        }
        .vozia-fx-card::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: inherit;
          background: radial-gradient(
            320px circle at var(--mx, 50%) var(--my, 50%),
            rgba(16, 185, 129, 0.16),
            transparent 65%
          );
          opacity: 0;
          transition: opacity 0.25s ease;
          pointer-events: none;
          z-index: 1;
        }
        .vozia-fx-card::after {
          content: '';
          position: absolute;
          top: 0;
          left: -120%;
          width: 65%;
          height: 100%;
          background: linear-gradient(
            105deg,
            transparent 20%,
            rgba(255, 255, 255, 0.55) 50%,
            transparent 80%
          );
          transform: skewX(-20deg);
          transition: left 0.65s ease;
          pointer-events: none;
          z-index: 2;
        }
        .vozia-fx-card:hover::before {
          opacity: 1;
        }
        .vozia-fx-card:hover::after {
          left: 150%;
        }
        .vozia-fx-card:hover {
          border-color: rgba(16, 185, 129, 0.65) !important;
          box-shadow: 0 18px 38px -12px rgba(5, 150, 105, 0.24),
                      0 6px 16px -4px rgba(15, 23, 42, 0.08) !important;
        }
        .vozia-fx-card .vozia-arrow-anim {
          display: inline-block;
          transition: transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        .vozia-fx-card:hover .vozia-arrow-anim {
          transform: translateX(6px) scale(1.15);
        }
        .vozia-built-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 18px;
          padding: 20px 22px;
          text-decoration: none;
          color: #0f172a;
          display: flex;
          flex-direction: column;
          gap: 12px;
          box-shadow: 0 4px 14px rgba(15, 23, 42, 0.04);
        }
        @keyframes voziaFloatOrb {
          0% { transform: translate(0, 0) scale(1); }
          100% { transform: translate(28px, -18px) scale(1.12); }
        }
        @keyframes voziaDashFlow {
          to { stroke-dashoffset: -400; }
        }
        @keyframes voziaBadgeGlow {
          0%, 100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.35); }
          50% { box-shadow: 0 0 0 8px rgba(16, 185, 129, 0); }
        }
        @keyframes voziaDotBlink {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.45; transform: scale(0.8); }
        }
        @keyframes voziaTitlePop {
          from { opacity: 0; transform: translateY(18px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes voziaCardSpringIn {
          from {
            opacity: 0;
            transform: translateY(28px) scale(0.95);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
      `;
      document.head.appendChild(style);
    }

    section.classList.add('vozia-routes-section');

    if (!section.querySelector('.vozia-routes-bg-fx')) {
      const bgFx = document.createElement('div');
      bgFx.className = 'vozia-routes-bg-fx';
      bgFx.innerHTML = `
        <div class="orb-1"></div>
        <div class="orb-2"></div>
        <svg class="vozia-route-svg" viewBox="0 0 1100 180" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path class="vozia-route-dash" d="M 40 130 Q 290 15, 550 95 T 1060 55" stroke="#10b981" stroke-width="2.2" stroke-linecap="round"/>
          <circle cx="40" cy="130" r="5" fill="#10b981"/>
          <circle cx="550" cy="95" r="5" fill="#059669"/>
          <circle cx="1060" cy="55" r="5" fill="#10b981"/>
        </svg>
      `;
      section.insertBefore(bgFx, section.firstChild);
    }

    Array.from(section.children).forEach((child) => {
      if (!child.classList.contains('vozia-routes-bg-fx')) {
        child.style.position = 'relative';
        child.style.zIndex = '1';
      }
    });

    const pill = Array.from(section.querySelectorAll('span, div, p')).find(
      (el) => el.children.length === 0 && el.textContent.includes('ПОПУЛЯРНИ НАПРАВЛЕНИЯ')
    );
    if (pill) pill.classList.add('vozia-badge-pulse');
    heading.classList.add('vozia-title-entrance');

    let cards = Array.from(
      section.querySelectorAll('[data-route-from], .route-card, .popular-route-card, a[href*="app.html?"]')
    );

    if (cards.length === 0) {
      const popularRoutes = [
        { from: 'София', to: 'Варна', km: '440 км', time: '5 ч. 10 мин', price: '22 €', rides: '14 пътувания' },
        { from: 'София', to: 'Пловдив', km: '145 км', time: '1 ч. 40 мин', price: '9 €', rides: '28 пътувания' },
        { from: 'София', to: 'Бургас', km: '385 км', time: '3 ч. 50 мин', price: '19 €', rides: '19 пътувания' },
        { from: 'Варна', to: 'Бургас', km: '130 км', time: '1 ч. 55 мин', price: '8 €', rides: '11 пътувания' },
        { from: 'София', to: 'Велико Търново', km: '225 км', time: '2 ч. 45 мин', price: '13 €', rides: '16 пътувания' },
        { from: 'Пловдив', to: 'Варна', km: '375 км', time: '4 ч. 20 мин', price: '18 €', rides: '9 пътувания' }
      ];

      const grid = document.createElement('div');
      grid.className = 'vozia-fallback-grid';
      grid.innerHTML = popularRoutes
        .map(
          (r) => `
            <a href="app.html?from=${encodeURIComponent(r.from)}&to=${encodeURIComponent(r.to)}"
               class="vozia-built-card"
               data-route-from="${r.from}"
               data-route-to="${r.to}">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:0.78rem; font-weight:700; color:#059669; background:#ecfdf5; padding:4px 10px; border-radius:999px;">
                  ⚡ ${r.rides}
                </span>
                <span style="font-size:1.15rem; font-weight:800; color:#0f172a;">от ${r.price}</span>
              </div>
              <div style="font-size:1.15rem; font-weight:800; display:flex; align-items:center; gap:8px;">
                <span>${r.from}</span>
                <span class="vozia-arrow-anim" style="color:#10b981;">→</span>
                <span>${r.to}</span>
              </div>
              <div style="display:flex; justify-content:space-between; font-size:0.84rem; color:#64748b; border-top:1px solid #f1f5f9; padding-top:10px;">
                <span>🛣️ ${r.km} · ⏱️ ${r.time}</span>
                <span style="color:#059669; font-weight:700;">Виж места →</span>
              </div>
            </a>
          `
        )
        .join('');

      section.appendChild(grid);
      cards = Array.from(grid.querySelectorAll('.vozia-built-card'));
    }

    cards.forEach((card, idx) => {
      card.classList.add('vozia-fx-card');
      card.style.setProperty('--stagger', `${idx * 85}ms`);

      card.addEventListener('mousemove', (e) => {
        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const rx = ((y / rect.height) - 0.5) * -7;
        const ry = ((x / rect.width) - 0.5) * 9;

        card.style.setProperty('--mx', `${x}px`);
        card.style.setProperty('--my', `${y}px`);
        card.style.transform = `perspective(700px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-5px)`;
      });

      card.addEventListener('mouseleave', () => {
        card.style.transform = 'perspective(700px) rotateX(0deg) rotateY(0deg) translateY(0px)';
      });
    });

    const triggerCardsEntrance = () => {
      cards.forEach((card) => card.classList.add('vozia-card-enter'));
    };

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              triggerCardsEntrance();
              observer.disconnect();
            }
          });
        },
        { threshold: 0.12 }
      );
      observer.observe(section);
    } else {
      triggerCardsEntrance();
    }
  }

  function getApproxTripsTier(slider) {
    const min = Number(slider.min || 1);
    const max = Number(slider.max || 20);
    const val = Number(slider.value || 4);
    const pct = (val - min) / Math.max(1, max - min);

    if (pct <= 0.15) return { label: '1–2 пътувания', avgTrips: 2 };
    if (pct <= 0.35) return { label: 'около 3–5 пътувания', avgTrips: 4 };
    if (pct <= 0.60) return { label: 'около 6–9 пътувания', avgTrips: 8 };
    if (pct <= 0.82) return { label: 'около 10–14 пътувания', avgTrips: 12 };
    return { label: '15+ пътувания', avgTrips: 16 };
  }

  function initSavingsCalculator() {
    const routeSelect =
      document.getElementById('calc-route') ||
      document.getElementById('calculator-route') ||
      Array.from(document.querySelectorAll('select')).find((sel) =>
        Array.from(sel.options).some((o) => /км|km/i.test(o.textContent))
      );

    if (!routeSelect) return;

    let calcRoot = routeSelect.parentElement;
    while (calcRoot && calcRoot !== document.body) {
      const txt = calcRoot.textContent || '';
      if (
        calcRoot.querySelectorAll('input[type="range"]').length >= 2 &&
        (txt.includes('СПЕСТЯВАНЕ') || txt.includes('на пътуване') || txt.includes('Предложи пътуване'))
      ) {
        break;
      }
      calcRoot = calcRoot.parentElement;
    }
    if (!calcRoot || calcRoot === document.body) return;

    const sliders = calcRoot.querySelectorAll('input[type="range"]');
    const seatsSlider = sliders[0];
    const tripsSlider = sliders[1];
    if (!seatsSlider || !tripsSlider) return;

    const findSliderLabel = (slider, keyword) => {
      let box = slider.parentElement;
      while (box && box !== calcRoot) {
        const lbl = Array.from(box.querySelectorAll('label, div, p, span')).find(
          (el) =>
            el !== slider &&
            !el.contains(slider) &&
            el.textContent.includes(keyword) &&
            !Array.from(el.children).some((ch) => ch.textContent.includes(keyword))
        );
        if (lbl) return lbl;
        box = box.parentElement;
      }
      return null;
    };

    const seatsLabel = findSliderLabel(seatsSlider, 'Свободни места');
    const tripsLabel = findSliderLabel(tripsSlider, 'Пътувания на месец');

    const leafNodes = Array.from(calcRoot.querySelectorAll('*')).filter(
      (el) =>
        el.children.length === 0 &&
        !['SELECT', 'OPTION', 'BUTTON', 'A', 'INPUT', 'SCRIPT'].includes(el.tagName)
    );

    let monthlyEl =
      document.getElementById('calc-monthly') ||
      document.getElementById('calc-savings') ||
      document.getElementById('calc-amount') ||
      document.getElementById('calc-result') ||
      document.getElementById('calc-total') ||
      leafNodes.find((el) => /^~?\s*\d[\d\s.,]*\s*€\s*$/.test(el.textContent.trim()));

    let monthlyHasOwnEuro = true;
    if (!monthlyEl) {
      monthlyEl = leafNodes.find(
        (el) =>
          /^\s*\d[\d\s.,]*\s*$/.test(el.textContent.trim()) &&
          el.parentElement &&
          el.parentElement.textContent.includes('€')
      );
      if (monthlyEl) monthlyHasOwnEuro = false;
    }

    const perTripEl =
      document.getElementById('calc-per-trip') ||
      document.getElementById('calc-subtitle') ||
      document.getElementById('calc-detail') ||
      leafNodes.find((el) => el.textContent.includes('на пътуване')) ||
      Array.from(calcRoot.querySelectorAll('p, div, span')).find(
        (el) =>
          el.textContent.includes('на пътуване') &&
          !Array.from(el.children).some((c) => c.textContent.includes('на пътуване'))
      );

    const getSelectedKm = () => {
      const opt = routeSelect.options[routeSelect.selectedIndex];
      if (!opt) return 440;
      const attrKm = Number(opt.dataset.km || opt.value);
      if (!Number.isNaN(attrKm) && attrKm > 0) return attrKm;
      const match = opt.textContent.match(/(\d+)\s*(?:км|km)/i);
      return match ? Number(match[1]) : 440;
    };

    const updateCalculator = () => {
      const km = getSelectedKm();
      const seats = Math.max(1, Number(seatsSlider.value) || 1);
      const tier = getApproxTripsTier(tripsSlider);

      const perTrip = Math.round(km * 0.05 * seats);
      const monthly = perTrip * tier.avgTrips;

      const seatText = `${seats} ${seats === 1 ? 'място' : 'места'}`;
      if (seatsLabel) {
        seatsLabel.innerHTML = `Свободни места, които споделяш: <strong>${seatText}</strong>`;
      }

      if (tripsLabel) {
        tripsLabel.innerHTML = `Пътувания на месец: <strong>${tier.label}</strong>`;
      }

      if (monthlyEl) {
        monthlyEl.textContent = monthlyHasOwnEuro ? `${monthly} €` : `${monthly}`;
      }

      if (perTripEl) {
        const passengerWord = seats === 1 ? 'пътник' : 'пътници';
        perTripEl.textContent = `Около ${perTrip} € на пътуване при ${seats} ${passengerWord}`;
      }
    };

    routeSelect.addEventListener('change', updateCalculator);
    seatsSlider.addEventListener('input', updateCalculator);
    seatsSlider.addEventListener('change', updateCalculator);
    tripsSlider.addEventListener('input', updateCalculator);
    tripsSlider.addEventListener('change', updateCalculator);

    updateCalculator();
  }

  function initFaqAccordion() {
    let items = Array.from(document.querySelectorAll('.faq-item, [data-faq-item]'));

    if (!items.length) {
      const heading = Array.from(document.querySelectorAll('h1, h2, h3')).find((h) =>
        h.textContent.includes('Имаш въпроси')
      );
      const section = heading ? heading.closest('section, div') : null;
      if (section) {
        const candidates = Array.from(section.querySelectorAll('div, article')).filter((el) => {
          const hasBtn = el.querySelector('button, .faq-question, h3, h4');
          const hasP = el.querySelector('p, .faq-answer');
          return hasBtn && hasP && el.children.length <= 3;
        });
        if (candidates.length >= 2) items = candidates;
      }
    }

    items.forEach((item) => {
      const trigger =
        item.querySelector('.faq-question, .faq-header, button') || item.firstElementChild;
      const answer =
        item.querySelector('.faq-answer, .faq-body, .faq-content, p') || item.lastElementChild;

      if (!trigger || !answer || trigger === answer) return;

      trigger.style.cursor = 'pointer';

      const setItemState = (isOpen) => {
        item.classList.toggle('active', isOpen);
        item.classList.toggle('open', isOpen);
        trigger.classList.toggle('active', isOpen);
        trigger.classList.toggle('open', isOpen);
        trigger.setAttribute('aria-expanded', String(isOpen));

        if (isOpen) {
          answer.classList.remove('hidden');
          if (answer.style.display === 'none') answer.style.display = '';
          if (answer.offsetHeight === 0) {
            answer.style.display = 'block';
          }
        } else {
          if (answer.style.display === 'block') answer.style.display = '';
          if (answer.offsetHeight > 0) {
            answer.style.display = 'none';
          }
        }
      };

      const initiallyOpen =
        item.classList.contains('active') ||
        item.classList.contains('open') ||
        answer.offsetHeight > 0;

      setItemState(initiallyOpen);

      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        const currentlyOpen =
          item.classList.contains('active') || item.classList.contains('open');
        setItemState(!currentlyOpen);
      });
    });
  }
})();