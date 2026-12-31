(() => {
  const state = {
    orders: [],
    updatedAt: '',
    eventFilter: '31/12',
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
    exportFilteredPdfBtn: document.getElementById('exportFilteredPdfBtn'),
    exportProdPdfBtn: document.getElementById('exportProdPdfBtn'),
    toast: document.getElementById('toast'),
  };

  let cachedLogoDataUrl = null;
  let toastTimer = null;

  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2600);
  }

  async function getLogoDataUrl() {
    if (cachedLogoDataUrl) return cachedLogoDataUrl;
    try {
      const resp = await fetch('logo-emporio.png');
      const blob = await resp.blob();
      cachedLogoDataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(blob);
      });
    } catch (_) {
      cachedLogoDataUrl = null;
    }
    return cachedLogoDataUrl;
  }

  function slugify(str) {
    return String(str || 'pedido')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
  }

  function formatTravessaText(raw) {
    const t = (raw || '').trim().toUpperCase();
    if (t === 'SIM' || t === 'S' || t.includes('PROPRIA') || t.includes('PRÓPRIA')) return 'TRAVESSA PROPRIA';
    if (t === 'NAO' || t === 'NÃO' || t === 'N' || t.includes('DESC')) return 'DESCARTAVEL';
    return t && t !== '-' ? raw : 'A CONFIRMAR';
  }

  async function saveOrSharePdf(doc, filename, title) {
    const blob = doc.output('blob');
    try {
      const file = new File([blob], filename, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    doc.save(filename);
    showToast(`PDF gerado: ${filename}`);
  }

  function getFilteredOrders(eventOrders) {
    const query = normalizeText(state.search.trim());
    return eventOrders.filter((o) => {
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
  }

  const MENU_ORDER = [
    {
      cat: 'ENTRADAS',
      items: [
        'queijo brie com castanhas e mel',
        'folheado de brie',
        'tabua de queijos e frios',
        'burrata ao molho pesto',
        'carpaccio com molho de alcaparras',
      ],
    },
    {
      cat: 'ACOMPANHAMENTOS',
      items: [
        'arroz com amendoa, roma e prosseco',
        'arroz com bacalhau, cebola crispy',
        'arroz com pato desfiado',
        'farofa natalina',
        'farofa de banana da terra',
        'salpicao de frango defumado',
        'salada caesar',
        'salada natalina',
      ],
    },
    {
      cat: 'CARNES E PEIXE',
      items: [
        'peru natalino recheado',
        'tender glaceado',
        'paleta de cordeiro',
        'pernil',
        'lombo recheado',
        'medalhao de file mignon ao molho gorgonzola',
        'medalhao de file mignon ao molho vinho',
        'congrio grelhado',
      ],
    },
    {
      cat: 'MASSAS RECHEADAS',
      items: [
        'tortelli de damasco',
        'conchiglione de figo',
        'tortelli de cabotia',
        'rondelli de ricota defumada',
        'lasanha quatro queijos',
        'rondelli tradicional',
      ],
    },
    {
      cat: 'TORTAS',
      items: [
        'torta de palmito',
        'torta de pamito',
        'torta de frango',
        'torta de camarao',
        'torta de bacalhau',
      ],
    },
    {
      cat: 'SOBREMESAS',
      items: [
        'tiramisu',
        'banoffee',
        'cheese cake de frutas vermelhas',
        'cheesecake de frutas vermelhas',
        'petit gateau',
      ],
    },
  ];

  function getMenuOrderMeta(nome) {
    const n = normalizeText(nome);
    for (let c = 0; c < MENU_ORDER.length; c++) {
      const group = MENU_ORDER[c];
      for (let i = 0; i < group.items.length; i++) {
        const key = group.items[i];
        if (key === 'pernil') {
          if (n === 'pernil' || n.startsWith('pernil ')) return { catIdx: c, itemIdx: i, cat: group.cat };
        } else if (n.includes(key)) {
          return { catIdx: c, itemIdx: i, cat: group.cat };
        }
      }
    }
    return { catIdx: MENU_ORDER.length, itemIdx: 999, cat: 'OUTROS / EXTRAS' };
  }

  function getProductionSummary(eventOrders) {
    const pendentes = eventOrders.filter((o) => o.status === 'PENDENTE');
    const map = new Map();
    for (const o of pendentes) {
      for (const p of o.produtos || []) {
        const key = p.nome;
        if (!map.has(key)) {
          const meta = getMenuOrderMeta(p.nome);
          map.set(key, {
            nome: p.nome,
            total: 0,
            unidade: p.unidade,
            pedidos: 0,
            cat: meta.cat,
            catIdx: meta.catIdx,
            itemIdx: meta.itemIdx,
          });
        }
        const entry = map.get(key);
        entry.total += Number(p.qtd || 0);
        entry.pedidos += 1;
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => a.catIdx - b.catIdx || a.itemIdx - b.itemIdx || a.nome.localeCompare(b.nome, 'pt-BR')
    );
  }

  async function exportSingleOrderPdf(order) {
    if (!window.jspdf?.jsPDF) {
      showToast('Biblioteca PDF carregando, tente novamente.');
      return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const logo = await getLogoDataUrl();

    // Header
    doc.setFillColor(37, 38, 32);
    doc.rect(0, 0, 210, 32, 'F');
    if (logo) {
      doc.addImage(logo, 'PNG', 12, 5, 42, 16.5);
    }
    doc.setTextColor(246, 239, 164);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('FICHA DE PEDIDO · RÉVEILLON 2026', 60, 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(235, 232, 220);
    doc.text(`Empório Gastronômico Londrina · Gerado em ${new Date().toLocaleString('pt-BR')}`, 60, 21);

    // Client & Meta card
    let y = 42;
    doc.setDrawColor(190, 185, 165);
    doc.setFillColor(248, 246, 234);
    doc.roundedRect(12, y - 6, 186, 36, 3, 3, 'FD');

    doc.setTextColor(37, 38, 32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(order.cliente, 17, y + 2);

    doc.setFontSize(10);
    doc.setTextColor(90, 88, 76);
    doc.text(`Pedido #${order.code}  ·  ${order.data_evento}  ·  ${order.tipo_retirada}`, 17, y + 9);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(37, 38, 32);
    doc.text(`Situação: ${order.status}`, 17, y + 17);
    doc.text(`Horário Agendado: ${order.horario_agendado || '--:--'}`, 80, y + 17);
    doc.text(`Travessa: ${formatTravessaText(order.travessa_propria)}`, 140, y + 17);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(`Obs: ${order.obs || '-'}`, 17, y + 24);
    if (order.horario_baixa) {
      doc.text(`Baixa no caixa: ${order.horario_baixa}`, 140, y + 24);
    }

    // Products table
    y += 42;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(37, 38, 32);
    doc.text('PRATOS DO PEDIDO', 12, y);
    y += 5;

    doc.setFillColor(62, 65, 55);
    doc.rect(12, y, 186, 8, 'F');
    doc.setTextColor(255, 252, 213);
    doc.setFontSize(9.5);
    doc.text('QTD / PESO', 16, y + 5.5);
    doc.text('PRODUTO', 52, y + 5.5);
    y += 12;

    doc.setTextColor(30, 30, 30);
    for (const p of order.produtos || []) {
      if (y > 272) {
        doc.addPage();
        y = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.text(String(p.qtd_fmt), 16, y);

      doc.setFont('helvetica', 'normal');
      const lines = doc.splitTextToSize(p.nome, 140);
      doc.text(lines, 52, y);
      y += lines.length * 5.2;

      if (p.obs) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        doc.setTextColor(140, 80, 10);
        const obsLines = doc.splitTextToSize(`Obs. cozinha: ${p.obs}`, 140);
        doc.text(obsLines, 52, y);
        y += obsLines.length * 4.5;
        doc.setTextColor(30, 30, 30);
      }

      doc.setDrawColor(230, 226, 215);
      doc.line(12, y + 1, 198, y + 1);
      y += 6;
    }

    // Footer
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(120, 118, 108);
    doc.text('Empório Gastronômico · Mercado Municipal Shangri-Lá · Londrina - PR', 12, 287);

    const filename = `Pedido_${order.code}_${slugify(order.cliente)}.pdf`;
    await saveOrSharePdf(doc, filename, `Pedido ${order.code} - ${order.cliente}`);
  }

  async function exportFilteredListPdf() {
    if (!window.jspdf?.jsPDF) {
      showToast('Biblioteca PDF carregando, tente novamente.');
      return;
    }
    const eventOrders = getEventOrders();
    const filtered = getFilteredOrders(eventOrders);
    if (!filtered.length) {
      showToast('Nenhum pedido filtrado para exportar.');
      return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const logo = await getLogoDataUrl();

    const drawHeader = () => {
      doc.setFillColor(37, 38, 32);
      doc.rect(0, 0, 210, 26, 'F');
      if (logo) doc.addImage(logo, 'PNG', 10, 4, 34, 13.5);
      doc.setTextColor(246, 239, 164);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      const filtroTxt = [
        state.eventFilter === 'ALL' ? 'Todos' : state.eventFilter,
        state.statusFilter,
        state.dishFilter ? `Prato: ${state.dishFilter}` : '',
      ].filter(Boolean).join(' · ');
      doc.text('LISTA DE PEDIDOS · EMPÓRIO GASTRONÔMICO', 50, 11);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(235, 232, 220);
      doc.text(`${filtroTxt} (${filtered.length} pedidos) · ${new Date().toLocaleString('pt-BR')}`, 50, 18);
    };

    drawHeader();
    let y = 34;

    for (const o of filtered) {
      const prodLinesCount = (o.produtos || []).length;
      const neededHeight = 16 + prodLinesCount * 5.2;
      if (y + neededHeight > 282) {
        doc.addPage();
        drawHeader();
        y = 34;
      }

      doc.setFillColor(248, 246, 234);
      doc.setDrawColor(210, 205, 190);
      doc.roundedRect(10, y - 4, 190, neededHeight, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(37, 38, 32);
      doc.text(`${o.horario_agendado || '--:--'}  |  ${o.cliente} (#${o.code})`, 14, y + 1.5);

      doc.setFontSize(8.5);
      doc.setTextColor(90, 88, 76);
      doc.text(`${o.status} · Travessa: ${formatTravessaText(o.travessa_propria)} · ${o.obs || ''}`, 14, y + 6.5);

      let py = y + 11.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(30, 30, 30);
      for (const p of o.produtos || []) {
        const txt = `• ${p.qtd_fmt} — ${p.nome}${p.obs ? ` [${p.obs}]` : ''}`;
        doc.text(doc.splitTextToSize(txt, 180)[0], 16, py);
        py += 4.9;
      }

      y += neededHeight + 4;
    }

    const suffix = state.dishFilter ? slugify(state.dishFilter) : slugify(state.statusFilter);
    const filename = `Pedidos_Reveillon_${suffix}.pdf`;
    await saveOrSharePdf(doc, filename, `Pedidos Réveillon - ${suffix}`);
  }

  async function exportProductionPdf() {
    if (!window.jspdf?.jsPDF) {
      showToast('Biblioteca PDF carregando, tente novamente.');
      return;
    }
    const items = getProductionSummary(getEventOrders());
    if (!items.length) {
      showToast('Nenhum prato pendente para exportar.');
      return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const logo = await getLogoDataUrl();

    doc.setFillColor(37, 38, 32);
    doc.rect(0, 0, 210, 26, 'F');
    if (logo) doc.addImage(logo, 'PNG', 10, 4, 34, 13.5);
    doc.setTextColor(246, 239, 164);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text('FALTA ENTREGAR POR PRATO · COZINHA', 50, 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(235, 232, 220);
    doc.text(`Aba: ${state.eventFilter} · Gerado em ${new Date().toLocaleString('pt-BR')}`, 50, 18);

    let y = 31;
    doc.setFillColor(62, 65, 55);
    doc.rect(10, y, 190, 7, 'F');
    doc.setTextColor(255, 252, 213);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.text('PRATO (ORDEM DO CARDÁPIO)', 14, y + 4.8);
    doc.text('TOTAL FALTANDO', 142, y + 4.8);
    doc.text('PEDIDOS', 180, y + 4.8);
    y += 10;

    let currentCat = '';
    for (const item of items) {
      if (item.cat !== currentCat) {
        if (y > 278) {
          doc.addPage();
          y = 18;
        }
        currentCat = item.cat;
        doc.setFillColor(240, 236, 218);
        doc.rect(10, y - 3.8, 190, 5.4, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(62, 65, 55);
        doc.text(currentCat, 14, y);
        y += 5.4;
      }
      if (y > 284) {
        doc.addPage();
        y = 18;
      }
      doc.setTextColor(30, 30, 30);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.text(doc.splitTextToSize(item.nome, 124)[0], 14, y);
      doc.setFont('helvetica', 'bold');
      doc.text(formatAggQty(item.total, item.unidade), 142, y);
      doc.setFont('helvetica', 'normal');
      doc.text(String(item.pedidos), 185, y);

      doc.setDrawColor(232, 228, 218);
      doc.line(10, y + 1.5, 200, y + 1.5);
      y += 5.2;
    }

    const filename = `Falta_Entregar_Por_Prato_${slugify(state.eventFilter)}.pdf`;
    await saveOrSharePdf(doc, filename, 'Falta Entregar por Prato - Cozinha');
  }

  function copyOrderText(order) {
    const lines = [
      `*EMPÓRIO GASTRONÔMICO · PEDIDO #${order.code}*`,
      `Cliente: ${order.cliente}`,
      `Situação: ${order.status} | Horário: ${order.horario_agendado || '--:--'}`,
      `Travessa: ${formatTravessaText(order.travessa_propria)}`,
      '',
      '*Pratos:*',
      ...(order.produtos || []).map((p) => `• ${p.qtd_fmt} — ${p.nome}${p.obs ? ` (${p.obs})` : ''}`),
    ];
    if (order.obs) lines.push('', `Obs: ${order.obs}`);
    const text = lines.join('\n');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(`Pedido #${order.code} copiado!`));
    } else {
      showToast('Copie o pedido pelo botão PDF.');
    }
  }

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
    const items = getProductionSummary(eventOrders);

    if (!items.length) {
      els.dishGrid.innerHTML = '<div class="empty-state">🎉 Todos os pratos desta aba já foram entregues!</div>';
      return;
    }

    let html = '';
    let lastCat = '';
    for (const item of items) {
      if (item.cat !== lastCat) {
        lastCat = item.cat;
        html += `<div class="dish-cat-header">${escapeHtml(lastCat)}</div>`;
      }
      const isActive = state.dishFilter === item.nome;
      html += `
        <button type="button" class="dish-chip ${isActive ? 'active' : ''}" data-dish="${escapeHtml(item.nome)}">
          <span class="dish-chip-name">${escapeHtml(item.nome)}</span>
          <span class="dish-chip-qty">
            ${escapeHtml(formatAggQty(item.total, item.unidade))}
            <span class="dish-chip-sub">${item.pedidos} ${item.pedidos === 1 ? 'ped.' : 'peds.'}</span>
          </span>
        </button>
      `;
    }
    els.dishGrid.innerHTML = html;

    els.clearDishBtn.hidden = !state.dishFilter;
  }

  function renderTable(eventOrders) {
    const filtered = getFilteredOrders(eventOrders);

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
            const travDish = p.travessa_propria ? '<span class="dish-tray-tag">🍽️ TRAV. PRÓPRIA</span>' : '';
            const obsNote = p.obs ? `<span class="prod-obs-note">⚠ ${escapeHtml(p.obs)}</span>` : '';
            return `
              <li class="product-item ${hl}">
                <span class="qty-pill">${escapeHtml(p.qtd_fmt)}</span>
                <span>${escapeHtml(p.nome)} ${travDish}${obsNote}</span>
              </li>
            `;
          })
          .join('');

        const travRaw = (o.travessa_propria || '').trim().toUpperCase();
        let travessaClass = '';
        let travessaLabel = '⏳ A CONFIRMAR';
        if (travRaw === 'SIM' || travRaw === 'S' || travRaw.includes('PROPRIA') || travRaw.includes('PRÓPRIA')) {
          travessaClass = 'propria';
          travessaLabel = o.travessa_detalhe ? `🍽️ ${o.travessa_detalhe}` : '🍽️ TRAVESSA PRÓPRIA';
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
              <div class="action-btns">
                ${
                  waLink
                    ? `<a class="wa-btn" href="${waLink}" target="_blank" rel="noopener noreferrer">💬 Whats</a>`
                    : ''
                }
                <button type="button" class="row-pdf-btn" data-pdf-code="${escapeHtml(o.code)}" title="Exportar pedido em PDF">📄 PDF</button>
                <button type="button" class="row-copy-btn" data-copy-code="${escapeHtml(o.code)}" title="Copiar texto do pedido">📋</button>
              </div>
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

  els.ordersBody.addEventListener('click', (e) => {
    const pdfBtn = e.target.closest('[data-pdf-code]');
    if (pdfBtn) {
      const code = pdfBtn.dataset.pdfCode;
      const order = state.orders.find((o) => o.code === code);
      if (order) exportSingleOrderPdf(order);
      return;
    }
    const copyBtn = e.target.closest('[data-copy-code]');
    if (copyBtn) {
      const code = copyBtn.dataset.copyCode;
      const order = state.orders.find((o) => o.code === code);
      if (order) copyOrderText(order);
    }
  });

  els.exportFilteredPdfBtn?.addEventListener('click', exportFilteredListPdf);
  els.exportProdPdfBtn?.addEventListener('click', exportProductionPdf);

  updateClock();
  setInterval(updateClock, 1000);
  loadData();
  setInterval(loadData, 60000);
})();
