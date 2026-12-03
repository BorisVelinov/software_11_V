(function () {
  'use strict';

  // Улавяме инстанцията на MapLibre картата, за да даваме предложения спрямо текущия изглед
  if (window.maplibregl && window.maplibregl.Map && !window.maplibregl.Map.__voziaWrapped) {
    const OrigMap = window.maplibregl.Map;
    function WrappedMap(...args) {
      const instance = new OrigMap(...args);
      window.__voziaMap = instance;
      return instance;
    }
    WrappedMap.prototype = OrigMap.prototype;
    Object.setPrototypeOf(WrappedMap, OrigMap);
    WrappedMap.__voziaWrapped = true;
    window.maplibregl.Map = WrappedMap;
  }

  document.addEventListener('DOMContentLoaded', () => {
    injectAppFixStyles();
    initMapCitySuggestions();
    initAppDatePicker();
    initSeatsFilter();
    enforceDriverApprovalUI();
    initChatScrollFix();

    const observer = new MutationObserver(() => {
      enforceDriverApprovalUI();
      fixChatContainerLayout();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });

  function injectAppFixStyles() {
    if (document.getElementById('vozia-app-ui-fixes-css')) return;
    const style = document.createElement('style');
    style.id = 'vozia-app-ui-fixes-css';
    style.textContent = `
      /* Скриване на native datalist стрелката */
      input::-webkit-calendar-picker-indicator {
        cursor: pointer;
      }
      .vozia-no-datalist::-webkit-calendar-picker-indicator,
      .vozia-no-datalist::-webkit-list-button {
        display: none !important;
        opacity: 0 !important;
      }

      /* Панел с предложения спрямо картата */
      .vozia-map-suggest-box {
        position: fixed;
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 14px;
        box-shadow: 0 16px 36px -8px rgba(15, 23, 42, 0.18);
        z-index: 99999;
        overflow: hidden;
        padding: 6px;
        min-width: 240px;
        max-height: 290px;
        overflow-y: auto;
      }
      .vozia-map-suggest-header {
        font-size: 0.72rem;
        font-weight: 700;
        color: #64748b;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        padding: 6px 10px 4px;
      }
      .vozia-map-suggest-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 9px 11px;
        border-radius: 10px;
        cursor: pointer;
        font-size: 0.9rem;
        color: #0f172a;
        transition: background 0.15s ease;
      }
      .vozia-map-suggest-item:hover,
      .vozia-map-suggest-item.active {
        background: #ecfdf5;
      }
      .vozia-map-suggest-tag {
        font-size: 0.72rem;
        font-weight: 700;
        padding: 3px 8px;
        border-radius: 999px;
        white-space: nowrap;
      }
      .vozia-tag-route {
        background: #dcfce7;
        color: #166534;
      }
      .vozia-tag-visible {
        background: #e0f2fe;
        color: #075985;
      }
      .vozia-tag-city {
        background: #f1f5f9;
        color: #475569;
      }

      /* Микро-етикет "Над колко места" */
      .vozia-seats-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
      }
      .vozia-seats-mini-lbl {
        position: absolute;
        top: -8px;
        left: 12px;
        background: #ffffff;
        padding: 0 5px;
        font-size: 0.65rem;
        font-weight: 800;
        color: #059669;
        letter-spacing: 0.02em;
        pointer-events: none;
        line-height: 1;
        z-index: 2;
      }

      /* Банер за одобрение от шофьора */
      .vozia-approval-note {
        background: #fffbeb;
        border: 1px solid #fde68a;
        color: #92400e;
        border-radius: 12px;
        padding: 10px 13px;
        font-size: 0.83rem;
        font-weight: 600;
        margin-bottom: 12px;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      /* Фикс за височината и последния ред на чата */
      .vozia-chat-fixed-view {
        height: calc(100vh - 88px) !important;
        max-height: calc(100vh - 88px) !important;
        overflow: hidden !important;
        display: flex !important;
        flex-direction: column !important;
      }
      .vozia-chat-fixed-grid {
        flex: 1 1 auto !important;
        min-height: 0 !important;
        height: 100% !important;
        overflow: hidden !important;
      }
      .vozia-chat-fixed-pane {
        display: flex !important;
        flex-direction: column !important;
        height: 100% !important;
        min-height: 0 !important;
        overflow: hidden !important;
      }
      .vozia-chat-fixed-messages {
        flex: 1 1 auto !important;
        min-height: 0 !important;
        overflow-y: auto !important;
        padding-bottom: 22px !important;
        scroll-behavior: smooth;
      }
      .vozia-chat-fixed-input {
        flex-shrink: 0 !important;
        background: #ffffff !important;
        border-top: 1px solid #e2e8f0 !important;
        z-index: 4;
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================
     1. ПРЕДЛОЖЕНИЯ ЗА ОТ / ДО СПРЯМО КАРТАТА (БЕЗ DATALIST)
     ========================================================= */
  function initMapCitySuggestions() {
    const inputs = Array.from(document.querySelectorAll('input')).filter((inp) => {
      const ph = (inp.placeholder || '').toLowerCase();
      return ph.includes('от град') || ph.includes('до град');
    });

    if (!inputs.length) return;

    const dropdown = document.createElement('div');
    dropdown.className = 'vozia-map-suggest-box';
    dropdown.style.display = 'none';
    document.body.appendChild(dropdown);

    let activeInput = null;

    const getCitySuggestions = (query) => {
      const Store = window.VoziaStore;
      const citiesObj = (Store && Store.BG_CITIES) || {};
      const rides = (Store && Store.ridesCache) || [];
      const map = window.__voziaMap;

      // Броим активните маршрути на картата за всеки град
      const routeCounts = {};
      rides.forEach((r) => {
        if (r.from) routeCounts[r.from] = (routeCounts[r.from] || 0) + 1;
        if (r.to) routeCounts[r.to] = (routeCounts[r.to] || 0) + 1;
        if (Array.isArray(r.stops)) {
          r.stops.forEach((s) => {
            const name = typeof s === 'string' ? s : s.city || s.name;
            if (name) routeCounts[name] = (routeCounts[name] || 0) + 1;
          });
        }
      });

      let bounds = null;
      let center = null;
      if (map && typeof map.getBounds === 'function') {
        try {
          bounds = map.getBounds();
          center = map.getCenter();
        } catch (_) {}
      }

      const q = (query || '').trim().toLowerCase();
      const allNames = Array.from(new Set([...Object.keys(routeCounts), ...Object.keys(citiesObj)]));

      const enriched = allNames
        .filter((name) => !q || name.toLowerCase().includes(q))
        .map((name) => {
          const coords = citiesObj[name];
          const lat = coords ? (coords.lat ?? coords[1]) : null;
          const lng = coords ? (coords.lng ?? coords[0]) : null;

          let inView = false;
          let dist = 9999;

          if (bounds && lat != null && lng != null) {
            try {
              inView = bounds.contains([lng, lat]);
              if (center) {
                dist = Math.hypot(center.lng - lng, center.lat - lat);
              }
            } catch (_) {}
          }

          const activeRides = routeCounts[name] || 0;
          const startsWith = q && name.toLowerCase().startsWith(q) ? 1 : 0;

          return { name, activeRides, inView, dist, startsWith };
        });

      enriched.sort((a, b) => {
        if (b.startsWith !== a.startsWith) return b.startsWith - a.startsWith;
        if (b.activeRides !== a.activeRides) return b.activeRides - a.activeRides;
        if (Number(b.inView) !== Number(a.inView)) return Number(b.inView) - Number(a.inView);
        return a.dist - b.dist;
      });

      return enriched.slice(0, 6);
    };

    const renderSuggestions = (inp) => {
      const list = getCitySuggestions(inp.value);
      if (!list.length) {
        dropdown.style.display = 'none';
        return;
      }

      const rect = inp.getBoundingClientRect();
      dropdown.style.left = `${Math.max(8, rect.left)}px`;
      dropdown.style.top = `${rect.bottom + 6}px`;
      dropdown.style.width = `${Math.max(250, rect.width)}px`;

      dropdown.innerHTML = `
        <div class="vozia-map-suggest-header">Предложения спрямо картата</div>
        ${list
          .map((item) => {
            let tagHtml = `<span class="vozia-map-suggest-tag vozia-tag-city">България</span>`;
            if (item.activeRides > 0) {
              tagHtml = `<span class="vozia-map-suggest-tag vozia-tag-route">● ${item.activeRides} маршрут${item.activeRides === 1 ? '' : 'а'} на картата</span>`;
            } else if (item.inView) {
              tagHtml = `<span class="vozia-map-suggest-tag vozia-tag-visible">📍 Видим на картата</span>`;
            }
            return `
              <div class="vozia-map-suggest-item" data-city="${item.name}">
                <strong>${item.name}</strong>
                ${tagHtml}
              </div>
            `;
          })
          .join('')}
      `;

      dropdown.querySelectorAll('.vozia-map-suggest-item').forEach((row) => {
        row.addEventListener('mousedown', (e) => {
          e.preventDefault();
          inp.value = row.dataset.city;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          dropdown.style.display = 'none';
        });
      });

      dropdown.style.display = 'block';
    };

    inputs.forEach((inp) => {
      inp.removeAttribute('list');
      inp.setAttribute('autocomplete', 'off');
      inp.classList.add('vozia-no-datalist');

      inp.addEventListener('focus', () => {
        activeInput = inp;
        renderSuggestions(inp);
      });

      inp.addEventListener('input', () => {
        activeInput = inp;
        renderSuggestions(inp);
      });

      inp.addEventListener('blur', () => {
        setTimeout(() => {
          if (activeInput === inp) {
            dropdown.style.display = 'none';
          }
        }, 140);
      });
    });

    window.addEventListener('resize', () => {
      if (activeInput && dropdown.style.display === 'block') {
        renderSuggestions(activeInput);
      }
    });
  }

  /* =========================================================
     2. ПОЛЕ ЗА ДАТА КАТО НА НАЧАЛНАТА СТРАНИЦА ("Избери дата")
     ========================================================= */
  function initAppDatePicker() {
    const Store = window.VoziaStore;
    const todayISO =
      Store && typeof Store.getOffsetDate === 'function'
        ? Store.getOffsetDate(0)
        : new Date().toISOString().split('T')[0];

    const dateInputs = Array.from(document.querySelectorAll('input[type="date"]'));
    dateInputs.forEach((dateInput) => {
      // Пропускаме датата вътре в модала за публикуване на ново пътуване, ако вече има стойност
      const inModal = Boolean(dateInput.closest('.modal, [role="dialog"]'));
      if (inModal) return;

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
        if (e.key === 'Backspace' || e.key === 'Delete') {
          dateInput.value = '';
          dateInput.dispatchEvent(new Event('change', { bubbles: true }));
          setPlaceholderMode();
          return;
        }
        if (e.key !== 'Tab') e.preventDefault();
      });
      dateInput.addEventListener('beforeinput', (e) => e.preventDefault());
      dateInput.addEventListener('paste', (e) => e.preventDefault());
      dateInput.addEventListener('drop', (e) => e.preventDefault());
    });
  }

  /* =========================================================
     3. МЕСТА: "НАД КОЛКО МЕСТА" + ОПЦИИ "1 МЯСТО" ... "4 МЕСТА"
     ========================================================= */
  function initSeatsFilter() {
    const seatsSelect = Array.from(document.querySelectorAll('select')).find((sel) =>
      Array.from(sel.options).some((o) => /\d\s*\+?\s*мест/i.test(o.textContent))
    );
    if (!seatsSelect) return;

    const currentVal = seatsSelect.value || '1';
    seatsSelect.innerHTML = `
      <option value="1">1 място</option>
      <option value="2">2 места</option>
      <option value="3">3 места</option>
      <option value="4">4 места</option>
    `;
    seatsSelect.value = ['1', '2', '3', '4'].includes(currentVal) ? currentVal : '1';
    seatsSelect.title = 'Над колко свободни места да има пътуването';

    if (!seatsSelect.parentElement.classList.contains('vozia-seats-wrap')) {
      const wrap = document.createElement('div');
      wrap.className = 'vozia-seats-wrap';
      const lbl = document.createElement('span');
      lbl.className = 'vozia-seats-mini-lbl';
      lbl.textContent = 'Над колко места';
      seatsSelect.parentNode.insertBefore(wrap, seatsSelect);
      wrap.appendChild(lbl);
      wrap.appendChild(seatsSelect);
    }
  }

  /* =========================================================
     4. БЕЗ НЕЗАБАВНА РЕЗЕРВАЦИЯ -> ОДОБРЕНИЕ ОТ ШОФЬОРА
     ========================================================= */
  function enforceDriverApprovalUI() {
    // 1. Скриваме чипа/бутона "Незабавна резервация" от филтрите
    document.querySelectorAll('button, label, .chip, .filter-chip').forEach((el) => {
      if (el.textContent && el.textContent.includes('Незабавна резервация')) {
        const container = el.closest('label, .form-group, .checkbox-row') || el;
        container.style.display = 'none';
      }
    });

    // 2. Заменяме текстове "Незабавна резервация" в картички и детайли с "Изисква одобрение от шофьора"
    document.querySelectorAll('span, div, p, small').forEach((el) => {
      if (el.children.length === 0 && el.textContent.includes('Незабавна резервация')) {
        el.textContent = el.textContent.replace(/⚡?\s*Незабавна резервация/g, '🕒 Изисква одобрение от шофьора');
      }
    });

    // 3. В модала за резервация сменяме бутона "Потвърди резервация" -> "Изпрати заявка за одобрение"
    document.querySelectorAll('button').forEach((btn) => {
      const txt = btn.textContent.trim();
      if (txt === 'Потвърди резервация') {
        btn.textContent = 'Изпрати заявка за одобрение';
        const actionsParent = btn.parentElement;
        if (actionsParent && !actionsParent.parentElement.querySelector('.vozia-approval-note')) {
          const note = document.createElement('div');
          note.className = 'vozia-approval-note';
          note.innerHTML = '<span>🕒</span><span>Резервацията се изпраща като заявка и изисква одобрение от шофьора.</span>';
          actionsParent.parentElement.insertBefore(note, actionsParent);
        }
      }
    });
  }

  /* =========================================================
     5. ФИКС ЗА ЧАТА (ВИНАГИ ДА СЕ ВИЖДА ПОСЛЕДНИЯТ РЕД)
     ========================================================= */
  function initChatScrollFix() {
    fixChatContainerLayout();

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-view="messages"], .conversation-item, .chat-thread-item')) {
        setTimeout(() => fixChatContainerLayout(true), 60);
        setTimeout(() => fixChatContainerLayout(true), 220);
      }
    });

    document.addEventListener('submit', () => {
      setTimeout(() => fixChatContainerLayout(true), 80);
      setTimeout(() => fixChatContainerLayout(true), 300);
    });
  }

  function fixChatContainerLayout(forceScroll = false) {
    // Намираме секцията за съобщения, когато е видима
    const messagesView =
      document.getElementById('view-messages') ||
      document.getElementById('messages-view') ||
      Array.from(document.querySelectorAll('section, div')).find(
        (el) =>
          el.offsetParent !== null &&
          el.querySelector('input[type="text"], textarea') &&
          el.textContent.includes('Онлайн') &&
          el.getBoundingClientRect().height > 350
      );

    if (!messagesView || messagesView.offsetParent === null) return;

    messagesView.classList.add('vozia-chat-fixed-view');

    const grid = messagesView.firstElementChild;
    if (grid && grid.children.length >= 2) {
      grid.classList.add('vozia-chat-fixed-grid');
      const rightPane = grid.children[1];
      rightPane.classList.add('vozia-chat-fixed-pane');

      const inputForm = rightPane.querySelector('form') || rightPane.lastElementChild;
      if (inputForm) {
        inputForm.classList.add('vozia-chat-fixed-input');
      }

      const scrollBox = Array.from(rightPane.children).find(
        (ch) => ch !== rightPane.firstElementChild && ch !== inputForm
      );

      if (scrollBox) {
        scrollBox.classList.add('vozia-chat-fixed-messages');
        if (forceScroll || scrollBox.scrollHeight - scrollBox.scrollTop - scrollBox.clientHeight < 180) {
          scrollBox.scrollTop = scrollBox.scrollHeight;
        }
      }
    }
  }
})();