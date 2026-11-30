(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    const Store = window.VoziaStore;
    const dl = document.getElementById('cities-datalist') || document.getElementById('app-cities-datalist');
    if (dl && Store && Store.BG_CITIES) {
      dl.innerHTML = Object.keys(Store.BG_CITIES)
        .map((c) => `<option value="${Store.escapeHTML(c)}"></option>`)
        .join('');
    }

    const searchForm = document.getElementById('landing-search-form') || document.getElementById('hero-search-form');
    if (searchForm) {
      searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const from = (document.getElementById('search-from') || document.getElementById('landing-from'))?.value.trim() || '';
        const to = (document.getElementById('search-to') || document.getElementById('landing-to'))?.value.trim() || '';
        const date = (document.getElementById('search-date') || document.getElementById('landing-date'))?.value || '';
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

    document.querySelectorAll('[data-route-from][data-route-to]').forEach((el) => {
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
})();
