(function () {
  'use strict';

  const Store = window.VoziaStore;

  const VIBE_OPTIONS = [
    {
      key: 'music',
      title: '🎵 Музика',
      choices: ['Чил / БГ радио', 'Поп & Рок', 'Тишина по време на път']
    },
    {
      key: 'chat',
      title: '💬 Разговори',
      choices: ['Обичам да си лафим', 'Умерено общуване', 'Слушалки режим']
    },
    {
      key: 'ac',
      title: '❄️ Климатик',
      choices: ['Приятно хладно', 'Без климатик / Отворен прозорец', 'Според сезона']
    },
    {
      key: 'smoke',
      title: '🚭 Пушене',
      choices: ['Строго забранено', 'Спираме за пауза по път']
    },
    {
      key: 'pets',
      title: '🐾 Любимци',
      choices: ['Добре дошли в клетка', 'Без домашни любимци']
    },
    {
      key: 'luggage',
      title: '🧳 Багаж',
      choices: ['Голям куфар ОК', 'Само раница / ръчен багаж']
    }
  ];

  document.addEventListener('DOMContentLoaded', async () => {
    if (!Store || !Store.getToken()) {
      window.location.href = 'app.html';
      return;
    }

    const user = await Store.syncProfile();
    if (!user) {
      window.location.href = 'app.html';
      return;
    }

    renderProfilePage(user);
    bindProfilePageEvents(user);
  });

  function getVibeState(userId) {
    try {
      const raw = localStorage.getItem(`vozia_vibes_${userId}`);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveVibeState(userId, state) {
    try {
      localStorage.setItem(`vozia_vibes_${userId}`, JSON.stringify(state));
    } catch (_) {}
  }

  function renderProfilePage(user) {
    const bookings = Store.myBookingsCache || [];
    const rides = Store.myRidesCache || [];
    const totalTrips = bookings.length + rides.length;

    document.getElementById('pp-avatar').textContent = Store.getInitials(user.name);
    document.getElementById('pp-username').textContent = `@${user.username}`;
    document.getElementById('pp-name').textContent = user.name;
    document.getElementById('pp-role').textContent =
      user.role === 'admin' ? '🛡️ Администратор' : '✓ Верифициран профил';

    const carPill = document.getElementById('pp-car-pill');
    carPill.textContent = user.car ? `🚘 ${user.car}` : '🚘 Без добавен автомобил';

    const estKm = totalTrips * 235;
    const estCo2 = Math.round(estKm * 0.12);

    document.getElementById('pp-stat-bookings').textContent = bookings.length;
    document.getElementById('pp-stat-rides').textContent = rides.length;
    document.getElementById('pp-stat-km').textContent = `${estKm} км`;
    document.getElementById('pp-stat-co2').textContent = `${estCo2} кг`;

    document.getElementById('pp-input-name').value = user.name || '';
    document.getElementById('pp-input-phone').value = user.phone || '';
    document.getElementById('pp-input-car').value = user.car || '';
    document.getElementById('pp-input-bio').value = user.bio || '';

    const phoneStatus = document.getElementById('pp-verify-phone');
    if (user.phone && user.phone.trim().length >= 6) {
      phoneStatus.textContent = `✓ ${user.phone}`;
      phoneStatus.style.color = '#059669';
    } else {
      phoneStatus.textContent = 'Добави номер';
      phoneStatus.style.color = '#d97706';
    }

    const carStatus = document.getElementById('pp-verify-car');
    if (user.car && user.car.trim()) {
      carStatus.textContent = `✓ ${user.car}`;
      carStatus.style.color = '#059669';
    } else {
      carStatus.textContent = 'Не е добавен';
      carStatus.style.color = '#64748b';
    }

    renderVibes(user.id);
    renderAchievements(user, bookings.length, rides.length);
    renderRecentTrips(bookings, rides);
  }

  function renderVibes(userId) {
    const grid = document.getElementById('pp-vibe-grid');
    const saved = getVibeState(userId);

    grid.innerHTML = VIBE_OPTIONS.map((item) => {
      const idx = typeof saved[item.key] === 'number' ? saved[item.key] % item.choices.length : 0;
      return `
        <button type="button" class="vibe-item active" data-vibe-key="${item.key}">
          <span class="vibe-title">${item.title}</span>
          <span class="vibe-val">${Store.escapeHTML(item.choices[idx])}</span>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('[data-vibe-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.vibeKey;
        const opt = VIBE_OPTIONS.find((o) => o.key === key);
        if (!opt) return;
        const current = getVibeState(userId);
        const nextIdx = ((typeof current[key] === 'number' ? current[key] : 0) + 1) % opt.choices.length;
        current[key] = nextIdx;
        saveVibeState(userId, current);
        renderVibes(userId);
      });
    });
  }

  function renderAchievements(user, bookingsCount, ridesCount) {
    const wrap = document.getElementById('pp-badges-wrap');
    const badges = [
      { label: '⚡ Бърз старт', earned: true },
      { label: '🛡️ Верифициран', earned: true },
      { label: '🚘 Шофьор с кола', earned: Boolean(user.car && user.car.trim()) },
      { label: '🧭 Пътешественик', earned: bookingsCount >= 1 },
      { label: '🌱 Еко герой', earned: bookingsCount + ridesCount >= 2 },
      { label: '👑 Топ организатор', earned: ridesCount >= 2 }
    ];

    wrap.innerHTML = badges
      .map(
        (b) =>
          `<span class="ach-badge ${b.earned ? 'earned' : ''}">${b.label}</span>`
      )
      .join('');
  }

  function renderRecentTrips(bookings, rides) {
    const box = document.getElementById('pp-recent-trips');
    const items = [];

    bookings.slice(0, 3).forEach((b) => {
      items.push(`
        <div class="mini-trip-item">
          <div>
            <div style="font-weight:700; font-size:0.9rem;">${Store.escapeHTML(b.segment_start_label)} → ${Store.escapeHTML(b.segment_end_label)}</div>
            <div style="font-size:0.78rem; color:#64748b;">Резервация · Шофьор: ${Store.escapeHTML(b.driver_name)}</div>
          </div>
          <span class="badge badge-green">${Number(b.segment_price).toFixed(0)} €</span>
        </div>
      `);
    });

    rides.slice(0, 3).forEach((r) => {
      items.push(`
        <div class="mini-trip-item">
          <div>
            <div style="font-weight:700; font-size:0.9rem;">${Store.escapeHTML(r.from)} → ${Store.escapeHTML(r.to)}</div>
            <div style="font-size:0.78rem; color:#64748b;">Твоя обява · ${Store.formatDateBG(r.date)} в ${Store.escapeHTML(r.time)}</div>
          </div>
          <span class="badge badge-amber">${r.seatsLeft}/${r.seatsTotal} м.</span>
        </div>
      `);
    });

    if (items.length === 0) {
      box.innerHTML = `
        <div style="text-align:center; padding:18px; color:#64748b; font-size:0.86rem;">
          Още нямаш записани пътувания. <a href="app.html" style="color:#059669; font-weight:700;">Разгледай картата</a>
        </div>
      `;
      return;
    }

    box.innerHTML = items.slice(0, 4).join('');
  }

  function bindProfilePageEvents(user) {
    document.getElementById('prof-page-logout').addEventListener('click', () => {
      Store.logout();
      window.location.href = 'index.html';
    });

    document.getElementById('pp-edit-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const updated = await Store.updateUser({
          name: document.getElementById('pp-input-name').value.trim(),
          phone: document.getElementById('pp-input-phone').value.trim(),
          car: document.getElementById('pp-input-car').value.trim(),
          bio: document.getElementById('pp-input-bio').value.trim()
        });
        if (updated) {
          renderProfilePage(updated);
          showToast('Профилът ти е обновен успешно!', 'success');
        }
      } catch (err) {
        showToast(err.message || 'Грешка при запазване.', 'error');
      }
    });
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }
})();