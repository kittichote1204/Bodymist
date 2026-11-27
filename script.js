/* ==========================================================================
   Body Scent — script.js (ใช้ร่วมกันทุกหน้า)
   ตรวจจับหน้าจาก id ของ element แล้วทำงานเฉพาะส่วนที่เกี่ยวข้อง

   product.html : #filter-bar, #product-list
   order.html   : #orderForm, #customerName, #contact, #items, #total, #note
   admin.html   : #ordersTable tbody
   ========================================================================== */

(function () {
  'use strict';

  /* ---------- ค่าคงที่ ---------- */
  const ORDER_ENDPOINT =
    'https://script.google.com/macros/s/AKfycbyqGRAGhpXwTD2itIPmY8bJGV4dHp2KZmxBcf2KwhAyljdZ-FKMYKoAvQ7OC-891OCx/exec';

  const ORDERS_CSV_URL =
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vRNqU3Qc2RAq93VG-EXcO2FPSY661xXyshiNk6us6xT7Ab-qSRykrh6nsfg799V3gtNsD76Zx3nZawa/pub?gid=0&single=true&output=csv';

  const PRODUCTS_URL = 'products.json';

  const MOOD_FILTERS = [
    { key: 'all', label: 'ทั้งหมด' },
    { key: 'fresh', label: 'Fresh' },
    { key: 'sweet', label: 'Sweet' },
    { key: 'confident', label: 'Confident' },
    { key: 'romance', label: 'Romance' }
  ];

  /* ---------- ตัวช่วยทั่วไป ---------- */
  function formatPrice(value) {
    const n = Number(value);
    return Number.isNaN(n) ? String(value) : n.toLocaleString('th-TH') + ' บาท';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /* ==========================================================================
     1) หน้า product.html — การ์ดสินค้า + ตัวกรอง mood
     ========================================================================== */
  function initProductPage() {
    const list = document.getElementById('product-list');
    if (!list) return;

    const bar = document.getElementById('filter-bar');
    let products = [];
    let activeMood = 'all';

    // อ่าน ?mood=xxx (ถ้าไม่ตรงกับ mood ที่มี ให้ใช้ "ทั้งหมด")
    const moodParam = (new URLSearchParams(window.location.search).get('mood') || '')
      .trim()
      .toLowerCase();
    if (MOOD_FILTERS.some((f) => f.key === moodParam)) activeMood = moodParam;

    function renderFilters() {
      if (!bar) return;
      bar.textContent = '';
      MOOD_FILTERS.forEach((f) => {
        const btn = el('button', 'chip', f.label);
        btn.type = 'button';
        btn.dataset.mood = f.key;
        btn.setAttribute('aria-pressed', String(f.key === activeMood));
        bar.appendChild(btn);
      });
      bar.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-mood]');
        if (!btn) return;
        setMood(btn.dataset.mood);
      });
    }

    function setMood(mood) {
      activeMood = mood;
      if (bar) {
        bar.querySelectorAll('button[data-mood]').forEach((b) => {
          b.setAttribute('aria-pressed', String(b.dataset.mood === activeMood));
        });
      }
      renderProducts();
    }

    function createCard(p) {
      const card = el('article', 'product-card');
      card.dataset.mood = p.mood;

      // รูป
      const imgWrap = el('div', 'product-card__image');
      const img = document.createElement('img');
      img.src = p.image;
      img.alt = p.name;
      img.loading = 'lazy';
      img.addEventListener('error', () => {
        img.style.visibility = 'hidden'; // ยังไม่มีไฟล์รูป ให้เห็นพื้นครีมแทน
      });
      imgWrap.appendChild(img);
      card.appendChild(imgWrap);

      // เนื้อหา
      const body = el('div', 'product-card__body');
      body.appendChild(el('h3', 'product-card__title', p.name));

      const meta = el('p', 'product-card__meta');
      meta.appendChild(el('span', 'mood-dot'));
      meta.appendChild(document.createTextNode(p.size ? p.size : 'แบบโรลออน'));
      body.appendChild(meta);

      body.appendChild(el('p', 'price', formatPrice(p.price)));

      // ลิงก์ไปหน้าสั่งซื้อ พร้อมส่ง item และ price
      const itemName = p.size ? p.name + ' ' + p.size : p.name;
      const orderParams = new URLSearchParams({ item: itemName, price: p.price });
      const buy = el('a', 'btn btn-solid', 'สั่งซื้อ');
      buy.href = 'order.html?' + orderParams.toString();
      body.appendChild(buy);

      card.appendChild(body);
      return card;
    }

    function renderProducts() {
      list.textContent = '';
      const shown =
        activeMood === 'all' ? products : products.filter((p) => p.mood === activeMood);

      if (shown.length === 0) {
        list.appendChild(el('p', '', 'ยังไม่มีสินค้าในหมวดนี้'));
        return;
      }
      shown.forEach((p) => list.appendChild(createCard(p)));
    }

    renderFilters();
    list.appendChild(el('p', '', 'กำลังโหลดสินค้า...'));

    fetch(PRODUCTS_URL)
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((data) => {
        products = Array.isArray(data) ? data : [];
        renderProducts();
      })
      .catch((error) => {
        console.error(error);
        list.textContent = '';
        list.appendChild(el('p', '', 'โหลดข้อมูลสินค้าไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'));
      });
  }

  /* ==========================================================================
     2) หน้า order.html — เติมฟอร์มอัตโนมัติ + ส่งคำสั่งซื้อ
     ========================================================================== */
  function initOrderPage() {
    const form = document.getElementById('orderForm');
    if (!form) return;

    const itemsEl = document.getElementById('items');
    const totalEl = document.getElementById('total');

    // เติมค่าจาก URL parameter ทั้งช่อง items และ total
    const params = new URLSearchParams(window.location.search);
    const item = params.get('item');
    const price = params.get('price');
    if (item !== null && itemsEl) itemsEl.value = item;
    if (price !== null && totalEl) totalEl.value = price;

    function val(id) {
      const node = document.getElementById(id);
      return node ? node.value.trim() : '';
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();

      const payload = {
        customerName: val('customerName'),
        contact: val('contact'),
        items: val('items'),
        total: val('total'),
        note: val('note')
      };

      const submitBtn = form.querySelector('[type="submit"]');
      if (submitBtn) submitBtn.disabled = true; // กันกดซ้ำระหว่างส่ง

      fetch(ORDER_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify(payload)
      })
        .then(() => {
          window.location.href = 'thankyou.html';
        })
        .catch((error) => {
          console.error(error);
          alert('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
          if (submitBtn) submitBtn.disabled = false;
        });
    });
  }

  /* ==========================================================================
     3) หน้า admin.html — ตารางออเดอร์จาก Google Sheet (CSV)
     ========================================================================== */

  // parse CSV เอง: รองรับเครื่องหมายคำพูด, "" แทน ", คอมมา และขึ้นบรรทัดใหม่ในช่อง
  function parseCSV(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // ตัด BOM

    for (let i = 0; i < text.length; i++) {
      const c = text[i];

      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += c;
        }
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += c;
      }
    }

    if (field !== '' || row.length > 0) {
      row.push(field);
      rows.push(row);
    }

    // ตัดแถวว่างทิ้ง
    return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  }

  function initAdminPage() {
    const tbody = document.querySelector('#ordersTable tbody');
    if (!tbody) return;

    const COLUMNS = 6; // วันเวลา, ชื่อ, เบอร์/Line, รายการ, ยอดรวม, หมายเหตุ

    function showMessage(message) {
      tbody.textContent = '';
      const tr = document.createElement('tr');
      const td = el('td', '', message);
      td.colSpan = COLUMNS;
      tr.appendChild(td);
      tbody.appendChild(tr);
    }

    showMessage('กำลังโหลดข้อมูล...');

    fetch(ORDERS_CSV_URL, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then((text) => {
        // แถวแรกคือหัวตาราง ตัดทิ้ง แล้วกลับลำดับให้รายการล่าสุดอยู่บนสุด
        const orders = parseCSV(text).slice(1).reverse();

        if (orders.length === 0) {
          showMessage('ยังไม่มีออเดอร์');
          return;
        }

        tbody.textContent = '';
        orders.forEach((cells) => {
          const tr = document.createElement('tr');
          for (let i = 0; i < COLUMNS; i++) {
            let value = (cells[i] || '').trim();
            if (i === 4 && value !== '' && !Number.isNaN(Number(value))) {
              value = formatPrice(value); // ยอดรวม
            }
            tr.appendChild(el('td', '', value));
          }
          tbody.appendChild(tr);
        });
      })
      .catch((error) => {
        console.error(error);
        showMessage('โหลดข้อมูลออเดอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      });
  }

  /* ---------- เริ่มทำงาน ---------- */
  function init() {
    initProductPage();
    initOrderPage();
    initAdminPage();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
