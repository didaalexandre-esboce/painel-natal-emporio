(() => {
  const state = {
    orders: [],
    updatedAt: '',
    eventFilter: '24/12',
    statusFilter: 'PENDENTE',
    dishFilter: '',
    search: '',
  };

  const els = {
    liveClock: document.getElementById('liveClock'),
    lastSync: document.getElementById('lastSync'),
    kpiPendentes: document.getElementById('kpiPendentes'),
    kpiEntregues: document.getElementById('kpiEntregues'),
    kpiTotal: document.getElementById('kpiTotal'),
    kpiPratos: document.getElementById('kpiPratos'),
    cnt24: document.getElementById('cnt24'),
    cnt31: document.getElementById('cnt31'),
    cntAll: document.getElementById('cntAll'),
    dishGrid: document.getElementById('dishGrid'),
    toggleProdBtn: document.getElementById('toggleProdBtn'),
    prodChevron: document.getElementById('prodChevron'),
    clearDishBtn: document.getElementById('clearDishBtn'),
    searchInput: document.getElementById('searchInput'),
    ordersBody: document.getElementById('ordersBody'),
    activeFilterBanner: document.getElementById('activeFilterBanner'),
    activeFilterText: document.getElementById('activeFilterText'),
    bannerClearBtn: document.getElementById('bannerClearBtn'),
    manualRefreshBtn: document.getElementById('manualRefreshBtn'),
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function updateClock() {
    const now = new Date();
    els.liveClock.textContent = now.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function formatAggQty(total, unit) {
    const u = (unit || '').trim();
    if (u.toLowerCase() === 'kg') {
      if (total < 1) return `${Math.round(total * 1000)}g`;
      const rounded = Math.round(total * 100) / 100;
      const str = Number.isInteger(rounded)
        ? String(rounded)
        : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
      return `${str} Kg`;
    }
    const rounded = Math.round(total * 100) / 100;
    return `${rounded} ${u}`.trim();
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function getEventOrders() {
    if (state.eventFilter === 'ALL') return state.orders;
    return state.orders.filter((o) => o.data_evento === state.eventFilter);
  }

  function renderKPIs(eventOrders) {
    const pendentes = eventOrders.filter((o) => o.status === 'PENDENTE');
    const entregues = eventOrders.filter((o) => o.status === 'ENTREGUE');
    const totalPratosPendentes = pendentes.reduce((acc, o) => acc + (o.produtos?.length || 0), 0);

    els.kpiPendentes.textContent = pad2(pendentes.length);
    els.kpiEntregues.textContent = pad2(entregues.length);
    els.kpiTotal.textContent = pad2(eventOrders.length);
    els.kpiPratos.textContent = pad2(totalPratosPendentes);

    els.cnt24.textContent = state.orders.filter((o) => o.data_evento === '24/12').length;
    els.cnt31.textContent = state.orders.filter((o) => o.data_evento === '31/12').length;
    els.cntAll.textContent = state.orders.length;
  }

  function renderProductionSummary(eventOrders) {
    const pendentes = eventOrders.filter((o) => o.status === 'PENDENTE');
    const map = new Map();

    for (const o of pendentes) {
      for (const p of o.produtos || []) {
        const key = p.nome;
        if (!map.has(key)) {
          map.set(key, { nome: p.nome, total: 0, unidade: p.unidade, pedidos: 0 });
        }
        const entry = map.get(key);
        entry.total += Number(p.qtd || 0);
        entry.pedidos += 1;
      }
    }

    const items = Array.from(map.values()).sort((a, b) => b.pedidos - a.pedidos || b.total - a.total);

    if (!items.length) {
      els.dishGrid.innerHTML = '<div class="empty-state">🎉 Todos os pratos desta aba já foram entregues!</div>';
      return;
    }

    els.dishGrid.innerHTML = items
      .map((item) => {
        const isActive = state.dishFilter === item.nome;
        return `
          <button type="button" class="dish-chip ${isActive ? 'active' : ''}" data-dish="${escapeHtml(item.nome)}">
            <span class="dish-chip-name">${escapeHtml(item.nome)}</span>
            <span class="dish-chip-qty">
              ${escapeHtml(formatAggQty(item.total, item.unidade))}
              <span class="dish-chip-sub">${item.pedidos} ${item.pedidos === 1 ? 'ped.' : 'peds.'}</span>
            </span>
          </button>
        `;
      })
      .join('');

    els.clearDishBtn.hidden = !state.dishFilter;
  }

  function renderTable(eventOrders) {
    const query = normalizeText(state.search.trim());

    const filtered = eventOrders.filter((o) => {
      if (state.statusFilter !== 'ALL' && o.status !== state.statusFilter) return false;
      if (state.dishFilter) {
        const hasDish = (o.produtos || []).some((p) => p.nome === state.dishFilter);
        if (!hasDish) return false;
      }
      if (query) {
        const hay = normalizeText(
          `${o.cliente} ${o.code} ${o.obs} ${(o.produtos || []).map((p) => p.nome).join(' ')}`
        );
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    if (state.dishFilter) {
      els.activeFilterBanner.hidden = false;
      els.activeFilterText.textContent = `Filtrando por prato: ${state.dishFilter} (${filtered.length} pedidos)`;
    } else {
      els.activeFilterBanner.hidden = true;
    }

    if (!filtered.length) {
      els.ordersBody.innerHTML = `
        <tr>
          <td colspan="8" class="empty-state">Nenhum pedido encontrado com os filtros atuais.</td>
        </tr>
      `;
      return;
    }

    els.ordersBody.innerHTML = filtered
      .map((o) => {
        const isEntregue = o.status === 'ENTREGUE';
        const statusClass = isEntregue ? 'flap-entregue' : 'flap-pendente';
        const statusText = isEntregue ? 'ENTREGUE' : 'PENDENTE';
        const horarioText = o.horario_agendado || '--:--';
        const horarioEmpty = !o.horario_agendado ? 'empty' : '';

        const firstName = (o.cliente || '').split(/\s+/)[0] || '';
        const waMsg = encodeURIComponent(
          `Olá ${firstName}, aqui é da cozinha do Empório Gastronômico sobre o seu pedido ${o.code}.`
        );
        const waLink = o.whatsapp ? `https://wa.me/${o.whatsapp}?text=${waMsg}` : '';

        const entregaTag = o.tipo_retirada === 'ENTREGA' ? '<span class="tag-entrega">ENTREGA</span>' : '';
        const revTag = o.data_evento === '31/12' ? '<span class="tag-reveillon">31/12</span>' : '';

        const prodHtml = (o.produtos || [])
          .map((p) => {
            const hl = state.dishFilter && p.nome === state.dishFilter ? 'highlight' : '';
            return `
              <li class="product-item ${hl}">
                <span class="qty-pill">${escapeHtml(p.qtd_fmt)}</span>
                <span>${escapeHtml(p.nome)}</span>
              </li>
            `;
          })
          .join('');

        const travRaw = (o.travessa_propria || '').trim().toUpperCase();
        let travessaClass = '';
        let travessaLabel = '⏳ A CONFIRMAR';
        if (travRaw === 'SIM' || travRaw === 'S' || travRaw.includes('PROPRIA') || travRaw.includes('PRÓPRIA')) {
          travessaClass = 'propria';
          travessaLabel = '🍽️ TRAVESSA PRÓPRIA';
        } else if (travRaw === 'NAO' || travRaw === 'NÃO' || travRaw === 'N' || travRaw.includes('DESC')) {
          travessaClass = 'descartavel';
          travessaLabel = '📦 DESCARTÁVEL';
        } else if (travRaw && travRaw !== '-') {
          travessaLabel = o.travessa_propria;
        }
        const baixaText = o.horario_baixa || '--:--';
        const baixaEmpty = !o.horario_baixa ? 'empty' : '';

        return `
          <tr class="${isEntregue ? 'row-entregue' : ''}">
            <td class="cell-status">
              <span class="flap-badge ${statusClass}">${statusText}</span>
            </td>
            <td class="cell-time">
              <span class="time-flap ${horarioEmpty}">${escapeHtml(horarioText)}</span>
            </td>
            <th scope="row" class="client-cell cell-client">
              <div>${escapeHtml(o.cliente)}${entregaTag}${revTag}</div>
              <span class="client-code">#${escapeHtml(o.code)}</span>
            </th>
            <td class="cell-products">
              <ul class="product-list">${prodHtml}</ul>
            </td>
            <td class="cell-tray">
              <span class="tray-pill ${travessaClass}">${escapeHtml(travessaLabel)}</span>
            </td>
            <td class="cell-obs">
              <span class="obs-text">${escapeHtml(o.obs || '-')}</span>
            </td>
            <td class="cell-wa">
              ${
                waLink
                  ? `<a class="wa-btn" href="${waLink}" target="_blank" rel="noopener noreferrer">💬 Conversar</a>`
                  : '<span class="obs-text">-</span>'
              }
            </td>
            <td class="cell-baixa">
              <span class="baixa-time ${baixaEmpty}">${escapeHtml(baixaText)}</span>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderAll() {
    const eventOrders = getEventOrders();
    renderKPIs(eventOrders);
    renderProductionSummary(eventOrders);
    renderTable(eventOrders);
  }

  async function loadData() {
    try {
      const res = await fetch(`data/pedidos.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.orders = data.orders || [];
      state.updatedAt = data.updated_at || '';
      els.lastSync.textContent = `SYNC NEX: ${state.updatedAt}`;
      renderAll();
    } catch (err) {
      els.lastSync.textContent = 'ERRO AO ATUALIZAR';
      console.error(err);
    }
  }

  // Event listeners
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      state.eventFilter = btn.dataset.event;
      state.dishFilter = '';
      renderAll();
    });
  });

  document.querySelectorAll('.status-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.status-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.statusFilter = btn.dataset.status;
      renderAll();
    });
  });

  els.dishGrid.addEventListener('click', (e) => {
    const chip = e.target.closest('.dish-chip');
    if (!chip) return;
    const dish = chip.dataset.dish;
    state.dishFilter = state.dishFilter === dish ? '' : dish;
    renderAll();
    if (state.dishFilter) {
      document.getElementById('ordersSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  const clearDish = () => {
    state.dishFilter = '';
    renderAll();
  };
  els.clearDishBtn.addEventListener('click', clearDish);
  els.bannerClearBtn.addEventListener('click', clearDish);

  els.searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    renderAll();
  });

  els.toggleProdBtn.addEventListener('click', () => {
    const collapsed = els.dishGrid.classList.toggle('collapsed');
    els.toggleProdBtn.setAttribute('aria-expanded', String(!collapsed));
    els.prodChevron.textContent = collapsed ? '▶' : '▼';
  });

  els.manualRefreshBtn.addEventListener('click', () => {
    els.lastSync.textContent = 'ATUALIZANDO...';
    loadData();
  });

  updateClock();
  setInterval(updateClock, 1000);
  loadData();
  setInterval(loadData, 60000);
})();
