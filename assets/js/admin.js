/* =========================================================
   TORO GALLO · Panel administrativo
   Vanilla JS. Sin build.
   ========================================================= */
(() => {
    'use strict';

    const API = (window.ADMIN_CONFIG && window.ADMIN_CONFIG.api) || '../api/index.php?action=';
    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    const STATUS_LABELS = {
        pending_confirmation: 'Recibido',
        confirmed: 'Confirmado',
        preparing: 'Preparando',
        ready: 'Listo',
        on_the_way: 'En camino',
        delivered: 'Entregado',
        cancelled: 'Cancelado'
    };
    const PAYMENT_LABELS = {
        pending: 'Pendiente',
        under_review: 'En revisión',
        verified: 'Verificado',
        rejected: 'Rechazado',
        partial: 'Parcial'
    };
    const TYPE_LABELS = { delivery: 'Delivery', pickup: 'Retiro Express', dinein: 'En local' };
    const DELIVERY_STAGE_LABELS = {
        unassigned: 'Sin repartidor',
        assigned: 'Asignado',
        at_restaurant: 'En restaurante',
        on_route: 'En camino',
        delivered: 'Entregado',
        confirmed: 'Confirmado'
    };
    const METHOD_LABELS = {
        pago_movil: 'Pago Móvil',
        zelle: 'Zelle',
        efectivo_usd: 'Efectivo USD',
        punto_venta: 'Punto de venta',
        c2p: 'C2P'
    };
    const VIEW_META = {
        dashboard: { kicker: 'Resumen', title: 'Buenos días' },
        orders: { kicker: 'Operaciones', title: 'Pedidos' },
        menu: { kicker: 'Catálogo', title: 'Menú' },
        inventory: { kicker: 'Cocina', title: 'Inventario' },
        drivers: { kicker: 'Delivery', title: 'Repartidores' },
        customers: { kicker: 'Fidelidad', title: 'Clientes' },
        settings: { kicker: 'Configuración', title: 'Ajustes' },
        users: { kicker: 'Equipo', title: 'Usuarios' }
    };

    const A = {
        session: null,
        csrf: '',
        permissions: [],
        view: 'dashboard',
        filters: { status: '', payment_status: '', q: '' },
        menuCategory: null,
        customerSearch: '',
        editor: null,
        drawerOrder: null,
        users: null,
        drivers: null,
        driverEditingId: 0,
        loadingView: false
    };

    /* ================= Utilities ================= */

    function esc(value) {
        return String(value ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#039;');
    }

    function usd(value) {
        return '$' + Number(value || 0).toFixed(2);
    }

    function bs(value) {
        return 'Bs ' + new Intl.NumberFormat('es-VE', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(Number(value || 0));
    }

    function num(value, fallback = 0) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    const FALLBACK_UNITS = [
        { value: 'kg', label: 'Kilos', short: 'kg', dimension: 'mass', factor: 1000, precision: 3 },
        { value: 'g', label: 'Gramos', short: 'g', dimension: 'mass', factor: 1, precision: 2 },
        { value: 'L', label: 'Litros', short: 'L', dimension: 'volume', factor: 1000, precision: 3 },
        { value: 'ml', label: 'Mililitros', short: 'ml', dimension: 'volume', factor: 1, precision: 2 },
        { value: 'und', label: 'Unidades', short: 'und', dimension: 'count', factor: 1, precision: 2 }
    ];

    function inventoryUnits() {
        const units = A.inventory?.units;
        return Array.isArray(units) && units.length ? units : FALLBACK_UNITS;
    }

    function unitMeta(unit) {
        const value = String(unit || 'und');
        return inventoryUnits().find(item => item.value === value) || inventoryUnits().find(item => item.value === 'und') || FALLBACK_UNITS[FALLBACK_UNITS.length - 1];
    }

    function unitOptions(selected) {
        return inventoryUnits().map(unit => `<option value="${esc(unit.value)}" ${String(selected) === unit.value ? 'selected' : ''}>${esc(unit.label)} (${esc(unit.short)})</option>`).join('');
    }

    function formatQty(value, precision = 2) {
        return num(value).toLocaleString('es-VE', {
            minimumFractionDigits: 0,
            maximumFractionDigits: Math.max(0, Number(precision) || 0)
        });
    }

    function unitFactor(from, to) {
        const a = unitMeta(from);
        const b = unitMeta(to);
        if (!a || !b) return null;
        if (a.value === b.value) return 1;
        if (a.dimension !== b.dimension) return null;
        return num(a.factor, 1) / num(b.factor, 1);
    }

    function expiryCell(item) {
        if (!item.expiry_label) return '<span class="muted">Sin fecha</span>';
        if (item.expired) return `<span class="tag red">${esc(item.expiry_label)} · vencido</span>`;
        if (item.expiring_soon) {
            const days = Number(item.days_to_expiry);
            return `<span class="tag gold">${esc(item.expiry_label)} · ${days === 0 ? 'hoy' : `en ${days} d`}</span>`;
        }
        return `<span class="muted">${esc(item.expiry_label)}</span>`;
    }

    function mapEmbedUrl(lat, lng, zoom = 16) {
        const latitude = Number(lat);
        const longitude = Number(lng);
        const level = Math.min(21, Math.max(3, Math.round(num(zoom, 16))));
        if (String(lat ?? '').trim() === '' || String(lng ?? '').trim() === '') return '';
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return '';
        if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return '';
        return `https://maps.google.com/maps?q=${latitude},${longitude}&z=${level}&output=embed`;
    }

    function mapDirectionsUrl(lat, lng) {
        const latitude = Number(lat);
        const longitude = Number(lng);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return '';
        return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
    }

    function dateLabel(value) {
        if (!value) return '—';
        const date = new Date(String(value).replace(' ', 'T'));
        if (Number.isNaN(date.getTime())) return String(value);
        return new Intl.DateTimeFormat('es-VE', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit'
        }).format(date);
    }

    function timeLabel(value) {
        if (!value) return '—';
        const date = new Date(String(value).replace(' ', 'T'));
        if (Number.isNaN(date.getTime())) return String(value);
        return new Intl.DateTimeFormat('es-VE', { hour: '2-digit', minute: '2-digit' }).format(date);
    }

    function statusChip(status) {
        return `<span class="chip ${esc(status)}">${esc(STATUS_LABELS[status] || status)}</span>`;
    }

    function paymentChip(status) {
        return `<span class="chip ${esc(status)}">${esc(PAYMENT_LABELS[status] || status)}</span>`;
    }

    function toast(message, type = 'info') {
        const host = $('#adminToasts');
        if (!host) return;
        const node = document.createElement('div');
        node.className = `admin-toast ${type === 'error' ? 'is-error' : type === 'success' ? 'is-success' : ''}`;
        node.innerHTML = `<i>${type === 'error' ? '⚠' : type === 'success' ? '✓' : '◆'}</i><span>${esc(message)}</span>`;
        host.appendChild(node);
        window.setTimeout(() => {
            node.style.opacity = '0';
            node.style.transform = 'translateY(6px)';
            window.setTimeout(() => node.remove(), 260);
        }, 3800);
    }

    async function api(action, options = {}) {
        const { method = 'GET', body = null, params = null, quiet = false } = options;
        const url = new URL(API + encodeURIComponent(action), window.location.href);
        if (params) {
            Object.entries(params).forEach(([key, value]) => {
                if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
            });
        }
        const config = {
            method,
            credentials: 'same-origin',
            headers: { 'Accept': 'application/json' }
        };
        if (body !== null) {
            config.headers['Content-Type'] = 'application/json; charset=utf-8';
            config.body = JSON.stringify(body);
        }
        if (method === 'POST' && A.csrf) {
            config.headers['X-CSRF-Token'] = A.csrf;
        }
        let response;
        try {
            response = await fetch(url.toString(), config);
        } catch {
            if (!quiet) toast('No pudimos conectar con el servidor.', 'error');
            const error = new Error('Sin conexión con el servidor.');
            error.status = 0;
            throw error;
        }
        let payload = null;
        try {
            payload = await response.json();
        } catch {
            const error = new Error('Respuesta inesperada del servidor.');
            error.status = response.status;
            throw error;
        }
        if (!response.ok || !payload?.ok) {
            if (response.status === 401 && !quiet) {
                showLogin('Tu sesión expiró. Inicia sesión nuevamente.');
            }
            const error = new Error(payload?.error || 'No pudimos completar la operación.');
            error.status = response.status;
            throw error;
        }
        return payload.data;
    }

    /* ================= Boot / auth ================= */

    function hideBoot() {
        const boot = $('#adminBoot');
        if (boot) boot.hidden = true;
    }

    async function boot() {
        renderDate();
        try {
            const session = await api('admin/session', { quiet: true });
            startSession(session);
        } catch {
            showLogin();
        }
    }

    function showLogin(message = '') {
        hideBoot();
        $('#adminShell').hidden = true;
        $('#loginScreen').hidden = false;
        const box = $('#loginError');
        if (box) {
            box.hidden = !message;
            box.textContent = message;
        }
        window.setTimeout(() => $('#loginEmail')?.focus(), 80);
    }

    const VIEW_PERMISSIONS = {
        dashboard: 'dashboard.view',
        orders: 'orders.view',
        menu: 'menu.view',
        inventory: 'inventory.view',
        drivers: 'drivers.view',
        customers: 'customers.view',
        settings: 'settings.view',
        users: 'users.view'
    };

    function can(permission) {
        if (!permission) return true;
        if (A.session && (A.session.is_owner || A.session.role === 'owner')) return true;
        return Array.isArray(A.permissions) && A.permissions.includes(permission);
    }

    function canView(view) {
        return can(VIEW_PERMISSIONS[view]);
    }

    function firstAllowedView() {
        return Object.keys(VIEW_PERMISSIONS).find(view => canView(view)) || 'dashboard';
    }

    function applyPermissions() {
        $$('.admin-nav-item').forEach(item => {
            const permission = item.dataset.permission || VIEW_PERMISSIONS[item.dataset.view];
            item.hidden = permission ? !can(permission) : false;
        });
    }

    function startSession(session) {
        A.session = session.user || {};
        A.permissions = Array.isArray(A.session.permissions) ? A.session.permissions : [];
        A.csrf = session.csrf || '';
        hideBoot();
        $('#loginScreen').hidden = true;
        $('#adminShell').hidden = false;
        const name = A.session.name || 'Administrador';
        const roleLabels = { owner: 'Administrador', manager: 'Encargado', cashier: 'Cajero' };
        $('#adminUserName').textContent = name;
        $('#adminUserRole').textContent = roleLabels[A.session.role] || A.session.role || 'admin';
        $('#adminUserAvatar').textContent = name.trim().charAt(0).toUpperCase() || 'A';
        applyPermissions();
        const hash = (window.location.hash || '').replace('#', '');
        const view = VIEW_META[hash] && canView(hash) ? hash : firstAllowedView();
        navigate(view, { push: false });
    }

    function renderDate() {
        const node = $('#adminDate');
        if (!node) return;
        node.textContent = new Intl.DateTimeFormat('es-VE', {
            weekday: 'short',
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        }).format(new Date());
    }

    async function handleLogin(event) {
        event.preventDefault();
        const button = $('#loginSubmit');
        const box = $('#loginError');
        const email = $('#loginEmail').value.trim();
        const password = $('#loginPassword').value;
        if (box) box.hidden = true;
        if (button) {
            button.disabled = true;
            button.innerHTML = '<span class="spinner"></span> Verificando…';
        }
        try {
            const session = await api('admin/login', { method: 'POST', body: { email, password } });
            toast('Bienvenido de vuelta.', 'success');
            startSession(session);
        } catch (error) {
            if (box) {
                box.hidden = false;
                box.textContent = error.message;
            }
        } finally {
            if (button) {
                button.disabled = false;
                button.textContent = 'Entrar al panel';
            }
        }
    }

    async function logout() {
        try {
            await api('admin/logout', { method: 'POST' });
        } catch {
            // Ignore network issues on logout.
        }
        A.session = null;
        A.csrf = '';
        showLogin();
        toast('Sesión cerrada.', 'info');
    }

    /* ================= Navigation ================= */

    function navigate(view, options = {}) {
        if (!VIEW_META[view]) view = 'dashboard';
        if (!canView(view)) {
            toast('No tienes acceso a esa sección.', 'error');
            view = firstAllowedView();
        }
        A.view = view;
        $$('.admin-nav-item').forEach(item => {
            item.classList.toggle('is-active', item.dataset.view === view);
        });
        const meta = VIEW_META[view];
        $('#viewKicker').textContent = meta.kicker;
        $('#viewTitle').textContent = meta.title;
        if (options.push !== false) {
            history.replaceState(null, '', '#' + view);
        }
        closeDrawer();
        closeModal();
        loadView();
    }

    async function loadView() {
        const host = $('#adminView');
        if (!host) return;
        if (A.loadingView) return;
        A.loadingView = true;
        host.innerHTML = loadingSkeleton();
        try {
            if (A.view === 'dashboard') await loadDashboard();
            else if (A.view === 'orders') await loadOrders();
            else if (A.view === 'menu') await loadMenu();
            else if (A.view === 'inventory') await loadInventory();
            else if (A.view === 'drivers') await loadDrivers();
            else if (A.view === 'customers') await loadCustomers();
            else if (A.view === 'settings') await loadSettings();
            else if (A.view === 'users') await loadUsers();
        } catch (error) {
            host.innerHTML = errorState(error.message);
        } finally {
            A.loadingView = false;
            $('#adminSidebar')?.classList.remove('is-open');
        }
    }

    function loadingSkeleton() {
        return `
            <div class="stat-grid">
                ${Array.from({ length: 4 }).map(() => '<div class="skeleton-block" style="height:112px"></div>').join('')}
            </div>
            <div class="skeleton-block" style="height:300px"></div>
        `;
    }

    function errorState(message) {
        return `
            <div class="admin-card">
                <div class="empty-block">
                    <span>⚠️</span>
                    ${esc(message || 'No pudimos cargar esta sección.')}
                    <div style="margin-top:14px"><button class="admin-btn admin-btn-primary" data-refresh-view>Reintentar</button></div>
                </div>
            </div>
        `;
    }

    async function refreshBadges() {
        try {
            const data = await api('admin/dashboard', { quiet: true });
            const ordersBadge = $('#navOrdersBadge');
            if (ordersBadge) {
                ordersBadge.textContent = String(data.pending_orders || 0);
                ordersBadge.hidden = !data.pending_orders;
            }
            const stockBadge = $('#navStockBadge');
            if (stockBadge) {
                stockBadge.textContent = String(data.low_stock_count || 0);
                stockBadge.hidden = !data.low_stock_count;
            }
        } catch {
            // Badges are non-critical.
        }
    }

    /* ================= Dashboard ================= */

    async function loadDashboard() {
        const data = await api('admin/dashboard');
        const host = $('#adminView');
        const today = data.today || {};
        const week = data.week || {};
        const delta = today.yesterday_usd > 0
            ? Math.round(((today.sales_usd - today.yesterday_usd) / today.yesterday_usd) * 100)
            : null;
        const topProducts = (data.top_products || []).map((product, index) => `
            <div class="top-product">
                <span class="top-product-rank">${index + 1}</span>
                <span class="top-product-name">${esc(product.product_name)}</span>
                <span class="top-product-qty">${product.qty} und</span>
                <span class="top-product-value">${usd(product.revenue)}</span>
            </div>
        `).join('');
        const lowStock = (data.low_stock || []).map(item => `
            <div class="low-stock-item">
                <strong>${esc(item.name)}</strong>
                <span>${Number(item.stock).toFixed(2)} ${esc(item.unit)} / mín ${Number(item.min_stock).toFixed(2)}</span>
            </div>
        `).join('');
        const recentRows = (data.recent_orders || []).map(order => `
            <tr class="is-clickable" data-order-id="${order.id}">
                <td class="strong">${esc(order.code)}</td>
                <td>${esc(order.customer_name)}<div class="muted">${esc(order.customer_phone)}</div></td>
                <td>${statusChip(order.status)}</td>
                <td class="num strong">${usd(order.total_usd)}</td>
            </tr>
        `).join('');

        host.innerHTML = `
            <div class="stat-grid">
                <div class="stat-card is-accent">
                    <div class="stat-card-top"><span class="stat-label">Ventas de hoy</span><span class="stat-icon">🔥</span></div>
                    <div class="stat-value">${usd(today.sales_usd)}</div>
                    <div class="stat-foot ${delta === null ? 'is-neutral' : ''}">
                        ${delta === null ? `${usd(today.yesterday_usd)} ayer` : `<strong>${delta >= 0 ? '+' : ''}${delta}%</strong> vs. ayer`}
                    </div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Pedidos de hoy</span><span class="stat-icon">🧾</span></div>
                    <div class="stat-value">${today.orders_count}<small>pedidos</small></div>
                    <div class="stat-foot">Ticket promedio ${usd(today.avg_ticket)}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Por atender</span><span class="stat-icon">⏳</span></div>
                    <div class="stat-value">${data.pending_orders}<small>activos</small></div>
                    <div class="stat-foot is-neutral">${data.pending_payments} pagos por revisar</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Últimos 7 días</span><span class="stat-icon">📈</span></div>
                    <div class="stat-value">${usd(week.sales_usd)}</div>
                    <div class="stat-foot">${week.orders_count} pedidos · ${data.customers} clientes</div>
                </div>
            </div>

            <div class="dash-grid">
                <div class="dash-stack">
                    <div class="admin-card">
                        <div class="admin-card-head">
                            <h3>Pedidos recientes</h3>
                            <button class="admin-btn admin-btn-sm" type="button" data-view="orders">Ver todos</button>
                        </div>
                        <div class="table-wrap">
                            ${recentRows ? `
                                <table class="admin-table">
                                    <thead><tr><th>Código</th><th>Cliente</th><th>Estado</th><th class="num">Total</th></tr></thead>
                                    <tbody>${recentRows}</tbody>
                                </table>
                            ` : '<div class="empty-block"><span>🧾</span>Aún no hay pedidos registrados.</div>'}
                        </div>
                    </div>
                    <div class="admin-card">
                        <div class="admin-card-head"><h3>Más vendidos · 30 días</h3><span>${topProducts ? 'Top 6' : ''}</span></div>
                        <div class="admin-card-body">
                            ${topProducts || '<div class="builder-empty">Todavía no hay ventas para calcular los favoritos.</div>'}
                        </div>
                    </div>
                </div>

                <div class="dash-stack">
                    <div class="admin-card">
                        <div class="admin-card-head">
                            <h3>Stock bajo</h3>
                            <button class="admin-btn admin-btn-sm" type="button" data-view="inventory">Inventario</button>
                        </div>
                        <div class="admin-card-body">
                            ${lowStock || '<div class="builder-empty">Todo el inventario está por encima del mínimo. 👌</div>'}
                        </div>
                    </div>
                    <div class="admin-card">
                        <div class="admin-card-head"><h3>Tasa del día</h3><span>USD → Bs</span></div>
                        <div class="admin-card-body">
                            <div class="stat-value">${bs(data.exchange_rate)}</div>
                            <div class="stat-foot is-neutral">Por cada dólar. Editable en Ajustes.</div>
                            <div style="margin-top:12px"><button class="admin-btn admin-btn-sm" type="button" data-view="settings">Actualizar tasa</button></div>
                        </div>
                    </div>
                    <div class="admin-card">
                        <div class="admin-card-head"><h3>Acciones rápidas</h3></div>
                        <div class="admin-card-body" style="display:flex;flex-direction:column;gap:7px">
                            <button class="admin-btn" type="button" data-new-product>+ Nuevo producto</button>
                            <button class="admin-btn" type="button" data-inventory-movement>Registrar merma / reposición</button>
                            <button class="admin-btn" type="button" data-view="orders">Revisar pagos</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        refreshBadges();
    }

    /* ================= Orders ================= */

    async function loadOrders() {
        const data = await api('admin/orders', {
            params: {
                status: A.filters.status,
                payment_status: A.filters.payment_status,
                q: A.filters.q
            }
        });
        const orders = Array.isArray(data) ? data : [];
        const host = $('#adminView');
        host.innerHTML = `
            <div class="view-head">
                <div>
                    <h2>Gestión de pedidos</h2>
                    <p>Confirma, prepara y entrega. Los pagos digitales se validan aquí.</p>
                </div>
                <div class="view-head-actions">
                    <button class="admin-btn" type="button" data-refresh-view>Actualizar</button>
                </div>
            </div>

            <div class="filter-bar">
                <input class="admin-input" id="orderSearch" placeholder="Buscar código, cliente o teléfono…" value="${esc(A.filters.q)}">
                <select class="admin-select" id="orderStatusFilter">
                    <option value="">Todos los estados</option>
                    ${Object.entries(STATUS_LABELS).map(([value, label]) => `<option value="${value}" ${A.filters.status === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}
                </select>
                <select class="admin-select" id="orderPaymentFilter">
                    <option value="">Todos los pagos</option>
                    ${Object.entries(PAYMENT_LABELS).map(([value, label]) => `<option value="${value}" ${A.filters.payment_status === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}
                </select>
                <button class="admin-btn" type="button" data-clear-order-filters>Limpiar</button>
                <span class="filter-count">${orders.length} pedidos</span>
            </div>

            <div class="admin-card">
                <div class="table-wrap">
                    ${orders.length ? `
                        <table class="admin-table">
                            <thead>
                                <tr>
                                    <th>Código</th>
                                    <th>Cliente</th>
                                    <th>Modalidad</th>
                                    <th class="num">Total</th>
                                    <th>Pago</th>
                                    <th>Estado</th>
                                    <th>Fecha</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                ${orders.map(order => `
                                    <tr class="is-clickable" data-order-id="${order.id}">
                                        <td class="strong">${esc(order.code)}</td>
                                        <td>
                                            <div class="strong" style="font-size: 13px">${esc(order.customer_name)}</div>
                                            <div class="muted">${esc(order.customer_phone)}</div>
                                        </td>
                                        <td>${esc(order.type_label || TYPE_LABELS[order.order_type] || order.order_type)}
                                            <div class="muted">${order.items_count} und</div>
                                        </td>
                                        <td class="num strong">${usd(order.total_usd)}</td>
                                        <td>${paymentChip(order.payment_status)}</td>
                                        <td>${statusChip(order.status)}</td>
                                        <td class="muted">${dateLabel(order.created_at)}</td>
                                        <td><button class="admin-btn admin-btn-sm" type="button" data-order-id="${order.id}">Ver</button></td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    ` : '<div class="empty-block"><span>🔎</span>No hay pedidos con esos filtros.</div>'}
                </div>
            </div>
        `;
    }

    /* ================= Order drawer ================= */

    function nextStatuses(order) {
        const map = {
            pending_confirmation: ['confirmed', 'cancelled'],
            confirmed: ['preparing', 'cancelled'],
            preparing: ['ready', 'cancelled'],
            ready: order.order_type === 'delivery' ? ['on_the_way', 'cancelled'] : ['delivered', 'cancelled'],
            on_the_way: ['delivered', 'cancelled'],
            delivered: [],
            cancelled: []
        };
        return map[order.status] || [];
    }

    async function openOrder(orderId) {
        const root = $('#drawerRoot');
        if (!root) return;
        root.hidden = false;
        document.body.classList.add('admin-lock');
        $('#drawerKicker').textContent = 'Pedido';
        $('#drawerTitle').textContent = 'Cargando…';
        $('#drawerBody').innerHTML = '<div class="skeleton-block" style="height:280px"></div>';
        try {
            const order = await api('admin/order', { params: { id: orderId } });
            if (order.order_type === 'delivery' && can('drivers.view')) {
                try { await ensureDriversLoaded(); } catch { /* drawer still works without assignment list */ }
            }
            A.drawerOrder = order;
            renderOrderDrawer(order);
        } catch (error) {
            $('#drawerBody').innerHTML = `<div class="empty-block">${esc(error.message)}</div>`;
        }
    }

    function renderOrderDrawer(order) {
        $('#drawerKicker').textContent = order.type_label || TYPE_LABELS[order.order_type] || 'Pedido';
        $('#drawerTitle').textContent = order.code;
        const items = (order.items || []).map(item => `
            <div class="order-line">
                <span class="order-line-qty">${item.quantity}x</span>
                <div>
                    <div class="order-line-name">${esc(item.product_name)}${item.variant_name ? ` · ${esc(item.variant_name)}` : ''}</div>
                    ${(item.options || []).length ? `<div class="order-line-opts">${esc(item.options.map(option => option.option_name).join(' · '))}</div>` : ''}
                    ${item.notes ? `<div class="order-line-opts">Nota: ${esc(item.notes)}</div>` : ''}
                </div>
                <span class="order-line-price">${usd(item.line_total)}</span>
            </div>
        `).join('');

        const payments = (order.payments || []).map(payment => `
            <div class="payment-box">
                <div class="payment-box-head">
                    <strong>${esc(payment.method_label || METHOD_LABELS[payment.method] || payment.method)} · ${usd(payment.amount_usd)}</strong>
                    ${paymentChip(payment.status)}
                </div>
                <div class="payment-box-grid">
                    ${payment.reference ? `<span>Referencia</span><strong>${esc(payment.reference)}</strong>` : ''}
                    ${payment.account_label ? `<span>Cuenta destino</span><strong>${esc(payment.account_label)}</strong>` : ''}
                    ${payment.bank ? `<span>Banco emisor</span><strong>${esc(payment.bank)}</strong>` : ''}
                    ${payment.phone ? `<span>Teléfono</span><strong>${esc(payment.phone)}</strong>` : ''}
                    ${payment.cedula ? `<span>Cédula / RIF</span><strong>${esc(payment.cedula)}</strong>` : ''}
                    <span>En Bs</span><strong>${bs(payment.amount_bs)}</strong>
                </div>
                ${payment.proof_url ? `<a class="proof-link" href="${esc(payment.proof_url)}" target="_blank" rel="noopener">Ver comprobante →</a>` : '<div class="proof-link" style="color:var(--muted-2);text-decoration:none">Sin comprobante adjunto</div>'}
            </div>
        `).join('');

        const history = (order.history || []).slice().reverse().map(row => `
            <div class="history-line">
                <span class="history-dot"></span>
                <div>
                    <strong>${esc(STATUS_LABELS[row.status] || row.status)}</strong>
                    <div>${esc(row.note || '')} · ${dateLabel(row.created_at)}${row.created_by ? ` · ${esc(row.created_by)}` : ''}</div>
                </div>
            </div>
        `).join('');

        const canManageOrders = can('orders.manage');
        const canHandlePayments = can('orders.payments');
        const statusButtons = canManageOrders ? nextStatuses(order).map(status => `
            <button class="admin-btn admin-btn-sm ${status === 'cancelled' ? 'admin-btn-danger' : 'admin-btn-gold'}" type="button" data-order-status="${status}">
                ${status === 'cancelled' ? 'Cancelar pedido' : `Pasar a ${STATUS_LABELS[status]}`}
            </button>
        `).join('') : '';

        const paymentButtons = !canHandlePayments || order.payment_status === 'verified' || order.payment_status === 'rejected'
            ? ''
            : `
                <button class="admin-btn admin-btn-sm admin-btn-green" type="button" data-payment-action="verify">Verificar pago</button>
                <button class="admin-btn admin-btn-sm admin-btn-danger" type="button" data-payment-action="reject">Rechazar</button>
                ${order.payment_status === 'under_review' || order.payment_status === 'partial' ? '<button class="admin-btn admin-btn-sm" type="button" data-payment-action="partial">Marcar parcial</button>' : ''}
            `;

        const deliveryInfo = order.order_type === 'delivery'
            ? `<div class="meta-box"><span>Zona</span><strong>${esc(order.delivery_zone_name || '—')}</strong></div>
               <div class="meta-box"><span>Dirección</span><strong>${esc(order.delivery_address || '—')}</strong></div>
               ${order.delivery_lat !== null && order.delivery_lng !== null ? `<div class="meta-box"><span>Ubicación GPS</span><strong><a class="driver-phone" href="https://www.google.com/maps?q=${encodeURIComponent(`${order.delivery_lat},${order.delivery_lng}`)}" target="_blank" rel="noopener">Abrir en el mapa →</a></strong></div>` : ''}
               ${order.delivery_reference ? `<div class="meta-box" style="grid-column:span 2"><span>Referencia</span><strong>${esc(order.delivery_reference)}</strong></div>` : ''}`
            : order.order_type === 'dinein'
                ? `<div class="meta-box"><span>Mesa</span><strong>${esc(order.dinein_table || '—')}</strong></div>
                   <div class="meta-box"><span>Personas</span><strong>${order.dinein_guests || '—'}</strong></div>`
                : `<div class="meta-box" style="grid-column:span 2"><span>Retiro</span><strong>${esc(order.requested_time || 'Lo antes posible')}</strong></div>`;

        let deliveryAssignment = '';
        if (order.order_type === 'delivery') {
            const activeDrivers = (A.drivers?.drivers || []).filter(driver => Number(driver.active));
            const currentDriver = order.driver;
            const canAssign = can('orders.manage');
            const events = (order.delivery_events || []).slice().reverse().map(event => `
                <div class="history-line">
                    <span class="history-dot"></span>
                    <div>
                        <strong>${esc(event.stage_label || DELIVERY_STAGE_LABELS[event.stage] || event.stage)}</strong>
                        <div>${esc(event.note || '')} · ${dateLabel(event.created_at)}${event.driver_name ? ` · ${esc(event.driver_name)}` : ''}</div>
                    </div>
                </div>
            `).join('');
            const driverCard = currentDriver
                ? `<div class="driver-assign-current">
                        ${driverAvatarHTML(currentDriver, true)}
                        <div>
                            <strong>${esc(currentDriver.name)}</strong>
                            <span>${esc(currentDriver.vehicle_type_label || '')} · ${esc(currentDriver.vehicle_plate || '')}</span>
                        </div>
                        ${driverWhatsapp(currentDriver.phone) ? `<a class="admin-btn admin-btn-sm admin-btn-green" href="${esc(driverWhatsapp(currentDriver.phone))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
                    </div>`
                : '<div class="builder-empty">Sin repartidor asignado todavía.</div>';
            const assignControl = canAssign ? `
                <div class="driver-assign-row">
                    <select class="admin-select" id="drawerDriverSelect">
                        <option value="0">Sin asignar</option>
                        ${activeDrivers.map(driver => `<option value="${driver.id}" ${Number(order.driver_id) === Number(driver.id) ? 'selected' : ''}>${esc(driver.name)} · ${esc(driver.availability_label || '')}${Number(driver.active_orders) ? ` · ${driver.active_orders} activos` : ''}</option>`).join('')}
                    </select>
                    <button class="admin-btn admin-btn-gold admin-btn-sm" type="button" data-assign-drawer-order="${order.id}">Asignar</button>
                </div>
                ${activeDrivers.length ? '' : '<p class="form-note">No hay repartidores activos. Créalos en la sección Delivery.</p>'}
            ` : '';
            deliveryAssignment = `
                <div class="drawer-section">
                    <div class="drawer-section-title"><span>Repartidor</span><span>${esc(order.delivery_status_label || DELIVERY_STAGE_LABELS[order.delivery_status] || 'Sin repartidor')}</span></div>
                    ${driverCard}
                    ${assignControl}
                    <div style="margin-top:12px">${events || '<div class="builder-empty">Sin movimientos de entrega.</div>'}</div>
                </div>
            `;
        }

        $('#drawerBody').innerHTML = `
            <div class="order-code-line">
                <h3>${esc(order.code)}</h3>
                ${statusChip(order.status)}
                ${paymentChip(order.payment_status)}
            </div>
            <div style="color:var(--muted-2);font-size: 12px;margin-top:4px">${dateLabel(order.created_at)} · ${esc(order.type_label || TYPE_LABELS[order.order_type])}</div>

            <div class="order-meta-grid">
                <div class="meta-box"><span>Cliente</span><strong>${esc(order.customer_name)}</strong></div>
                <div class="meta-box"><span>Teléfono</span><strong>${esc(order.customer_phone)}</strong></div>
                ${order.customer_cedula ? `<div class="meta-box"><span>Cédula</span><strong>${esc(order.customer_cedula)}</strong></div>` : ''}
                ${order.customer_email ? `<div class="meta-box"><span>Correo</span><strong>${esc(order.customer_email)}</strong></div>` : ''}
                ${deliveryInfo}
            </div>

            ${deliveryAssignment}

            <div class="drawer-section" style="margin-top:18px">
                <div class="drawer-section-title"><span>Productos</span><span>${order.items_count} und</span></div>
                ${items || '<div class="builder-empty">Sin productos.</div>'}
            </div>

            <div class="drawer-section">
                <div class="drawer-section-title"><span>Totales</span><span>Tasa ${Number(order.exchange_rate).toFixed(2)}</span></div>
                <div class="money-rows">
                    <div class="money-row"><span>Subtotal</span><strong>${usd(order.subtotal)}</strong></div>
                    <div class="money-row"><span>Delivery</span><strong>${usd(order.delivery_fee)}</strong></div>
                    ${order.discount > 0 ? `<div class="money-row"><span>Descuento</span><strong>-${usd(order.discount)}</strong></div>` : ''}
                    <div class="money-row total"><span>Total</span><strong>${usd(order.total_usd)}</strong></div>
                    <div class="money-row"><span>En bolívares</span><strong>${bs(order.total_bs)}</strong></div>
                </div>
            </div>

            <div class="drawer-section">
                <div class="drawer-section-title"><span>Pagos</span><span>${esc(order.payment_status_label)}</span></div>
                ${payments || '<div class="builder-empty">Sin pagos registrados.</div>'}
                ${order.notes ? `<div class="warning-note" style="margin-top:8px"><span>📝</span><span>${esc(order.notes)}</span></div>` : ''}
                <div class="status-actions" style="margin-top:10px">${paymentButtons}</div>
            </div>

            <div class="drawer-section">
                <div class="drawer-section-title"><span>Avanzar pedido</span></div>
                <div class="status-actions">${statusButtons || '<span style="color:var(--muted-2);font-size: 12px">Este pedido no tiene más transiciones.</span>'}</div>
            </div>

            <div class="drawer-section">
                <div class="drawer-section-title"><span>Historial</span></div>
                ${history || '<div class="builder-empty">Sin movimientos.</div>'}
            </div>

            <div class="form-actions">
                <button class="admin-btn admin-btn-green" type="button" data-order-whatsapp>Reenviar comanda</button>
                <a class="admin-btn" href="https://wa.me/${esc(String(order.customer_phone || '').replace(/\D+/g, ''))}" target="_blank" rel="noopener">WhatsApp cliente</a>
            </div>
        `;
    }

    async function updateOrderStatus(status) {
        const order = A.drawerOrder;
        if (!order) return;
        if (status === 'cancelled' && !window.confirm('¿Cancelar este pedido? El inventario se devolverá si ya estaba confirmado.')) return;
        try {
            const updated = await api('admin/order/status', {
                method: 'POST',
                body: { order_id: order.id, status }
            });
            A.drawerOrder = updated;
            renderOrderDrawer(updated);
            toast(`Pedido actualizado a ${STATUS_LABELS[status] || status}.`, 'success');
            refreshAfterChange();
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    async function updatePayment(action) {
        const order = A.drawerOrder;
        if (!order) return;
        if (action === 'reject' && !window.confirm('¿Rechazar el pago de este pedido?')) return;
        try {
            const updated = await api('admin/order/payment', {
                method: 'POST',
                body: { order_id: order.id, action }
            });
            A.drawerOrder = updated;
            renderOrderDrawer(updated);
            toast('Estado del pago actualizado.', 'success');
            refreshAfterChange();
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    function refreshAfterChange() {
        refreshBadges();
        if (A.view === 'orders') loadOrders().catch(() => {});
        else if (A.view === 'dashboard') loadDashboard().catch(() => {});
    }

    function closeDrawer() {
        const root = $('#drawerRoot');
        if (!root) return;
        root.hidden = true;
        document.body.classList.remove('admin-lock');
        A.drawerOrder = null;
    }

    /* ================= Modal helpers ================= */

    function openModal({ kicker = 'Editar', title = 'Formulario', body = '', wide = false }) {
        const root = $('#modalRoot');
        if (!root) return;
        root.hidden = false;
        document.body.classList.add('admin-lock');
        $('#modalKicker').textContent = kicker;
        $('#modalTitle').textContent = title;
        $('#modalBody').innerHTML = body;
        const panel = root.querySelector('.admin-modal');
        if (panel) panel.classList.toggle('is-wide', wide);
    }

    function closeModal() {
        const root = $('#modalRoot');
        if (!root) return;
        root.hidden = true;
        document.body.classList.remove('admin-lock');
    }

    /* ================= Menu ================= */

    async function loadMenu() {
        const data = await api('admin/menu');
        A.menu = data;
        const categories = data.categories || [];
        const products = data.products || [];
        const activeCategory = A.menuCategory;
        const visible = activeCategory
            ? products.filter(product => Number(product.category_id) === Number(activeCategory))
            : products;
        const category = categories.find(item => Number(item.id) === Number(activeCategory));
        const manage = can('menu.manage');

        const categoryItems = categories.map(item => `
            <div class="category-list-item ${Number(activeCategory) === Number(item.id) ? 'is-active' : ''}" data-menu-category="${item.id}">
                <span class="cat-dot" style="background:${esc(item.accent || '#d94327')}"></span>
                <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(item.emoji)} ${esc(item.name)}</span>
                <span class="cat-count">${item.product_count}</span>
                ${manage ? `<button class="builder-remove" type="button" data-edit-category="${item.id}" title="Editar categoría" aria-label="Editar categoría">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m14 6 4 4"/></svg>
                </button>` : ''}
            </div>
        `).join('');

        const rows = visible.map(product => {
            const cat = categories.find(item => Number(item.id) === Number(product.category_id));
            const optionCount = (product.option_groups || []).reduce((sum, group) => sum + (group.options || []).length, 0);
            return `
                <tr>
                    <td>
                        <div class="product-cell">
                            <span class="product-emoji-box">${esc(product.emoji || '🍽️')}</span>
                            <div style="min-width:0">
                                <strong>${esc(product.name)}</strong>
                                <span>${esc(cat?.name || '—')} · ${(product.variants || []).length} variantes · ${optionCount} opciones</span>
                            </div>
                        </div>
                    </td>
                    <td class="num strong">${usd(product.base_price)}</td>
                    <td>
                        ${Number(product.available) ? '<span class="tag green">Disponible</span>' : '<span class="tag red">Agotado</span>'}
                        ${Number(product.featured) ? ' <span class="tag gold">Favorito</span>' : ''}
                        ${product.badge ? ` <span class="tag">${esc(product.badge)}</span>` : ''}
                    </td>
                    <td class="num muted">${product.prep_minutes} min</td>
                    <td>
                        <div class="row-actions">
                            ${manage ? `
                                <button class="admin-btn admin-btn-sm" type="button" data-edit-product="${product.id}">Editar</button>
                                <button class="admin-btn admin-btn-sm admin-btn-danger" type="button" data-delete-product="${product.id}">×</button>
                            ` : '<span class="muted">Solo lectura</span>'}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        $('#adminView').innerHTML = `
            <div class="view-head">
                <div>
                    <h2>Menú y catálogo</h2>
                    <p>Productos, precios, variantes, opciones y recetas de inventario.</p>
                </div>
                <div class="view-head-actions">
                    ${manage ? `
                        <button class="admin-btn" type="button" data-new-category>+ Categoría</button>
                        <button class="admin-btn admin-btn-gold" type="button" data-new-product>+ Producto</button>
                    ` : ''}
                </div>
            </div>

            <div class="menu-layout">
                <div class="admin-card">
                    <div class="admin-card-head"><h3>Categorías</h3><span>${categories.length}</span></div>
                    <div class="admin-card-body">
                        <div class="category-list">
                            <button class="category-list-item ${!activeCategory ? 'is-active' : ''}" type="button" data-menu-category="all">
                                <span class="cat-dot" style="background:var(--gold)"></span>
                                <span style="flex:1;text-align:left">Todo el menú</span>
                                <span class="cat-count">${products.length}</span>
                            </button>
                            ${categoryItems}
                        </div>
                    </div>
                </div>

                <div class="admin-card">
                    <div class="admin-card-head">
                        <h3>${activeCategory ? esc(category?.name || 'Productos') : 'Todos los productos'}</h3>
                        <span>${visible.length} productos</span>
                    </div>
                    <div class="table-wrap">
                        ${visible.length ? `
                            <table class="admin-table" style="min-width:720px">
                                <thead><tr><th>Producto</th><th class="num">Precio</th><th>Estado</th><th class="num">Prep.</th><th></th></tr></thead>
                                <tbody>${rows}</tbody>
                            </table>
                        ` : '<div class="empty-block"><span>🍽️</span>No hay productos en esta categoría. Crea el primero.</div>'}
                    </div>
                </div>
            </div>
        `;
    }

    function blankProduct(categoryId) {
        return {
            id: 0,
            category_id: categoryId || A.menu?.categories?.[0]?.id || 0,
            name: '',
            base_price: 0,
            emoji: '🍽️',
            badge: '',
            description: '',
            prep_minutes: 20,
            sort_order: 0,
            pricing_rule: 'standard',
            available: 1,
            featured: 0,
            variants: [],
            option_groups: [],
            recipe: []
        };
    }

    function openProductForm(productId) {
        if (!A.menu) return;
        let product;
        if (productId) {
            const source = A.menu.products.find(item => Number(item.id) === Number(productId));
            if (!source) return;
            product = JSON.parse(JSON.stringify(source));
            product.variants = (product.variants || []).map(variant => ({
                name: variant.name,
                price: num(variant.price),
                is_default: Number(variant.is_default)
            }));
            product.option_groups = (product.option_groups || []).map(group => ({
                name: group.name,
                group_type: group.group_type,
                is_required: Number(group.is_required),
                min_select: num(group.min_select),
                max_select: num(group.max_select, 1),
                pricing_rule: group.pricing_rule || 'standard',
                helper_text: group.helper_text || '',
                options: (group.options || []).map(option => ({
                    name: option.name,
                    price_delta: num(option.price_delta),
                    is_default: Number(option.is_default),
                    active: Number(option.active)
                }))
            }));
            product.recipe = (product.recipe || []).map(ingredient => ({
                inventory_item_id: Number(ingredient.inventory_item_id),
                quantity: num(ingredient.quantity)
            }));
        } else {
            product = blankProduct(Number(A.menuCategory) || 0);
        }
        A.editor = product;
        openModal({
            kicker: product.id ? 'Editar producto' : 'Nuevo producto',
            title: product.id ? product.name : 'Crear producto',
            body: productFormHTML(),
            wide: true
        });
    }

    function productFormHTML() {
        const e = A.editor;
        if (!e) return '';
        const categories = A.menu?.categories || [];
        const inventory = A.menu?.inventory || [];
        return `
            <form id="productForm">
                <div class="admin-field-row three">
                    <div class="admin-field">
                        <label for="pfName">Nombre <span class="req">*</span></label>
                        <input class="admin-input" id="pfName" value="${esc(e.name)}" placeholder="Ej. Parrilla mixta" required>
                    </div>
                    <div class="admin-field">
                        <label for="pfCategory">Categoría <span class="req">*</span></label>
                        <select class="admin-select" id="pfCategory">
                            ${categories.map(category => `<option value="${category.id}" ${Number(e.category_id) === Number(category.id) ? 'selected' : ''}>${esc(category.emoji)} ${esc(category.name)}</option>`).join('')}
                        </select>
                    </div>
                    <div class="admin-field">
                        <label for="pfPrice">Precio base USD <span class="req">*</span></label>
                        <input class="admin-input" id="pfPrice" type="number" min="0" step="0.01" value="${num(e.base_price).toFixed(2)}">
                    </div>
                </div>

                <div class="admin-field-row three">
                    <div class="admin-field">
                        <label for="pfEmoji">Emoji / ícono</label>
                        <input class="admin-input" id="pfEmoji" value="${esc(e.emoji)}" maxlength="8">
                    </div>
                    <div class="admin-field">
                        <label for="pfBadge">Etiqueta (opcional)</label>
                        <input class="admin-input" id="pfBadge" value="${esc(e.badge)}" maxlength="40" placeholder="Ej. Nuevo">
                    </div>
                    <div class="admin-field">
                        <label for="pfPrep">Tiempo de preparación (min)</label>
                        <input class="admin-input" id="pfPrep" type="number" min="1" max="240" value="${num(e.prep_minutes, 20)}">
                    </div>
                </div>

                <div class="admin-field">
                    <label for="pfDesc">Descripción</label>
                    <textarea class="admin-textarea" id="pfDesc" maxlength="400" placeholder="Ingredientes, acompañantes, porción…">${esc(e.description)}</textarea>
                </div>

                <div class="admin-field-row three">
                    <div class="admin-field">
                        <label for="pfRule">Regla de precio</label>
                        <select class="admin-select" id="pfRule">
                            <option value="standard" ${e.pricing_rule === 'standard' ? 'selected' : ''}>Estándar</option>
                            <option value="three_for_2_50" ${e.pricing_rule === 'three_for_2_50' ? 'selected' : ''}>Promo 3 por $2.50</option>
                        </select>
                    </div>
                    <div class="admin-field">
                        <label for="pfSort">Orden</label>
                        <input class="admin-input" id="pfSort" type="number" value="${num(e.sort_order)}">
                    </div>
                    <div class="admin-field" style="justify-content:flex-end">
                        <label class="switch-line" style="border:0;padding:0">
                            <div><strong>Disponible</strong><span>Visible para clientes</span></div>
                            <span class="switch"><input type="checkbox" id="pfAvailable" ${Number(e.available) ? 'checked' : ''}><i></i></span>
                        </label>
                        <label class="switch-line" style="border:0;padding:0">
                            <div><strong>Favorito</strong><span>Aparece destacado</span></div>
                            <span class="switch"><input type="checkbox" id="pfFeatured" ${Number(e.featured) ? 'checked' : ''}><i></i></span>
                        </label>
                    </div>
                </div>

                <div class="builder-section">
                    <div class="builder-head">
                        <strong>Variantes / presentaciones</strong>
                        <button class="admin-btn admin-btn-sm" type="button" data-add-variant>+ Variante</button>
                    </div>
                    <div class="builder-empty" style="margin-bottom:6px">Ej. Personal, Grande, 1 litro. Si hay variantes, el precio base se ignora.</div>
                    <div data-variants-list>
                        ${(e.variants || []).map((variant, index) => `
                            <div class="builder-row" data-variant-row style="grid-template-columns:1.5fr .8fr .8fr 30px">
                                <input class="admin-input" data-v-name value="${esc(variant.name)}" placeholder="Nombre">
                                <input class="admin-input" data-v-price type="number" min="0" step="0.01" value="${num(variant.price).toFixed(2)}" placeholder="Precio">
                                <label class="check-line"><input type="checkbox" data-v-default ${Number(variant.is_default) ? 'checked' : ''}> Principal</label>
                                <button class="builder-remove" type="button" data-remove-variant="${index}" aria-label="Quitar variante">
                                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                                </button>
                            </div>
                        `).join('') || '<div class="builder-empty">Sin variantes: se usa el precio base.</div>'}
                    </div>
                </div>

                <div class="builder-section">
                    <div class="builder-head">
                        <strong>Grupos de opciones</strong>
                        <button class="admin-btn admin-btn-sm" type="button" data-add-group>+ Grupo</button>
                    </div>
                    <div data-groups-list>
                        ${(e.option_groups || []).map((group, gi) => groupEditorHTML(group, gi)).join('') || '<div class="builder-empty">Sin opciones adicionales.</div>'}
                    </div>
                </div>

                <div class="builder-section">
                    <div class="builder-head">
                        <strong>Receta de inventario</strong>
                        <button class="admin-btn admin-btn-sm" type="button" data-add-ingredient>+ Insumo</button>
                    </div>
                    <div class="builder-empty" style="margin-bottom:6px">Se descuenta del inventario al confirmar cada pedido.</div>
                    <div data-recipe-list>
                        ${(e.recipe || []).map((ingredient, index) => `
                            <div class="builder-row ingredients" data-recipe-row>
                                <select class="admin-select" data-r-item>
                                    <option value="">Selecciona insumo…</option>
                                    ${inventory.map(item => `<option value="${item.id}" ${Number(ingredient.inventory_item_id) === Number(item.id) ? 'selected' : ''}>${esc(item.name)} (${esc(item.unit)})</option>`).join('')}
                                </select>
                                <input class="admin-input" data-r-qty type="number" min="0" step="0.001" value="${num(ingredient.quantity)}" placeholder="Cantidad">
                                <button class="builder-remove" type="button" data-remove-ingredient="${index}" aria-label="Quitar insumo">
                                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                                </button>
                            </div>
                        `).join('') || '<div class="builder-empty">Sin receta: no descuenta inventario.</div>'}
                    </div>
                </div>

                <div class="form-actions">
                    <button class="admin-btn admin-btn-gold" type="submit" id="productSaveBtn">Guardar producto</button>
                    <button class="admin-btn" type="button" data-close-admin-modal>Cancelar</button>
                </div>
            </form>
        `;
    }

    function groupEditorHTML(group, gi) {
        return `
            <div class="builder-section" data-group-row style="background:rgba(0,0,0,.12)">
                <div class="builder-head">
                    <strong>Grupo ${gi + 1}</strong>
                    <button class="builder-remove" type="button" data-remove-group="${gi}" aria-label="Quitar grupo">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                    </button>
                </div>
                <div class="builder-row" style="grid-template-columns:1.4fr .8fr .7fr 30px">
                    <input class="admin-input" data-g-name value="${esc(group.name)}" placeholder="Nombre del grupo">
                    <select class="admin-select" data-g-type>
                        <option value="single" ${group.group_type === 'single' ? 'selected' : ''}>Una opción</option>
                        <option value="multiple" ${group.group_type === 'multiple' ? 'selected' : ''}>Varias opciones</option>
                    </select>
                    <label class="check-line"><input type="checkbox" data-g-required ${Number(group.is_required) ? 'checked' : ''}> Obligatorio</label>
                    <span></span>
                </div>
                <div class="builder-row" style="grid-template-columns:1fr 1fr 1fr 1.4fr">
                    <input class="admin-input" data-g-min type="number" min="0" value="${num(group.min_select)}" placeholder="Mín." title="Mínimo">
                    <input class="admin-input" data-g-max type="number" min="1" value="${num(group.max_select, 1)}" placeholder="Máx." title="Máximo">
                    <select class="admin-select" data-g-rule>
                        <option value="standard" ${group.pricing_rule !== 'three_for_2_50' ? 'selected' : ''}>Precio normal</option>
                        <option value="three_for_2_50" ${group.pricing_rule === 'three_for_2_50' ? 'selected' : ''}>3 por $2.50</option>
                    </select>
                    <input class="admin-input" data-g-helper value="${esc(group.helper_text)}" placeholder="Texto de ayuda">
                </div>
                <div data-options-list>
                    ${(group.options || []).map((option, oi) => optionEditorHTML(option, gi, oi)).join('') || '<div class="builder-empty">Sin opciones en este grupo.</div>'}
                </div>
                <button class="admin-btn admin-btn-sm builder-add" type="button" data-add-option="${gi}">+ Opción</button>
            </div>
        `;
    }

    function optionEditorHTML(option, gi, oi) {
        return `
            <div class="builder-row options" data-option-row style="grid-template-columns:1.4fr .6fr .5fr .5fr 30px">
                <input class="admin-input" data-o-name value="${esc(option.name)}" placeholder="Nombre de la opción">
                <input class="admin-input" data-o-price type="number" step="0.01" value="${num(option.price_delta).toFixed(2)}" placeholder="+$">
                <label class="check-line"><input type="checkbox" data-o-default ${Number(option.is_default) ? 'checked' : ''}> Def</label>
                <label class="check-line"><input type="checkbox" data-o-active ${Number(option.active) !== 0 ? 'checked' : ''}> Act</label>
                <button class="builder-remove" type="button" data-remove-option="${gi},${oi}" aria-label="Quitar opción">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                </button>
            </div>
        `;
    }

    function readProductForm() {
        const e = A.editor;
        if (!e) return null;
        e.name = $('#pfName').value.trim();
        e.category_id = Number($('#pfCategory').value);
        e.base_price = num($('#pfPrice').value);
        e.emoji = $('#pfEmoji').value.trim() || '🍽️';
        e.badge = $('#pfBadge').value.trim();
        e.description = $('#pfDesc').value.trim();
        e.prep_minutes = num($('#pfPrep').value, 20);
        e.sort_order = num($('#pfSort').value);
        e.pricing_rule = $('#pfRule').value;
        e.available = $('#pfAvailable').checked ? 1 : 0;
        e.featured = $('#pfFeatured').checked ? 1 : 0;
        e.variants = $$('[data-variant-row]').map(row => ({
            name: $('[data-v-name]', row).value.trim(),
            price: num($('[data-v-price]', row).value),
            is_default: $('[data-v-default]', row).checked ? 1 : 0
        }));
        e.option_groups = $$('[data-group-row]').map(row => ({
            name: $('[data-g-name]', row).value.trim(),
            group_type: $('[data-g-type]', row).value,
            is_required: $('[data-g-required]', row).checked ? 1 : 0,
            min_select: num($('[data-g-min]', row).value),
            max_select: num($('[data-g-max]', row).value, 1),
            pricing_rule: $('[data-g-rule]', row).value,
            helper_text: $('[data-g-helper]', row).value.trim(),
            options: Array.from(row.querySelectorAll('[data-option-row]')).map(optionRow => ({
                name: $('[data-o-name]', optionRow).value.trim(),
                price_delta: num($('[data-o-price]', optionRow).value),
                is_default: $('[data-o-default]', optionRow).checked ? 1 : 0,
                active: $('[data-o-active]', optionRow).checked ? 1 : 0
            }))
        }));
        e.recipe = $$('[data-recipe-row]').map(row => ({
            inventory_item_id: Number($('[data-r-item]', row).value),
            quantity: num($('[data-r-qty]', row).value)
        }));
        return e;
    }

    function refreshProductFormBody() {
        const root = $('#modalRoot');
        const body = $('#modalBody');
        if (!root || !body) return;
        const scroll = body.scrollTop;
        body.innerHTML = productFormHTML();
        body.scrollTop = scroll;
        $('#modalTitle').textContent = A.editor?.id ? A.editor.name : 'Crear producto';
    }

    function syncAndMutateEditor(mutator) {
        readProductForm();
        mutator(A.editor);
        refreshProductFormBody();
    }

    async function saveProduct(event) {
        event.preventDefault();
        const payload = readProductForm();
        if (!payload) return;
        if (!payload.name) {
            toast('El nombre del producto es obligatorio.', 'error');
            $('#pfName')?.focus();
            return;
        }
        if (!payload.category_id) {
            toast('Selecciona una categoría.', 'error');
            return;
        }
        const button = $('#productSaveBtn');
        if (button) {
            button.disabled = true;
            button.innerHTML = '<span class="spinner"></span> Guardando…';
        }
        try {
            const result = await api('admin/product/save', { method: 'POST', body: payload });
            closeModal();
            toast(payload.id ? 'Producto actualizado.' : 'Producto creado.', 'success');
            A.menuCategory = payload.category_id || A.menuCategory;
            await loadMenu();
            return result;
        } catch (error) {
            toast(error.message, 'error');
            if (button) {
                button.disabled = false;
                button.textContent = 'Guardar producto';
            }
        }
    }

    async function deleteProduct(id) {
        const product = A.menu?.products.find(item => Number(item.id) === Number(id));
        if (!window.confirm(`¿Eliminar "${product?.name || 'este producto'}"? Esta acción no se puede deshacer.`)) return;
        try {
            await api('admin/product/delete', { method: 'POST', body: { id } });
            toast('Producto eliminado.', 'success');
            await loadMenu();
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    function openCategoryForm(categoryId) {
        if (!A.menu) return;
        let category = {
            id: 0,
            name: '',
            emoji: '🍽️',
            accent: '#d94327',
            description: '',
            sort_order: (A.menu.categories || []).length + 1,
            active: 1
        };
        if (categoryId) {
            const source = A.menu.categories.find(item => Number(item.id) === Number(categoryId));
            if (!source) return;
            category = { ...source };
        }
        A.categoryEditingId = Number(category.id) || 0;
        openModal({
            kicker: category.id ? 'Editar categoría' : 'Nueva categoría',
            title: category.id ? category.name : 'Crear categoría',
            body: `
                <form id="categoryForm">
                    <div class="admin-field-row three">
                        <div class="admin-field">
                            <label for="cfName">Nombre <span class="req">*</span></label>
                            <input class="admin-input" id="cfName" value="${esc(category.name)}" placeholder="Ej. Parrillas" required>
                        </div>
                        <div class="admin-field">
                            <label for="cfEmoji">Emoji</label>
                            <input class="admin-input" id="cfEmoji" value="${esc(category.emoji)}" maxlength="8">
                        </div>
                        <div class="admin-field">
                            <label for="cfAccent">Color</label>
                            <input class="admin-input" id="cfAccent" value="${esc(category.accent)}" placeholder="#d94327">
                        </div>
                    </div>
                    <div class="admin-field">
                        <label for="cfDesc">Descripción</label>
                        <textarea class="admin-textarea" id="cfDesc" maxlength="250">${esc(category.description)}</textarea>
                    </div>
                    <div class="admin-field-row">
                        <div class="admin-field">
                            <label for="cfSort">Orden</label>
                            <input class="admin-input" id="cfSort" type="number" value="${num(category.sort_order)}">
                        </div>
                        <div class="admin-field" style="justify-content:flex-end">
                            <label class="switch-line" style="border:0;padding:0">
                                <div><strong>Categoría activa</strong><span>Visible en el menú</span></div>
                                <span class="switch"><input type="checkbox" id="cfActive" ${Number(category.active) !== 0 ? 'checked' : ''}><i></i></span>
                            </label>
                        </div>
                    </div>
                    <div class="form-actions">
                        <button class="admin-btn admin-btn-gold" type="submit" id="categorySaveBtn">Guardar categoría</button>
                        ${category.id ? `<button class="admin-btn admin-btn-danger" type="button" data-delete-category="${category.id}">Eliminar</button>` : ''}
                        <button class="admin-btn" type="button" data-close-admin-modal>Cancelar</button>
                    </div>
                </form>
            `
        });
    }

    async function saveCategory(event) {
        event.preventDefault();
        const name = $('#cfName').value.trim();
        if (!name) {
            toast('El nombre de la categoría es obligatorio.', 'error');
            return;
        }
        const payload = {
            name,
            emoji: $('#cfEmoji').value.trim() || '🍽️',
            accent: $('#cfAccent').value.trim() || '#d94327',
            description: $('#cfDesc').value.trim(),
            sort_order: num($('#cfSort').value),
            active: $('#cfActive').checked ? 1 : 0
        };
        const editingId = A.categoryEditingId || 0;
        if (editingId) payload.id = editingId;
        const button = $('#categorySaveBtn');
        if (button) button.disabled = true;
        try {
            await api('admin/category/save', { method: 'POST', body: payload });
            A.categoryEditingId = 0;
            closeModal();
            toast(editingId ? 'Categoría actualizada.' : 'Categoría creada.', 'success');
            A.menuCategory = null;
            await loadMenu();
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            if (button) button.disabled = false;
        }
    }

    async function deleteCategory(id) {
        const category = A.menu?.categories.find(item => Number(item.id) === Number(id));
        if (!window.confirm(`¿Eliminar la categoría "${category?.name || ''}"? Solo se puede si no tiene productos.`)) return;
        try {
            await api('admin/category/delete', { method: 'POST', body: { id } });
            toast('Categoría eliminada.', 'success');
            closeModal();
            A.menuCategory = null;
            await loadMenu();
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    /* ================= Inventory ================= */

    async function loadInventory() {
        const data = await api('admin/inventory');
        A.inventory = data;
        const items = data.items || [];
        const movements = data.movements || [];
        const manage = can('inventory.manage');
        const lowCount = items.filter(item => item.low_stock && Number(item.active)).length;
        const expiringCount = items.filter(item => (item.expiring_soon || item.expired) && Number(item.active)).length;
        const totalValue = num(data.total_value, items.reduce((sum, item) => sum + num(item.value), 0));

        const rows = items.map(item => {
            const meta = unitMeta(item.unit);
            const stockColor = (item.low_stock || item.expired) ? 'var(--red)' : 'var(--cream)';
            return `
                <tr>
                    <td>
                        <div class="strong" style="font-size: 13px">${esc(item.name)}</div>
                        <div class="muted">${esc(meta.label)} (${esc(meta.short)})${Number(item.active) ? '' : ' · inactivo'}</div>
                    </td>
                    <td class="num">
                        <span style="color:${stockColor};font-weight:800">${formatQty(item.stock, meta.precision)} ${esc(meta.short)}</span>
                    </td>
                    <td class="num muted">${formatQty(item.min_stock, meta.precision)} ${esc(meta.short)}</td>
                    <td class="num">${usd(item.unit_cost)}</td>
                    <td class="num strong">${usd(item.value)}</td>
                    <td>${expiryCell(item)}</td>
                    <td>
                        ${item.expired ? '<span class="tag red">Vencido</span>'
                            : item.expiring_soon ? '<span class="tag gold">Por vencer</span>'
                            : item.low_stock ? '<span class="tag red">Stock bajo</span>'
                            : '<span class="tag green">OK</span>'}
                    </td>
                    ${manage ? `
                        <td>
                            <div class="row-actions">
                                <button class="admin-btn admin-btn-sm" type="button" data-inventory-edit="${item.id}">Editar</button>
                                <button class="admin-btn admin-btn-sm" type="button" data-inventory-movement="${item.id}">Mov.</button>
                            </div>
                        </td>
                    ` : ''}
                </tr>
            `;
        }).join('');

        const movementRows = movements.map(movement => {
            const delta = num(movement.quantity);
            return `
                <div class="movement-line">
                    <div>
                        <strong>${esc(movement.inventory_name)}</strong>
                        <span>${esc(movement.movement_type)} · ${dateLabel(movement.created_at)}${movement.note ? ` · ${esc(movement.note)}` : ''}</span>
                    </div>
                    <span class="movement-qty ${delta < 0 ? 'neg' : 'pos'}">${delta > 0 ? '+' : ''}${formatQty(delta, 3)} ${esc(movement.unit_short || unitMeta(movement.unit).short)}</span>
                </div>
            `;
        }).join('');

        $('#adminView').innerHTML = `
            <div class="view-head">
                <div>
                    <h2>Inventario y caducidad</h2>
                    <p>Stock exacto en kilos, gramos, litros, mililitros o unidades, con valor total y control de vencimientos.</p>
                </div>
                <div class="view-head-actions">
                    ${manage ? `
                        <button class="admin-btn" type="button" data-inventory-movement>Registrar entrada / salida</button>
                        <button class="admin-btn admin-btn-gold" type="button" data-inventory-new>+ Insumo</button>
                    ` : ''}
                </div>
            </div>

            <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Insumos activos</span><span class="stat-icon">📦</span></div>
                    <div class="stat-value">${items.filter(item => Number(item.active)).length}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Stock bajo</span><span class="stat-icon">⚠️</span></div>
                    <div class="stat-value" style="color:${lowCount ? 'var(--red)' : 'var(--cream)'}">${lowCount}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Por vencer / vencidos</span><span class="stat-icon">📅</span></div>
                    <div class="stat-value" style="color:${expiringCount ? 'var(--red)' : 'var(--cream)'}">${expiringCount}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Valor total del inventario</span><span class="stat-icon">💰</span></div>
                    <div class="stat-value">${usd(totalValue)}</div>
                </div>
            </div>

            <div class="inventory-grid">
                <div class="admin-card">
                    <div class="admin-card-head"><h3>Insumos</h3><span>${items.length} registrados · Valor total ${usd(totalValue)}</span></div>
                    <div class="table-wrap">
                        ${items.length ? `
                            <table class="admin-table" style="min-width:900px">
                                <thead><tr><th>Insumo</th><th class="num">Stock</th><th class="num">Mínimo</th><th class="num">Costo unit.</th><th class="num">Valor total</th><th>Caducidad</th><th>Estado</th>${manage ? '<th></th>' : ''}</tr></thead>
                                <tbody>${rows}</tbody>
                            </table>
                        ` : '<div class="empty-block"><span>📦</span>No hay insumos registrados.</div>'}
                    </div>
                </div>
                <div class="admin-card">
                    <div class="admin-card-head"><h3>Movimientos recientes</h3><span>Últimos 80 · con unidad</span></div>
                    <div class="admin-card-body">${movementRows || '<div class="builder-empty">Sin movimientos todavía.</div>'}</div>
                </div>
            </div>
        `;
        refreshBadges();
    }

    function openInventoryForm(itemId) {
        const items = A.inventory?.items || [];
        const item = itemId ? items.find(row => Number(row.id) === Number(itemId)) : null;
        const source = item || { id: 0, name: '', unit: 'kg', stock: 0, min_stock: 0, unit_cost: 0, expiry_date: '', active: 1 };
        const meta = unitMeta(source.unit);
        A.inventoryUnit = unitMeta(source.unit).value;
        openModal({
            kicker: item ? 'Editar insumo' : 'Nuevo insumo',
            title: item ? item.name : 'Crear insumo',
            body: `
                <form id="inventoryForm">
                    <div class="admin-field-row three">
                        <div class="admin-field">
                            <label for="ifName">Nombre <span class="req">*</span></label>
                            <input class="admin-input" id="ifName" value="${esc(source.name)}" placeholder="Ej. Queso blanco" required>
                        </div>
                        <div class="admin-field">
                            <label for="ifUnit">Unidad de medida</label>
                            <select class="admin-select" id="ifUnit">${unitOptions(meta.value)}</select>
                        </div>
                        <div class="admin-field">
                            <label for="ifCost">Costo por <span data-cost-unit>${esc(meta.short)}</span></label>
                            <input class="admin-input" id="ifCost" type="number" min="0" step="0.01" value="${num(source.unit_cost).toFixed(2)}">
                        </div>
                    </div>
                    <div class="admin-field-row three">
                        <div class="admin-field">
                            <label for="ifStock">Stock actual (<span data-stock-unit>${esc(meta.short)}</span>)</label>
                            <input class="admin-input" id="ifStock" type="number" min="0" step="0.001" value="${num(source.stock)}">
                        </div>
                        <div class="admin-field">
                            <label for="ifMin">Stock mínimo (<span data-min-unit>${esc(meta.short)}</span>)</label>
                            <input class="admin-input" id="ifMin" type="number" min="0" step="0.001" value="${num(source.min_stock)}">
                        </div>
                        <div class="admin-field">
                            <label for="ifExpiry">Fecha de caducidad</label>
                            <input class="admin-input" id="ifExpiry" type="date" value="${esc(source.expiry_date || '')}">
                        </div>
                    </div>
                    <div class="warning-note"><span>ℹ️</span><span>El <strong>Valor total</strong> se calcula como stock × costo unitario. Si cambias entre Kilos/Gramos o Litros/Ml, las cantidades se convierten automáticamente.</span></div>
                    <label class="switch-line" style="margin-bottom:12px">
                        <div><strong>Insumo activo</strong><span>Se usa en recetas y movimientos</span></div>
                        <span class="switch"><input type="checkbox" id="ifActive" ${Number(source.active) !== 0 ? 'checked' : ''}><i></i></span>
                    </label>
                    <div class="form-actions">
                        <button class="admin-btn admin-btn-gold" type="submit" id="inventorySaveBtn">Guardar insumo</button>
                        <button class="admin-btn" type="button" data-close-admin-modal>Cancelar</button>
                    </div>
                </form>
            `
        });
        A.inventoryEditingId = Number(source.id) || 0;
    }

    async function saveInventory(event) {
        event.preventDefault();
        const name = $('#ifName').value.trim();
        if (!name) {
            toast('El nombre del insumo es obligatorio.', 'error');
            return;
        }
        const payload = {
            id: A.inventoryEditingId || 0,
            name,
            unit: $('#ifUnit').value,
            stock: num($('#ifStock').value),
            min_stock: num($('#ifMin').value),
            unit_cost: num($('#ifCost').value),
            expiry_date: $('#ifExpiry').value || '',
            active: $('#ifActive').checked ? 1 : 0
        };
        const button = $('#inventorySaveBtn');
        if (button) button.disabled = true;
        try {
            await api('admin/inventory/save', { method: 'POST', body: payload });
            closeModal();
            toast(payload.id ? 'Insumo actualizado.' : 'Insumo creado.', 'success');
            await loadInventory();
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            if (button) button.disabled = false;
        }
    }

    function openMovementForm(itemId) {
        const items = (A.inventory?.items || []).filter(item => Number(item.active));
        if (!items.length) {
            toast('Primero crea un insumo.', 'error');
            return;
        }
        const selected = items.find(item => Number(itemId) === Number(item.id)) || items[0];
        const selectedMeta = unitMeta(selected.unit);
        openModal({
            kicker: 'Movimiento',
            title: 'Entrada / salida de inventario',
            body: `
                <form id="movementForm">
                    <div class="admin-field">
                        <label for="mfItem">Insumo <span class="req">*</span></label>
                        <select class="admin-select" id="mfItem">
                            ${items.map(item => {
                                const meta = unitMeta(item.unit);
                                return `<option value="${item.id}" ${Number(itemId) === Number(item.id) ? 'selected' : ''}>${esc(item.name)} · ${formatQty(item.stock, meta.precision)} ${esc(meta.short)}</option>`;
                            }).join('')}
                        </select>
                    </div>
                    <div class="admin-field-row three">
                        <div class="admin-field">
                            <label for="mfType">Tipo</label>
                            <select class="admin-select" id="mfType">
                                <option value="restock">Entrada (sumar stock)</option>
                                <option value="waste">Salida / merma (restar)</option>
                                <option value="adjustment">Ajuste (fijar stock exacto)</option>
                            </select>
                        </div>
                        <div class="admin-field">
                            <label for="mfQty">Cantidad (<span id="mfUnit">${esc(selectedMeta.short)}</span>)</label>
                            <input class="admin-input" id="mfQty" type="number" min="0" step="0.001" value="1">
                        </div>
                        <div class="admin-field">
                            <label for="mfNote">Nota</label>
                            <input class="admin-input" id="mfNote" placeholder="Opcional">
                        </div>
                    </div>
                    <div class="warning-note"><span>ℹ️</span><span><strong>Entrada</strong> suma inventario, <strong>salida/merma</strong> resta y <strong>ajuste</strong> fija el stock exacto. La cantidad se registra en la unidad del insumo.</span></div>
                    <div class="form-actions">
                        <button class="admin-btn admin-btn-gold" type="submit" id="movementSaveBtn">Registrar movimiento</button>
                        <button class="admin-btn" type="button" data-close-admin-modal>Cancelar</button>
                    </div>
                </form>
            `
        });
    }

    async function saveMovement(event) {
        event.preventDefault();
        const payload = {
            inventory_item_id: Number($('#mfItem').value),
            movement_type: $('#mfType').value,
            quantity: num($('#mfQty').value),
            note: $('#mfNote').value.trim()
        };
        if (!payload.inventory_item_id) {
            toast('Selecciona un insumo.', 'error');
            return;
        }
        const button = $('#movementSaveBtn');
        if (button) button.disabled = true;
        try {
            await api('admin/inventory/movement', { method: 'POST', body: payload });
            closeModal();
            toast('Movimiento registrado.', 'success');
            await loadInventory();
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            if (button) button.disabled = false;
        }
    }

    /* ================= Customers ================= */

    async function loadCustomers() {
        const customers = await api('admin/customers', { params: { q: A.customerSearch } });
        const rows = (customers || []).map(customer => `
            <tr>
                <td>
                    <div class="strong" style="font-size: 13px">${esc(customer.name)}</div>
                    <div class="muted">${esc(customer.cedula || 'Sin cédula')}</div>
                </td>
                <td>${esc(customer.phone)}</td>
                <td class="num"><span class="tag gold">${customer.points} pts</span></td>
                <td class="num">${customer.orders_count}</td>
                <td class="num strong">${usd(customer.total_spent)}</td>
                <td class="muted">${dateLabel(customer.updated_at || customer.created_at)}</td>
                <td>
                    <div class="row-actions">
                        <a class="admin-btn admin-btn-sm admin-btn-green" href="https://wa.me/${esc(String(customer.phone || '').replace(/\D+/g, ''))}" target="_blank" rel="noopener">WhatsApp</a>
                    </div>
                </td>
            </tr>
        `).join('');

        $('#adminView').innerHTML = `
            <div class="view-head">
                <div>
                    <h2>Clientes y fidelidad</h2>
                    <p>Historial de compras y puntos acumulados por teléfono.</p>
                </div>
                <div class="view-head-actions">
                    <button class="admin-btn" type="button" data-refresh-view>Actualizar</button>
                </div>
            </div>
            <div class="filter-bar">
                <input class="admin-input" id="customerSearch" placeholder="Buscar por nombre, teléfono o cédula…" value="${esc(A.customerSearch)}">
                <span class="filter-count">${(customers || []).length} clientes</span>
            </div>
            <div class="admin-card">
                <div class="table-wrap">
                    ${(customers || []).length ? `
                        <table class="admin-table" style="min-width:720px">
                            <thead><tr><th>Cliente</th><th>Teléfono</th><th class="num">Puntos</th><th class="num">Pedidos</th><th class="num">Consumo</th><th>Última compra</th><th></th></tr></thead>
                            <tbody>${rows}</tbody>
                        </table>
                    ` : '<div class="empty-block"><span>👥</span>No hay clientes registrados todavía.</div>'}
                </div>
            </div>
        `;
    }

    /* ================= Users ================= */

    async function loadUsers() {
        const data = await api('admin/users');
        A.users = data;
        const users = data.users || [];
        const roles = data.roles || {};
        const manage = can('users.manage');
        const activeCount = users.filter(user => Number(user.active)).length;

        const rows = users.map(user => {
            const isSelf = Number(user.id) === Number(A.session?.id);
            const permissions = Array.isArray(user.permissions) ? user.permissions : [];
            const roleClass = user.role === 'owner' ? 'gold' : user.role === 'manager' ? 'red' : 'green';
            return `
                <tr>
                    <td>
                        <div class="strong" style="font-size: 13px">${esc(user.name)}${isSelf ? ' <span class="tag">Tú</span>' : ''}</div>
                        <div class="muted">${esc(user.email)}</div>
                    </td>
                    <td><span class="tag ${roleClass}">${esc(roles[user.role] || user.role)}</span></td>
                    <td class="num">${user.role === 'owner' ? 'Acceso total' : `${permissions.length} permisos`}</td>
                    <td>${Number(user.active) ? '<span class="tag green">Activo</span>' : '<span class="tag red">Inactivo</span>'}</td>
                    <td class="muted">${user.last_login_at ? dateLabel(user.last_login_at) : 'Sin acceso'}</td>
                    <td>
                        <div class="row-actions">
                            ${manage ? `
                                <button class="admin-btn admin-btn-sm" type="button" data-user-edit="${user.id}">Editar</button>
                                ${isSelf ? '' : `<button class="admin-btn admin-btn-sm admin-btn-danger" type="button" data-user-delete="${user.id}" aria-label="Eliminar usuario">×</button>`}
                            ` : '<span class="muted">Solo lectura</span>'}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        $('#adminView').innerHTML = `
            <div class="view-head">
                <div>
                    <h2>Usuarios y permisos</h2>
                    <p>Crea cuentas para tu equipo con permisos específicos, siempre por debajo del administrador.</p>
                </div>
                <div class="view-head-actions">
                    ${manage ? '<button class="admin-btn admin-btn-gold" type="button" data-user-new>+ Usuario</button>' : ''}
                </div>
            </div>

            <div class="stat-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Usuarios</span><span class="stat-icon">👥</span></div>
                    <div class="stat-value">${users.length}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Activos</span><span class="stat-icon">✅</span></div>
                    <div class="stat-value">${activeCount}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Administradores</span><span class="stat-icon">👑</span></div>
                    <div class="stat-value">${users.filter(user => user.role === 'owner').length}</div>
                </div>
            </div>

            <div class="admin-card">
                <div class="admin-card-head"><h3>Equipo de TORO GALLO</h3><span>${users.length} cuentas</span></div>
                <div class="table-wrap">
                    ${users.length ? `
                        <table class="admin-table" style="min-width:820px">
                            <thead><tr><th>Usuario</th><th>Rol</th><th class="num">Permisos</th><th>Estado</th><th>Último acceso</th><th></th></tr></thead>
                            <tbody>${rows}</tbody>
                        </table>
                    ` : '<div class="empty-block"><span>👥</span>No hay usuarios registrados.</div>'}
                </div>
            </div>

            <div class="admin-card" style="margin-top:16px">
                <div class="admin-card-head"><h3>Cómo funcionan los permisos</h3><span>Seguridad</span></div>
                <div class="admin-card-body">
                    <div class="permission-note-grid">
                        <div><strong>Administrador</strong><span>Acceso total, incluida la gestión de usuarios.</span></div>
                        <div><strong>Encargado</strong><span>Pedidos, menú, inventario, clientes y ajustes; sin usuarios.</span></div>
                        <div><strong>Cajero</strong><span>Atiende pedidos, verifica pagos y consulta menú e inventario.</span></div>
                    </div>
                </div>
            </div>
        `;
    }

    function userPermissionGroups(selected, role) {
        const catalog = A.users?.permissions || [];
        const selectedKeys = Array.isArray(selected) ? selected.map(String) : [];
        const isOwner = role === 'owner';
        const groups = {};
        catalog.forEach(permission => {
            if (!groups[permission.group]) groups[permission.group] = [];
            groups[permission.group].push(permission);
        });
        return Object.entries(groups).map(([group, permissions]) => `
            <div class="builder-section" style="background:rgba(0,0,0,.12)">
                <div class="builder-head"><strong>${esc(group)}</strong></div>
                <div class="permission-grid">
                    ${permissions.map(permission => `
                        <label class="check-line">
                            <input type="checkbox" data-user-permission="${esc(permission.key)}" ${isOwner || selectedKeys.includes(permission.key) ? 'checked' : ''} ${isOwner ? 'disabled' : ''}>
                            ${esc(permission.label)}
                        </label>
                    `).join('')}
                </div>
            </div>
        `).join('');
    }

    function openUserForm(userId) {
        const users = A.users?.users || [];
        const user = userId ? users.find(row => Number(row.id) === Number(userId)) : null;
        const roles = A.users?.roles || { owner: 'Administrador', manager: 'Encargado', cashier: 'Cajero' };
        const source = user || { id: 0, name: '', email: '', role: 'cashier', active: 1, permissions: A.users?.defaults?.cashier || [] };
        const isOwner = source.role === 'owner';
        openModal({
            kicker: user ? 'Editar usuario' : 'Nuevo usuario',
            title: user ? user.name : 'Crear cuenta',
            body: `
                <form id="userForm">
                    <div class="admin-field-row two">
                        <div class="admin-field">
                            <label for="ufName">Nombre <span class="req">*</span></label>
                            <input class="admin-input" id="ufName" value="${esc(source.name)}" placeholder="Ej. María Pérez" required>
                        </div>
                        <div class="admin-field">
                            <label for="ufEmail">Correo <span class="req">*</span></label>
                            <input class="admin-input" id="ufEmail" type="email" value="${esc(source.email)}" placeholder="usuario@torogallo.com" required>
                        </div>
                    </div>
                    <div class="admin-field-row two">
                        <div class="admin-field">
                            <label for="ufRole">Rol</label>
                            <select class="admin-select" id="ufRole">
                                ${Object.entries(roles).filter(([value]) => value !== 'owner' || A.session?.role === 'owner').map(([value, label]) => `<option value="${esc(value)}" ${source.role === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}
                            </select>
                        </div>
                        <div class="admin-field">
                            <label for="ufPassword">Contraseña ${user ? '<span class="muted">(dejar vacío para mantener)</span>' : '<span class="req">*</span>'}</label>
                            <input class="admin-input" id="ufPassword" type="password" minlength="8" ${user ? '' : 'required'} placeholder="Mínimo 8 caracteres">
                        </div>
                    </div>
                    <label class="switch-line" style="margin-bottom:12px">
                        <div><strong>Usuario activo</strong><span>Puede iniciar sesión en el panel</span></div>
                        <span class="switch"><input type="checkbox" id="ufActive" ${Number(source.active) !== 0 ? 'checked' : ''}><i></i></span>
                    </label>
                    <div class="builder-section" style="background:rgba(0,0,0,.08)">
                        <div class="builder-head">
                            <strong>Permisos del usuario</strong>
                            <span class="muted">El administrador siempre tiene acceso total</span>
                        </div>
                        <div id="userPermissionList">${userPermissionGroups(source.permissions, source.role)}</div>
                        <div class="warning-note"><span>ℹ️</span><span>Los permisos se aplican al instante en el menú y en el servidor. Un usuario nunca podrá superar el nivel del administrador principal.</span></div>
                    </div>
                    <div class="form-actions">
                        <button class="admin-btn admin-btn-gold" type="submit" id="userSaveBtn">${user ? 'Guardar cambios' : 'Crear usuario'}</button>
                        <button class="admin-btn" type="button" data-close-admin-modal>Cancelar</button>
                    </div>
                </form>
            `,
            wide: true
        });
        A.userEditingId = Number(source.id) || 0;
    }

    function applyUserRolePermissions(role) {
        const defaults = A.users?.defaults?.[role] || [];
        const isOwner = role === 'owner';
        $$('[data-user-permission]').forEach(node => {
            node.checked = isOwner || defaults.includes(node.dataset.userPermission);
            node.disabled = isOwner;
        });
    }

    async function saveUser(event) {
        event.preventDefault();
        const role = $('#ufRole').value;
        const permissions = $$('[data-user-permission]').filter(node => node.checked).map(node => node.dataset.userPermission);
        const payload = {
            id: A.userEditingId || 0,
            name: $('#ufName').value.trim(),
            email: $('#ufEmail').value.trim(),
            role,
            password: $('#ufPassword').value,
            active: $('#ufActive').checked ? 1 : 0,
            permissions
        };
        if (!payload.name || !payload.email) {
            toast('Nombre y correo son obligatorios.', 'error');
            return;
        }
        const button = $('#userSaveBtn');
        if (button) button.disabled = true;
        try {
            await api('admin/user/save', { method: 'POST', body: payload });
            closeModal();
            toast(payload.id ? 'Usuario actualizado.' : 'Usuario creado.', 'success');
            await loadUsers();
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            if (button) button.disabled = false;
        }
    }

    async function deleteUser(id) {
        const user = (A.users?.users || []).find(row => Number(row.id) === Number(id));
        if (!user) return;
        if (!window.confirm(`¿Eliminar la cuenta de ${user.name}? Esta acción no se puede deshacer.`)) return;
        try {
            await api('admin/user/delete', { method: 'POST', body: { id: Number(id) } });
            toast('Usuario eliminado.', 'success');
            await loadUsers();
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    /* ================= Settings ================= */

    const DAY_LABELS = {
        mon: 'Lunes', tue: 'Martes', wed: 'Miércoles', thu: 'Jueves',
        fri: 'Viernes', sat: 'Sábado', sun: 'Domingo'
    };

    /* ================= Delivery / Repartidores ================= */

    function driverAvatarHTML(driver, small = false) {
        const size = small ? 34 : 46;
        if (driver.photo_url) {
            return `<img class="driver-avatar" src="${esc(driver.photo_url)}" alt="${esc(driver.name)}" width="${size}" height="${size}" loading="lazy">`;
        }
        const initials = String(driver.name || '?').trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('').toUpperCase();
        return `<span class="driver-avatar driver-avatar-fallback" style="width:${size}px;height:${size}px">${esc(initials)}</span>`;
    }

    function driverWhatsapp(phone) {
        const digits = String(phone || '').replace(/\D+/g, '');
        if (!digits) return '';
        const full = digits.startsWith('0') && digits.length === 11 ? '58' + digits.slice(1) : digits;
        return `https://wa.me/${full}`;
    }

    async function ensureDriversLoaded() {
        if (A.drivers) return A.drivers;
        A.drivers = await api('admin/drivers');
        return A.drivers;
    }

    async function loadDrivers() {
        const data = await api('admin/drivers');
        A.drivers = data;
        const drivers = data.drivers || [];
        const stats = data.stats || {};
        const deliveryOrders = data.delivery_orders || [];
        const manage = can('drivers.manage');
        const canAssign = can('orders.manage');
        const activeDrivers = drivers.filter(driver => Number(driver.active));

        const driverRows = drivers.map(driver => {
            const wa = driverWhatsapp(driver.phone);
            const statusTag = Number(driver.active)
                ? (driver.availability === 'available' ? '<span class="tag green">Disponible</span>' : '<span class="tag red">No disponible</span>')
                : '<span class="tag">Pendiente</span>';
            return `
                <tr>
                    <td>
                        <div class="driver-cell">
                            ${driverAvatarHTML(driver)}
                            <div>
                                <div class="strong" style="font-size:13px">${esc(driver.name)}</div>
                                <div class="muted">${esc(driver.email)}</div>
                                ${Number(driver.delivered_today) ? `<div class="muted" style="color:var(--gold)">${driver.delivered_today} entregas hoy</div>` : ''}
                            </div>
                        </div>
                    </td>
                    <td>
                        <div class="strong" style="font-size:12.5px">${esc(driver.document_id || '—')}</div>
                        <div class="muted">C.I. / documento</div>
                    </td>
                    <td>
                        <div class="strong" style="font-size:12.5px">${esc(driver.vehicle_type_label || '—')} · ${esc(driver.vehicle_plate || 'sin placa')}</div>
                        <div class="muted">${esc([driver.vehicle_brand, driver.vehicle_model, driver.vehicle_color].filter(Boolean).join(' ') || 'Sin detalles')}</div>
                    </td>
                    <td>
                        ${wa ? `<a class="driver-phone" href="${esc(wa)}" target="_blank" rel="noopener">${esc(driver.phone)}</a>` : '<span class="muted">—</span>'}
                    </td>
                    <td>${statusTag}</td>
                    <td class="num">${Number(driver.active_orders) || 0} activos</td>
                    <td>
                        <div class="row-actions">
                            ${manage ? `
                                <button class="admin-btn admin-btn-sm" type="button" data-driver-edit="${driver.id}">Editar</button>
                                <button class="admin-btn admin-btn-sm admin-btn-danger" type="button" data-driver-delete="${driver.id}" aria-label="Eliminar">×</button>
                            ` : '<span class="muted">Solo lectura</span>'}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        const orderRows = deliveryOrders.map(order => {
            const select = canAssign ? `
                <select class="admin-select" data-delivery-driver-select="${order.id}">
                    <option value="0">Sin asignar</option>
                    ${activeDrivers.map(driver => `<option value="${driver.id}" ${Number(order.driver_id) === Number(driver.id) ? 'selected' : ''}>${esc(driver.name)} · ${esc(driver.availability_label || '')}</option>`).join('')}
                </select>
                <button class="admin-btn admin-btn-sm admin-btn-gold" type="button" data-delivery-assign-order="${order.id}">Asignar</button>
            ` : `<span class="muted">${esc(order.driver_name || 'Sin asignar')}</span>`;
            return `
                <tr>
                    <td>
                        <button class="order-code-link" type="button" data-order-id="${order.id}">${esc(order.code)}</button>
                        <div class="muted">${dateLabel(order.created_at)}</div>
                    </td>
                    <td>
                        <div class="strong" style="font-size:12.5px">${esc(order.customer_name)}</div>
                        <div class="muted">${esc(order.customer_phone || '')}</div>
                    </td>
                    <td><div class="delivery-address-cell">${esc(order.delivery_address || '—')}</div><div class="muted">${esc(order.delivery_zone_name || '')}</div></td>
                    <td><span class="tag ${order.driver_id ? 'gold' : ''}">${esc(order.delivery_stage_label || DELIVERY_STAGE_LABELS[order.delivery_status] || 'Sin repartidor')}</span></td>
                    <td><div class="delivery-assign-cell">${select}</div></td>
                </tr>
            `;
        }).join('');

        $('#adminView').innerHTML = `
            <div class="view-head">
                <div>
                    <h2>Delivery / Repartidores</h2>
                    <p>Registra a tu equipo de transporte, asigna pedidos y sigue cada etapa de la entrega.</p>
                </div>
                <div class="view-head-actions">
                    <a class="admin-btn" href="../transporte/" target="_blank" rel="noopener">Abrir panel Transporte</a>
                    ${manage ? '<button class="admin-btn admin-btn-gold" type="button" data-driver-new>+ Repartidor</button>' : ''}
                </div>
            </div>

            <div class="stat-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Repartidores</span><span class="stat-icon">🛵</span></div>
                    <div class="stat-value">${stats.total ?? drivers.length}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Disponibles</span><span class="stat-icon">✅</span></div>
                    <div class="stat-value">${stats.available ?? 0}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">En ruta</span><span class="stat-icon">📍</span></div>
                    <div class="stat-value">${stats.on_route ?? 0}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-top"><span class="stat-label">Pendientes</span><span class="stat-icon">⏳</span></div>
                    <div class="stat-value">${stats.pending ?? 0}</div>
                </div>
            </div>

            <div class="admin-card">
                <div class="admin-card-head"><h3>Entregas en curso</h3><span>${deliveryOrders.length} pedidos</span></div>
                <div class="table-wrap">
                    ${deliveryOrders.length ? `
                        <table class="admin-table" style="min-width:980px">
                            <thead><tr><th>Pedido</th><th>Cliente</th><th>Dirección</th><th>Etapa</th><th>Repartidor</th></tr></thead>
                            <tbody>${orderRows}</tbody>
                        </table>
                    ` : '<div class="empty-block"><span>📦</span>No hay pedidos de delivery activos en este momento.</div>'}
                </div>
            </div>

            <div class="admin-card" style="margin-top:16px">
                <div class="admin-card-head"><h3>Equipo de transporte</h3><span>${drivers.length} registros</span></div>
                <div class="table-wrap">
                    ${drivers.length ? `
                        <table class="admin-table" style="min-width:980px">
                            <thead><tr><th>Repartidor</th><th>Documento</th><th>Vehículo</th><th>WhatsApp</th><th>Estado</th><th class="num">Pedidos</th><th></th></tr></thead>
                            <tbody>${driverRows}</tbody>
                        </table>
                    ` : '<div class="empty-block"><span>🛵</span>Aún no hay repartidores. Crea el primero o comparte el registro de Transporte.</div>'}
                </div>
            </div>

            <div class="admin-card" style="margin-top:16px">
                <div class="admin-card-head"><h3>Cómo funciona Transporte</h3><span>Operación</span></div>
                <div class="admin-card-body">
                    <div class="permission-note-grid">
                        <div><strong>1. Registro</strong><span>El repartidor se registra en el panel Transporte con sus datos, foto y documento.</span></div>
                        <div><strong>2. Aprobación</strong><span>Activa su cuenta aquí. Solo las cuentas activas pueden iniciar sesión.</span></div>
                        <div><strong>3. Entrega</strong><span>Asigna el pedido y sigue los sellos: recibido, en camino, entregado y confirmado.</span></div>
                    </div>
                </div>
            </div>
        `;
    }

    function openDriverForm(driverId) {
        const drivers = A.drivers?.drivers || [];
        const driver = driverId ? drivers.find(row => Number(row.id) === Number(driverId)) : null;
        const source = driver || {
            id: 0,
            name: '',
            email: '',
            document_id: '',
            phone: '',
            vehicle_type: 'moto',
            vehicle_brand: '',
            vehicle_model: '',
            vehicle_color: '',
            vehicle_plate: '',
            availability: 'available',
            active: 1,
            photo_url: '',
            document_photo_url: ''
        };
        A.driverEditingId = Number(source.id) || 0;
        A.driverPhotoData = null;
        A.driverDocData = null;
        A.driverRemovePhoto = false;
        A.driverRemoveDoc = false;
        const types = A.drivers?.vehicle_types || { moto: 'Moto', carro: 'Carro', bicicleta: 'Bicicleta', otro: 'Otro' };
        openModal({
            kicker: driver ? 'Editar repartidor' : 'Nuevo repartidor',
            title: driver ? source.name : 'Registrar repartidor',
            wide: true,
            body: `
                <form id="driverForm">
                    <div class="admin-field-row two">
                        <div class="admin-field">
                            <label for="dfName">Nombre y apellido <span class="req">*</span></label>
                            <input class="admin-input" id="dfName" value="${esc(source.name)}" placeholder="Ej. Luis Contreras" required>
                        </div>
                        <div class="admin-field">
                            <label for="dfDocument">Cédula / documento <span class="req">*</span></label>
                            <input class="admin-input" id="dfDocument" value="${esc(source.document_id)}" placeholder="V-12345678" required>
                        </div>
                    </div>
                    <div class="admin-field-row two">
                        <div class="admin-field">
                            <label for="dfEmail">Correo de acceso <span class="req">*</span></label>
                            <input class="admin-input" id="dfEmail" type="email" value="${esc(source.email)}" placeholder="repartidor@correo.com" required>
                        </div>
                        <div class="admin-field">
                            <label for="dfPhone">Teléfono / WhatsApp <span class="req">*</span></label>
                            <input class="admin-input" id="dfPhone" value="${esc(source.phone)}" placeholder="0414-0000000" required>
                        </div>
                    </div>
                    <div class="admin-field-row two">
                        <div class="admin-field">
                            <label for="dfPassword">Contraseña ${driver ? '<span class="muted">(vacía = mantener)</span>' : '<span class="req">*</span>'}</label>
                            <input class="admin-input" id="dfPassword" type="password" minlength="8" ${driver ? '' : 'required'} placeholder="Mínimo 8 caracteres">
                        </div>
                        <div class="admin-field">
                            <label for="dfAvailability">Disponibilidad</label>
                            <select class="admin-select" id="dfAvailability">
                                <option value="available" ${source.availability === 'available' ? 'selected' : ''}>Disponible</option>
                                <option value="off_duty" ${source.availability === 'off_duty' ? 'selected' : ''}>Fuera de servicio</option>
                            </select>
                        </div>
                    </div>

                    <div class="builder-section" style="background:rgba(0,0,0,.1)">
                        <div class="builder-head"><strong>Vehículo</strong><span class="muted">Datos para identificar la unidad</span></div>
                        <div class="admin-field-row three">
                            <div class="admin-field">
                                <label for="dfVehicleType">Tipo</label>
                                <select class="admin-select" id="dfVehicleType">
                                    ${Object.entries(types).map(([value, label]) => `<option value="${esc(value)}" ${source.vehicle_type === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}
                                </select>
                            </div>
                            <div class="admin-field">
                                <label for="dfPlate">Placa <span class="req">*</span></label>
                                <input class="admin-input" id="dfPlate" value="${esc(source.vehicle_plate)}" placeholder="AE123CD" required>
                            </div>
                            <div class="admin-field">
                                <label for="dfVehicleColor">Color</label>
                                <input class="admin-input" id="dfVehicleColor" value="${esc(source.vehicle_color)}" placeholder="Negro">
                            </div>
                        </div>
                        <div class="admin-field-row two">
                            <div class="admin-field">
                                <label for="dfVehicleBrand">Marca</label>
                                <input class="admin-input" id="dfVehicleBrand" value="${esc(source.vehicle_brand)}" placeholder="Ej. Yamaha">
                            </div>
                            <div class="admin-field">
                                <label for="dfVehicleModel">Modelo</label>
                                <input class="admin-input" id="dfVehicleModel" value="${esc(source.vehicle_model)}" placeholder="Ej. FZ">
                            </div>
                        </div>
                    </div>

                    <div class="admin-field-row two">
                        <div class="admin-field">
                            <label>Foto de perfil</label>
                            <div class="driver-photo-editor">
                                <img id="dfPhotoPreview" class="driver-photo-preview" src="${esc(source.photo_url || '')}" alt="Foto de perfil" ${source.photo_url ? '' : 'hidden'}>
                                <div class="driver-photo-actions">
                                    <label class="admin-btn admin-btn-sm">Subir foto<input type="file" accept="image/jpeg,image/png,image/webp" data-driver-photo hidden></label>
                                    <button class="admin-btn admin-btn-sm" type="button" data-remove-driver-photo>Quitar</button>
                                </div>
                            </div>
                        </div>
                        <div class="admin-field">
                            <label>Foto del documento</label>
                            <div class="driver-photo-editor">
                                <img id="dfDocPreview" class="driver-photo-preview" src="${esc(source.document_photo_url || '')}" alt="Documento" ${source.document_photo_url ? '' : 'hidden'}>
                                <div class="driver-photo-actions">
                                    <label class="admin-btn admin-btn-sm">Subir documento<input type="file" accept="image/jpeg,image/png,image/webp" data-driver-doc hidden></label>
                                    <button class="admin-btn admin-btn-sm" type="button" data-remove-driver-doc>Quitar</button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <label class="switch-line" style="margin:12px 0">
                        <div><strong>Cuenta activa</strong><span>Puede iniciar sesión en el panel Transporte</span></div>
                        <span class="switch"><input type="checkbox" id="dfActive" ${Number(source.active) !== 0 ? 'checked' : ''}><i></i></span>
                    </label>

                    <div class="form-actions">
                        <button class="admin-btn admin-btn-gold" type="submit" id="driverSaveBtn">${driver ? 'Guardar cambios' : 'Crear repartidor'}</button>
                        <button class="admin-btn" type="button" data-close-admin-modal>Cancelar</button>
                    </div>
                </form>
            `
        });
    }

    async function saveDriverForm(event) {
        event.preventDefault();
        const payload = {
            id: A.driverEditingId || 0,
            name: $('#dfName').value.trim(),
            document_id: $('#dfDocument').value.trim(),
            email: $('#dfEmail').value.trim(),
            phone: $('#dfPhone').value.trim(),
            password: $('#dfPassword').value,
            availability: $('#dfAvailability').value,
            vehicle_type: $('#dfVehicleType').value,
            vehicle_plate: $('#dfPlate').value.trim(),
            vehicle_color: $('#dfVehicleColor').value.trim(),
            vehicle_brand: $('#dfVehicleBrand').value.trim(),
            vehicle_model: $('#dfVehicleModel').value.trim(),
            active: $('#dfActive').checked ? 1 : 0,
            photo_data: A.driverPhotoData || null,
            document_photo_data: A.driverDocData || null,
            remove_photo: A.driverRemovePhoto ? 1 : 0,
            remove_document_photo: A.driverRemoveDoc ? 1 : 0
        };
        if (!payload.name || !payload.email || !payload.document_id || !payload.phone || !payload.vehicle_plate) {
            toast('Completa nombre, correo, documento, teléfono y placa.', 'error');
            return;
        }
        const button = $('#driverSaveBtn');
        if (button) button.disabled = true;
        try {
            await api('admin/driver/save', { method: 'POST', body: payload });
            closeModal();
            toast(payload.id ? 'Repartidor actualizado.' : 'Repartidor creado.', 'success');
            await loadDrivers();
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            if (button) button.disabled = false;
        }
    }

    async function deleteDriver(id) {
        const driver = (A.drivers?.drivers || []).find(row => Number(row.id) === Number(id));
        if (!driver) return;
        if (!window.confirm(`¿Eliminar a ${driver.name}? Esta acción no se puede deshacer.`)) return;
        try {
            await api('admin/driver/delete', { method: 'POST', body: { id } });
            toast('Repartidor eliminado.', 'success');
            await loadDrivers();
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    async function assignDelivery(orderId, driverId) {
        try {
            await api('admin/order/assign', { method: 'POST', body: { order_id: orderId, driver_id: driverId } });
            toast(driverId ? 'Repartidor asignado.' : 'Pedido sin repartidor.', 'success');
            await loadDrivers();
            if (A.drawerOrder && Number(A.drawerOrder.id) === Number(orderId)) {
                A.drawerOrder = await api('admin/order', { params: { id: orderId } });
                renderOrderDrawer(A.drawerOrder);
            }
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    function readImageFile(file) {
        return new Promise((resolve, reject) => {
            if (file.size > 5 * 1024 * 1024) {
                reject(new Error('La imagen supera el máximo de 5 MB.'));
                return;
            }
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
            reader.readAsDataURL(file);
        });
    }

    async function loadSettings() {
        const data = await api('admin/settings');
        A.settings = data;
        const s = data.settings || {};
        const zones = data.zones || [];
        const accounts = Array.isArray(data.payment_accounts) ? data.payment_accounts : [];
        const hours = s.business_hours || {};
        const warning = (value) => String(value || '').includes('Configurar');
        const accountConfigured = accounts.some(account =>
            String(account.method || 'pago_movil') === 'pago_movil' &&
            Number(account.active) !== 0 &&
            String(account.bank || '').trim() !== '' &&
            String(account.cedula || '').trim() !== '' &&
            !warning(account.bank) &&
            !warning(account.cedula)
        );
        const legacyPaymentConfigured = String(s.payment_pago_movil_bank || '').trim() !== '' &&
            String(s.payment_pago_movil_cedula || '').trim() !== '' &&
            !warning(s.payment_pago_movil_bank) &&
            !warning(s.payment_pago_movil_cedula);
        const paymentWarning = (!accountConfigured && !legacyPaymentConfigured) || warning(s.payment_zelle_email);
        const mapPreview = mapEmbedUrl(s.map_lat, s.map_lng, s.map_zoom);
        const mapsLink = mapDirectionsUrl(s.map_lat, s.map_lng);

        const toggle = (key, title, helper, value) => `
            <label class="switch-line">
                <div><strong>${esc(title)}</strong><span>${esc(helper)}</span></div>
                <span class="switch"><input type="checkbox" data-setting="${key}" ${value ? 'checked' : ''}><i></i></span>
            </label>
        `;

        const dayRows = Object.entries(DAY_LABELS).map(([day, label]) => {
            const row = hours[day] || { open: '07:00', close: '23:00', closed: false };
            return `
                <div class="hours-row" data-hours-row data-day="${day}">
                    <span>${label}</span>
                    <input class="admin-input" type="time" data-h-open value="${esc(row.open)}">
                    <input class="admin-input" type="time" data-h-close value="${esc(row.close)}">
                    <label class="check-line"><input type="checkbox" data-h-closed ${row.closed ? 'checked' : ''}> Cerrado</label>
                </div>
            `;
        }).join('');

        const zoneRows = zones.map(zone => zoneEditorHTML(zone)).join('');

        const sourceAccounts = accounts.length ? accounts : [{
            label: 'Cuenta principal',
            bank: s.payment_pago_movil_bank || '',
            phone: s.payment_pago_movil_phone || '',
            cedula: s.payment_pago_movil_cedula || '',
            holder: s.payment_pago_movil_holder || '',
            active: 1
        }];
        const accountRows = sourceAccounts.map(account => paymentAccountEditorHTML(account)).join('');
        const manageSettings = can('settings.manage');

        $('#adminView').innerHTML = `
            <div class="view-head">
                <div>
                    <h2>Configuración</h2>
                    <p>Datos del negocio, pagos, horarios y zonas de delivery.</p>
                </div>
                <div class="view-head-actions">
                    ${manageSettings ? '<button class="admin-btn admin-btn-gold" type="button" data-save-settings>Guardar cambios</button>' : '<span class="tag gold">Solo lectura</span>'}
                </div>
            </div>

            <div class="settings-tabs">
                <button class="settings-tab is-active" type="button" data-settings-target="settingsBusiness">Negocio</button>
                <button class="settings-tab" type="button" data-settings-target="settingsSocial">Redes sociales</button>
                <button class="settings-tab" type="button" data-settings-target="settingsOperation">Operación</button>
                <button class="settings-tab" type="button" data-settings-target="settingsPayments">Pagos</button>
                <button class="settings-tab" type="button" data-settings-target="settingsHours">Horarios</button>
                <button class="settings-tab" type="button" data-settings-target="settingsZones">Zonas</button>
                <button class="settings-tab" type="button" data-settings-target="settingsSecurity">Seguridad</button>
            </div>

            ${paymentWarning ? `<div class="warning-note"><span>⚠️</span><span>Los datos de Pago Móvil y Zelle aún tienen valores de ejemplo. Actualízalos en la sección <strong>Pagos</strong> antes de recibir pedidos reales.</span></div>` : ''}

            <form id="settingsForm">
                <div class="settings-grid">
                    <div class="settings-panel" id="settingsBusiness">
                        <div class="settings-panel-head"><h3>Datos del negocio</h3><p>Información visible en la tienda y WhatsApp.</p></div>
                        <div class="settings-panel-body">
                            <div class="admin-field">
                                <label>Nombre del negocio</label>
                                <input class="admin-input" data-setting="business_name" value="${esc(s.business_name)}">
                            </div>
                            <div class="admin-field">
                                <label>Frase / tagline</label>
                                <input class="admin-input" data-setting="tagline" value="${esc(s.tagline)}">
                            </div>
                            <div class="admin-field-row">
                                <div class="admin-field">
                                    <label>WhatsApp (solo dígitos)</label>
                                    <input class="admin-input" data-setting="whatsapp_number" value="${esc(s.whatsapp_number)}" placeholder="584125887722">
                                </div>
                                <div class="admin-field">
                                    <label>WhatsApp visible</label>
                                    <input class="admin-input" data-setting="whatsapp_display" value="${esc(s.whatsapp_display)}" placeholder="+58 412-5887722">
                                </div>
                            </div>
                            <div class="admin-field">
                                <label>Dirección</label>
                                <textarea class="admin-textarea" data-setting="address">${esc(s.address)}</textarea>
                            </div>
                            <div class="admin-field">
                                <label>Punto de referencia</label>
                                <input class="admin-input" data-setting="landmark" value="${esc(s.landmark)}">
                            </div>
                            <div class="admin-field-row three">
                                <div class="admin-field">
                                    <label>Latitud del local</label>
                                    <input class="admin-input" data-setting="map_lat" value="${esc(s.map_lat)}" placeholder="Ej. 10.078600">
                                </div>
                                <div class="admin-field">
                                    <label>Longitud del local</label>
                                    <input class="admin-input" data-setting="map_lng" value="${esc(s.map_lng)}" placeholder="Ej. -69.126500">
                                </div>
                                <div class="admin-field">
                                    <label>Zoom del mapa</label>
                                    <input class="admin-input" type="number" min="3" max="21" step="1" data-setting="map_zoom" value="${esc(s.map_zoom || '16')}">
                                </div>
                            </div>
                            <div class="map-preview" id="settingsMapPreview">
                                ${mapPreview
                                    ? `<iframe src="${esc(mapPreview)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Vista previa del mapa"></iframe>`
                                    : '<div class="map-empty">Agrega latitud y longitud para ver la vista previa del mapa.</div>'}
                            </div>
                            <div class="map-preview-meta">
                                <a id="settingsMapLink" href="${esc(mapsLink || '#')}" target="_blank" rel="noopener" ${mapsLink ? '' : 'hidden'}>Abrir en Google Maps →</a>
                                <span>Abre Google Maps, haz clic derecho sobre el punto exacto y copia “latitud, longitud”.</span>
                            </div>
                            <div class="admin-field">
                                <label>Anuncio superior</label>
                                <input class="admin-input" data-setting="announcement" value="${esc(s.announcement)}">
                            </div>
                        </div>
                    </div>

                    <div class="settings-panel" id="settingsSocial">
                        <div class="settings-panel-head"><h3>Redes sociales</h3><p>Enlaces visibles en la tienda. Deja en blanco las que no uses.</p></div>
                        <div class="settings-panel-body">
                            <div class="social-grid">
                                <div class="admin-field">
                                    <label>Instagram</label>
                                    <input class="admin-input" data-setting="instagram_url" value="${esc(s.instagram_url)}" placeholder="https://instagram.com/…">
                                </div>
                                <div class="admin-field">
                                    <label>Facebook</label>
                                    <input class="admin-input" data-setting="facebook_url" value="${esc(s.facebook_url)}" placeholder="https://facebook.com/…">
                                </div>
                                <div class="admin-field">
                                    <label>TikTok</label>
                                    <input class="admin-input" data-setting="tiktok_url" value="${esc(s.tiktok_url)}" placeholder="https://tiktok.com/@…">
                                </div>
                                <div class="admin-field">
                                    <label>Threads</label>
                                    <input class="admin-input" data-setting="threads_url" value="${esc(s.threads_url)}" placeholder="https://threads.net/@…">
                                </div>
                                <div class="admin-field">
                                    <label>Telegram</label>
                                    <input class="admin-input" data-setting="telegram_url" value="${esc(s.telegram_url)}" placeholder="https://t.me/…">
                                </div>
                                <div class="admin-field">
                                    <label>X (Twitter)</label>
                                    <input class="admin-input" data-setting="x_url" value="${esc(s.x_url)}" placeholder="https://x.com/…">
                                </div>
                                <div class="admin-field">
                                    <label>YouTube</label>
                                    <input class="admin-input" data-setting="youtube_url" value="${esc(s.youtube_url)}" placeholder="https://youtube.com/@…">
                                </div>
                                <div class="admin-field">
                                    <label>Twitch</label>
                                    <input class="admin-input" data-setting="twitch_url" value="${esc(s.twitch_url)}" placeholder="https://twitch.tv/…">
                                </div>
                                <div class="admin-field">
                                    <label>Discord</label>
                                    <input class="admin-input" data-setting="discord_url" value="${esc(s.discord_url)}" placeholder="https://discord.gg/…">
                                </div>
                                <div class="admin-field">
                                    <label>LinkedIn</label>
                                    <input class="admin-input" data-setting="linkedin_url" value="${esc(s.linkedin_url)}" placeholder="https://linkedin.com/company/…">
                                </div>
                            </div>
                            <p class="form-note">Si escribes solo el usuario o dominio, se completa automáticamente con https://. Los enlaces vacíos no aparecen en la tienda.</p>
                        </div>
                    </div>

                    <div class="settings-panel" id="settingsOperation">
                        <div class="settings-panel-head"><h3>Operación</h3><p>Tasa, modalidades y reglas de pedido.</p></div>
                        <div class="settings-panel-body">
                            <div class="admin-field-row">
                                <div class="admin-field">
                                    <label>Tasa Bs por USD</label>
                                    <input class="admin-input" type="number" min="0.01" step="0.01" data-setting="exchange_rate" value="${num(s.exchange_rate).toFixed(2)}">
                                </div>
                                <div class="admin-field">
                                    <label>Nota de tasa</label>
                                    <input class="admin-input" data-setting="exchange_rate_note" value="${esc(s.exchange_rate_note)}">
                                </div>
                            </div>
                            <div class="admin-field-row">
                                <div class="admin-field">
                                    <label>Mínimo delivery (USD)</label>
                                    <input class="admin-input" type="number" min="0" step="0.01" data-setting="delivery_min_order" value="${num(s.delivery_min_order).toFixed(2)}">
                                </div>
                                <div class="admin-field">
                                    <label>Tarifa delivery (texto)</label>
                                    <input class="admin-input" data-setting="delivery_fee_note" value="${esc(s.delivery_fee_note)}">
                                </div>
                            </div>
                            <div class="admin-field-row">
                                <div class="admin-field">
                                    <label>Retiro: min. minutos</label>
                                    <input class="admin-input" type="number" min="5" data-setting="pickup_eta_min" value="${num(s.pickup_eta_min, 15)}">
                                </div>
                                <div class="admin-field">
                                    <label>Retiro: máx. minutos</label>
                                    <input class="admin-input" type="number" min="5" data-setting="pickup_eta_max" value="${num(s.pickup_eta_max, 25)}">
                                </div>
                            </div>
                            ${toggle('delivery_enabled', 'Delivery activo', 'Permite pedidos a domicilio', s.delivery_enabled)}
                            ${toggle('pickup_enabled', 'Retiro Express activo', 'Permite retiro en el local', s.pickup_enabled)}
                            ${toggle('dinein_enabled', 'Consumo en local', 'Pedidos desde la mesa', s.dinein_enabled)}
                            ${toggle('loyalty_enabled', 'Programa de puntos', 'Acumula fidelidad por teléfono', s.loyalty_enabled)}
                            <div class="admin-field" style="margin-top:10px">
                                <label>Puntos por dólar</label>
                                <input class="admin-input" type="number" min="0" step="0.01" data-setting="loyalty_rate" value="${num(s.loyalty_rate).toFixed(2)}">
                            </div>
                            <div class="admin-field">
                                <label>Nota de delivery</label>
                                <input class="admin-input" data-setting="delivery_note" value="${esc(s.delivery_note)}">
                            </div>
                            <div class="admin-field">
                                <label>Nota de retiro</label>
                                <input class="admin-input" data-setting="pickup_note" value="${esc(s.pickup_note)}">
                            </div>
                            <div class="admin-field">
                                <label>Nota de salón</label>
                                <input class="admin-input" data-setting="dinein_note" value="${esc(s.dinein_note)}">
                            </div>
                        </div>
                    </div>

                    <div class="settings-panel" id="settingsPayments">
                        <div class="settings-panel-head"><h3>Pagos</h3><p>Datos de cobro y métodos habilitados.</p></div>
                        <div class="settings-panel-body">
                            ${toggle('payment_pago_movil_enabled', 'Pago Móvil', 'Transferencia inmediata en Bs', s.payment_pago_movil_enabled)}
                            <div class="settings-inline-head">
                                <div>
                                    <strong>Cuentas de Pago Móvil</strong>
                                    <span>El cliente elige a cuál cuenta transferir. Puedes editar o eliminar cada una.</span>
                                </div>
                            </div>
                            <div id="paymentAccountRows">${accountRows}</div>
                            <button class="admin-btn admin-btn-sm builder-add" type="button" data-add-payment-account>+ Agregar cuenta de Pago Móvil</button>

                            ${toggle('payment_zelle_enabled', 'Zelle', 'Pago digital en USD', s.payment_zelle_enabled)}
                            <div class="admin-field-row" style="margin-top:8px">
                                <div class="admin-field">
                                    <label>Correo Zelle</label>
                                    <input class="admin-input" data-setting="payment_zelle_email" value="${esc(s.payment_zelle_email)}">
                                </div>
                                <div class="admin-field">
                                    <label>Titular Zelle</label>
                                    <input class="admin-input" data-setting="payment_zelle_holder" value="${esc(s.payment_zelle_holder)}">
                                </div>
                            </div>

                            ${toggle('payment_cash_enabled', 'Efectivo USD', 'Pago contra entrega', s.payment_cash_enabled)}
                            ${toggle('payment_pos_enabled', 'Punto de venta', 'Débito / crédito en Bs', s.payment_pos_enabled)}
                            ${toggle('payment_c2p_enabled', 'C2P', 'Cobro bancario inmediato', s.payment_c2p_enabled)}
                            <div class="admin-field" style="margin-top:10px">
                                <label>Instrucciones de pago</label>
                                <textarea class="admin-textarea" data-setting="payment_instructions">${esc(s.payment_instructions)}</textarea>
                            </div>
                        </div>
                    </div>

                    <div class="settings-panel" id="settingsHours">
                        <div class="settings-panel-head"><h3>Horarios</h3><p>Se usan para mostrar si el local está abierto.</p></div>
                        <div class="settings-panel-body">
                            ${dayRows}
                            <p class="form-note">Si el cierre es a medianoche usa 00:00. El estado abierto/cerrado se calcula automáticamente.</p>
                        </div>
                    </div>
                </div>

                <div class="settings-panel" id="settingsZones" style="margin-top:14px">
                    <div class="settings-panel-head"><h3>Zonas de delivery</h3><p>Tarifa y tiempo estimado por sector.</p></div>
                    <div class="settings-panel-body">
                        <div class="zone-row" style="color:var(--muted-2);font-size: 12px;text-transform:uppercase;letter-spacing:.08em">
                            <span>Nombre</span><span>Tarifa USD</span><span>ETA mín.</span><span>ETA máx.</span><span>Lat.</span><span>Lng.</span><span>Radio km</span><span>Activa</span><span></span>
                        </div>
                        <div id="zoneRows">${zoneRows}</div>
                        <button class="admin-btn admin-btn-sm builder-add" type="button" data-add-zone>+ Agregar zona</button>
                    </div>
                </div>
            </form>

            <div class="settings-panel" id="settingsSecurity" style="margin-top:14px">
                <div class="settings-panel-head"><h3>Seguridad</h3><p>Cambia la contraseña del administrador.</p></div>
                <div class="settings-panel-body">
                    <form id="passwordForm">
                        <div class="admin-field-row three">
                            <div class="admin-field">
                                <label for="pwCurrent">Contraseña actual</label>
                                <input class="admin-input" id="pwCurrent" type="password" autocomplete="current-password" required>
                            </div>
                            <div class="admin-field">
                                <label for="pwNew">Nueva contraseña</label>
                                <input class="admin-input" id="pwNew" type="password" autocomplete="new-password" minlength="8" required>
                            </div>
                            <div class="admin-field">
                                <label for="pwConfirm">Confirmar nueva</label>
                                <input class="admin-input" id="pwConfirm" type="password" autocomplete="new-password" minlength="8" required>
                            </div>
                        </div>
                        <div class="form-actions">
                            <button class="admin-btn admin-btn-gold" type="submit" id="passwordSaveBtn">Actualizar contraseña</button>
                        </div>
                    </form>
                </div>
            </div>

            <div class="form-actions" style="margin-top:18px">
                ${manageSettings ? '<button class="admin-btn admin-btn-gold" type="button" data-save-settings>Guardar todos los cambios</button>' : ''}
            </div>
        `;
        if (!manageSettings) {
            $$('#settingsForm input, #settingsForm select, #settingsForm textarea, #settingsForm button').forEach(node => {
                node.disabled = true;
            });
        }
    }

    function zoneEditorHTML(zone, index = '') {
        return `
            <div class="zone-row" data-zone-row>
                <input class="admin-input" data-z-name value="${esc(zone.name || '')}" placeholder="Sector">
                <input class="admin-input" data-z-fee type="number" min="0" step="0.01" value="${num(zone.fee).toFixed(2)}">
                <input class="admin-input" data-z-eta-min type="number" min="5" max="240" value="${num(zone.eta_min, 30)}">
                <input class="admin-input" data-z-eta-max type="number" min="5" max="240" value="${num(zone.eta_max, 50)}">
                <input class="admin-input" data-z-lat type="number" step="0.0000001" value="${zone.center_lat !== null && zone.center_lat !== undefined ? num(zone.center_lat).toFixed(7) : ''}" placeholder="Latitud">
                <input class="admin-input" data-z-lng type="number" step="0.0000001" value="${zone.center_lng !== null && zone.center_lng !== undefined ? num(zone.center_lng).toFixed(7) : ''}" placeholder="Longitud">
                <input class="admin-input" data-z-radius type="number" min="0" max="60" step="0.1" value="${num(zone.radius_km).toFixed(2)}" placeholder="Radio km">
                <label class="check-line"><input type="checkbox" data-z-active ${Number(zone.active) !== 0 ? 'checked' : ''}> Activa</label>
                <button class="builder-remove" type="button" data-remove-zone aria-label="Quitar zona">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                </button>
            </div>
        `;
    }

    function paymentAccountEditorHTML(account = {}) {
        return `
            <div class="payment-account-row" data-payment-account-row>
                <div class="payment-account-head">
                    <strong>Cuenta de Pago Móvil</strong>
                    <label class="check-line"><input type="checkbox" data-pa-active ${Number(account.active ?? 1) !== 0 ? 'checked' : ''}> Activa</label>
                    <button class="builder-remove" type="button" data-remove-payment-account aria-label="Quitar cuenta">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                    </button>
                </div>
                <div class="admin-field-row">
                    <div class="admin-field">
                        <label>Etiqueta visible</label>
                        <input class="admin-input" data-pa-label value="${esc(account.label || '')}" placeholder="Ej. Cuenta principal, Banesco…">
                    </div>
                    <div class="admin-field">
                        <label>Banco</label>
                        <input class="admin-input" data-pa-bank value="${esc(account.bank || '')}" placeholder="Ej. Banesco">
                    </div>
                </div>
                <div class="admin-field-row three">
                    <div class="admin-field">
                        <label>Teléfono</label>
                        <input class="admin-input" data-pa-phone value="${esc(account.phone || '')}" placeholder="0412-0000000">
                    </div>
                    <div class="admin-field">
                        <label>Cédula / RIF</label>
                        <input class="admin-input" data-pa-cedula value="${esc(account.cedula || '')}" placeholder="V-00000000">
                    </div>
                    <div class="admin-field">
                        <label>Titular</label>
                        <input class="admin-input" data-pa-holder value="${esc(account.holder || '')}" placeholder="TORO GALLO">
                    </div>
                </div>
            </div>
        `;
    }

    function updateSettingsMapPreview() {
        const lat = $('[data-setting="map_lat"]')?.value || '';
        const lng = $('[data-setting="map_lng"]')?.value || '';
        const zoom = $('[data-setting="map_zoom"]')?.value || '16';
        const url = mapEmbedUrl(lat, lng, zoom);
        const host = $('#settingsMapPreview');
        if (host) {
            host.innerHTML = url
                ? `<iframe src="${esc(url)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Vista previa del mapa"></iframe>`
                : '<div class="map-empty">Agrega latitud y longitud para ver la vista previa del mapa.</div>';
        }
        const link = $('#settingsMapLink');
        if (link) {
            const directions = mapDirectionsUrl(lat, lng);
            if (directions) {
                link.href = directions;
                link.hidden = false;
            } else {
                link.hidden = true;
            }
        }
    }

    function collectSettings() {
        const settings = {};
        $$('[data-setting]').forEach(element => {
            if (element instanceof HTMLInputElement && element.type === 'checkbox') {
                settings[element.dataset.setting] = element.checked;
            } else {
                settings[element.dataset.setting] = element.value;
            }
        });
        const hours = {};
        $$('[data-hours-row]').forEach(row => {
            hours[row.dataset.day] = {
                open: $('[data-h-open]', row).value || '07:00',
                close: $('[data-h-close]', row).value || '23:00',
                closed: $('[data-h-closed]', row).checked
            };
        });
        settings.business_hours = hours;
        const zones = $$('[data-zone-row]').map(row => ({
            name: $('[data-z-name]', row).value.trim(),
            fee: num($('[data-z-fee]', row).value),
            eta_min: num($('[data-z-eta-min]', row).value, 30),
            eta_max: num($('[data-z-eta-max]', row).value, 50),
            center_lat: $('[data-z-lat]', row).value.trim() === '' ? null : num($('[data-z-lat]', row).value),
            center_lng: $('[data-z-lng]', row).value.trim() === '' ? null : num($('[data-z-lng]', row).value),
            radius_km: num($('[data-z-radius]', row).value),
            active: $('[data-z-active]', row).checked ? 1 : 0
        })).filter(zone => zone.name);
        const payment_accounts = $$('[data-payment-account-row]').map(row => ({
            label: $('[data-pa-label]', row)?.value.trim() || '',
            bank: $('[data-pa-bank]', row)?.value.trim() || '',
            phone: $('[data-pa-phone]', row)?.value.trim() || '',
            cedula: $('[data-pa-cedula]', row)?.value.trim() || '',
            holder: $('[data-pa-holder]', row)?.value.trim() || '',
            active: $('[data-pa-active]', row)?.checked ? 1 : 0
        })).filter(account => account.label || account.bank || account.phone || account.cedula || account.holder);
        return { settings, zones, payment_accounts };
    }

    async function saveSettings() {
        const payload = collectSettings();
        if (num(payload.settings.exchange_rate) <= 0) {
            toast('La tasa debe ser mayor a cero.', 'error');
            return;
        }
        if (!payload.zones.length) {
            toast('Agrega al menos una zona de delivery activa.', 'error');
            return;
        }
        const buttons = $$('[data-save-settings]');
        buttons.forEach(button => { button.disabled = true; });
        try {
            await api('admin/settings/save', { method: 'POST', body: payload });
            toast('Configuración guardada.', 'success');
            await loadSettings();
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            buttons.forEach(button => { button.disabled = false; });
        }
    }

    async function savePassword(event) {
        event.preventDefault();
        const current = $('#pwCurrent').value;
        const next = $('#pwNew').value;
        const confirm = $('#pwConfirm').value;
        if (next.length < 8) {
            toast('La nueva contraseña debe tener al menos 8 caracteres.', 'error');
            return;
        }
        if (next !== confirm) {
            toast('Las contraseñas nuevas no coinciden.', 'error');
            return;
        }
        const button = $('#passwordSaveBtn');
        if (button) button.disabled = true;
        try {
            await api('admin/password', {
                method: 'POST',
                body: { current_password: current, new_password: next }
            });
            $('#passwordForm')?.reset();
            toast('Contraseña actualizada.', 'success');
        } catch (error) {
            toast(error.message, 'error');
        } finally {
            if (button) button.disabled = false;
        }
    }

    /* ================= Data helpers ================= */

    async function ensureMenuLoaded() {
        if (A.menu) return A.menu;
        A.menu = await api('admin/menu');
        return A.menu;
    }

    async function ensureInventoryLoaded() {
        if (A.inventory) return A.inventory;
        A.inventory = await api('admin/inventory');
        return A.inventory;
    }

    /* ================= Events ================= */

    function debounce(fn, wait = 320) {
        let timer = null;
        return (...args) => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => fn(...args), wait);
        };
    }

    function bindEvents() {
        document.addEventListener('click', handleClick);
        document.addEventListener('submit', handleSubmit);
        document.addEventListener('input', handleInput);
        document.addEventListener('change', handleChange);
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                if (!$('#modalRoot')?.hidden) closeModal();
                else if (!$('#drawerRoot')?.hidden) closeDrawer();
            }
        });
        const loginForm = $('#loginForm');
        if (loginForm) loginForm.addEventListener('submit', handleLogin);
        $('#logoutBtn')?.addEventListener('click', logout);
        $('#sidebarToggle')?.addEventListener('click', () => {
            $('#adminSidebar')?.classList.toggle('is-open');
        });
        window.addEventListener('hashchange', () => {
            const view = (window.location.hash || '').replace('#', '');
            if (VIEW_META[view] && view !== A.view) navigate(view, { push: false });
        });
    }

    function handleClick(event) {
        const target = event.target;
        if (!(target instanceof Element)) return;

        if (target.closest('[data-close-drawer]')) {
            closeDrawer();
            return;
        }
        if (target.closest('[data-close-admin-modal]')) {
            closeModal();
            return;
        }

        const viewTrigger = target.closest('[data-view]');
        if (viewTrigger) {
            navigate(viewTrigger.dataset.view);
            return;
        }

        if (target.closest('[data-refresh-view]')) {
            loadView();
            return;
        }

        if (target.closest('[data-clear-order-filters]')) {
            A.filters = { status: '', payment_status: '', q: '' };
            loadOrders();
            return;
        }

        if (target.closest('[data-new-product]')) {
            event.preventDefault();
            ensureMenuLoaded().then(() => openProductForm(0)).catch(error => toast(error.message, 'error'));
            return;
        }

        const editProduct = target.closest('[data-edit-product]');
        if (editProduct) {
            ensureMenuLoaded().then(() => openProductForm(editProduct.dataset.editProduct)).catch(error => toast(error.message, 'error'));
            return;
        }

        const deleteProductBtn = target.closest('[data-delete-product]');
        if (deleteProductBtn) {
            deleteProduct(deleteProductBtn.dataset.deleteProduct);
            return;
        }

        if (target.closest('[data-new-category]')) {
            event.preventDefault();
            ensureMenuLoaded().then(() => openCategoryForm(0)).catch(error => toast(error.message, 'error'));
            return;
        }

        const editCategory = target.closest('[data-edit-category]');
        if (editCategory) {
            event.stopPropagation();
            openCategoryForm(editCategory.dataset.editCategory);
            return;
        }

        const deleteCategoryBtn = target.closest('[data-delete-category]');
        if (deleteCategoryBtn) {
            deleteCategory(deleteCategoryBtn.dataset.deleteCategory);
            return;
        }

        const menuCategory = target.closest('[data-menu-category]');
        if (menuCategory) {
            const value = menuCategory.dataset.menuCategory;
            A.menuCategory = value === 'all' ? null : Number(value);
            loadMenu();
            return;
        }

        const addVariant = target.closest('[data-add-variant]');
        if (addVariant) {
            syncAndMutateEditor(editor => {
                editor.variants.push({ name: '', price: 0, is_default: editor.variants.length ? 0 : 1 });
            });
            return;
        }

        const removeVariant = target.closest('[data-remove-variant]');
        if (removeVariant) {
            syncAndMutateEditor(editor => {
                editor.variants.splice(Number(removeVariant.dataset.removeVariant), 1);
            });
            return;
        }

        const addGroup = target.closest('[data-add-group]');
        if (addGroup) {
            syncAndMutateEditor(editor => {
                editor.option_groups.push({
                    name: 'Nuevo grupo',
                    group_type: 'multiple',
                    is_required: 0,
                    min_select: 0,
                    max_select: 2,
                    pricing_rule: 'standard',
                    helper_text: '',
                    options: []
                });
            });
            return;
        }

        const removeGroup = target.closest('[data-remove-group]');
        if (removeGroup) {
            syncAndMutateEditor(editor => {
                editor.option_groups.splice(Number(removeGroup.dataset.removeGroup), 1);
            });
            return;
        }

        const addOption = target.closest('[data-add-option]');
        if (addOption) {
            const groupIndex = Number(addOption.dataset.addOption);
            syncAndMutateEditor(editor => {
                const group = editor.option_groups[groupIndex];
                if (!group) return;
                group.options.push({ name: '', price_delta: 0, is_default: 0, active: 1 });
            });
            return;
        }

        const removeOption = target.closest('[data-remove-option]');
        if (removeOption) {
            const [groupIndex, optionIndex] = removeOption.dataset.removeOption.split(',').map(Number);
            syncAndMutateEditor(editor => {
                const group = editor.option_groups[groupIndex];
                if (group) group.options.splice(optionIndex, 1);
            });
            return;
        }

        const addIngredient = target.closest('[data-add-ingredient]');
        if (addIngredient) {
            syncAndMutateEditor(editor => {
                editor.recipe.push({ inventory_item_id: 0, quantity: 0 });
            });
            return;
        }

        const removeIngredient = target.closest('[data-remove-ingredient]');
        if (removeIngredient) {
            syncAndMutateEditor(editor => {
                editor.recipe.splice(Number(removeIngredient.dataset.removeIngredient), 1);
            });
            return;
        }

        if (target.closest('[data-inventory-new]')) {
            event.preventDefault();
            openInventoryForm(0);
            return;
        }

        const editInventory = target.closest('[data-inventory-edit]');
        if (editInventory) {
            ensureInventoryLoaded().then(() => openInventoryForm(editInventory.dataset.inventoryEdit)).catch(error => toast(error.message, 'error'));
            return;
        }

        const movementBtn = target.closest('[data-inventory-movement]');
        if (movementBtn) {
            event.preventDefault();
            ensureInventoryLoaded().then(() => openMovementForm(movementBtn.dataset.inventoryMovement || 0)).catch(error => toast(error.message, 'error'));
            return;
        }

        if (target.closest('[data-user-new]')) {
            event.preventDefault();
            openUserForm(0);
            return;
        }

        const editUser = target.closest('[data-user-edit]');
        if (editUser) {
            openUserForm(editUser.dataset.userEdit);
            return;
        }

        const deleteUserBtn = target.closest('[data-user-delete]');
        if (deleteUserBtn) {
            deleteUser(deleteUserBtn.dataset.userDelete);
            return;
        }

        if (target.closest('[data-driver-new]')) {
            event.preventDefault();
            openDriverForm(0);
            return;
        }

        const editDriverBtn = target.closest('[data-driver-edit]');
        if (editDriverBtn) {
            openDriverForm(editDriverBtn.dataset.driverEdit);
            return;
        }

        const deleteDriverBtn = target.closest('[data-driver-delete]');
        if (deleteDriverBtn) {
            deleteDriver(deleteDriverBtn.dataset.driverDelete);
            return;
        }

        if (target.closest('[data-remove-driver-photo]')) {
            A.driverPhotoData = null;
            A.driverRemovePhoto = true;
            const preview = $('#dfPhotoPreview');
            if (preview) {
                preview.hidden = true;
                preview.removeAttribute('src');
            }
            return;
        }

        if (target.closest('[data-remove-driver-doc]')) {
            A.driverDocData = null;
            A.driverRemoveDoc = true;
            const preview = $('#dfDocPreview');
            if (preview) {
                preview.hidden = true;
                preview.removeAttribute('src');
            }
            return;
        }

        const deliveryAssignBtn = target.closest('[data-delivery-assign-order]');
        if (deliveryAssignBtn) {
            const orderId = Number(deliveryAssignBtn.dataset.deliveryAssignOrder);
            const select = $(`[data-delivery-driver-select="${orderId}"]`);
            assignDelivery(orderId, Number(select?.value || 0));
            return;
        }

        const drawerAssignBtn = target.closest('[data-assign-drawer-order]');
        if (drawerAssignBtn) {
            const orderId = Number(drawerAssignBtn.dataset.assignDrawerOrder);
            const select = $('#drawerDriverSelect');
            assignDelivery(orderId, Number(select?.value || 0));
            return;
        }

        const orderTrigger = target.closest('[data-order-id]');
        if (orderTrigger) {
            openOrder(Number(orderTrigger.dataset.orderId));
            return;
        }

        const statusBtn = target.closest('[data-order-status]');
        if (statusBtn) {
            updateOrderStatus(statusBtn.dataset.orderStatus);
            return;
        }

        const paymentBtn = target.closest('[data-payment-action]');
        if (paymentBtn) {
            updatePayment(paymentBtn.dataset.paymentAction);
            return;
        }

        if (target.closest('[data-order-whatsapp]')) {
            const order = A.drawerOrder;
            if (!order) return;
            api('admin/order/whatsapp', { params: { id: order.id } })
                .then(data => window.open(data.url, '_blank', 'noopener'))
                .catch(error => toast(error.message, 'error'));
            return;
        }

        const settingTab = target.closest('[data-settings-target]');
        if (settingTab) {
            $$('.settings-tab').forEach(tab => tab.classList.toggle('is-active', tab === settingTab));
            const section = document.getElementById(settingTab.dataset.settingsTarget);
            if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }

        if (target.closest('[data-save-settings]')) {
            event.preventDefault();
            saveSettings();
            return;
        }

        if (target.closest('[data-add-zone]')) {
            const host = $('#zoneRows');
            if (host) {
                host.insertAdjacentHTML('beforeend', zoneEditorHTML({ name: '', fee: 0, eta_min: 30, eta_max: 50, active: 1 }));
            }
            return;
        }

        if (target.closest('[data-remove-zone]')) {
            target.closest('[data-zone-row]')?.remove();
            return;
        }

        if (target.closest('[data-add-payment-account]')) {
            const host = $('#paymentAccountRows');
            if (host) {
                host.insertAdjacentHTML('beforeend', paymentAccountEditorHTML({ active: 1 }));
            }
            return;
        }

        if (target.closest('[data-remove-payment-account]')) {
            target.closest('[data-payment-account-row]')?.remove();
            return;
        }
    }

    function handleSubmit(event) {
        const form = event.target;
        if (!(form instanceof HTMLFormElement)) return;
        if (form.id === 'productForm') saveProduct(event);
        else if (form.id === 'categoryForm') saveCategory(event);
        else if (form.id === 'inventoryForm') saveInventory(event);
        else if (form.id === 'movementForm') saveMovement(event);
        else if (form.id === 'userForm') saveUser(event);
        else if (form.id === 'driverForm') saveDriverForm(event);
        else if (form.id === 'passwordForm') savePassword(event);
        else if (form.id === 'settingsForm') {
            event.preventDefault();
            saveSettings();
        }
    }

    const searchOrders = debounce(() => {
        if (A.view === 'orders') loadOrders();
    }, 350);

    const searchCustomers = debounce(() => {
        if (A.view === 'customers') loadCustomers();
    }, 350);

    function handleInput(event) {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.id === 'orderSearch') {
            A.filters.q = target.value;
            searchOrders();
            return;
        }
        if (target.id === 'customerSearch') {
            A.customerSearch = target.value;
            searchCustomers();
            return;
        }
        if (target.matches('[data-setting="map_lat"], [data-setting="map_lng"], [data-setting="map_zoom"]')) {
            updateSettingsMapPreview();
        }
    }

    function handleChange(event) {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.id === 'orderStatusFilter') {
            A.filters.status = target.value;
            loadOrders();
            return;
        }
        if (target.id === 'orderPaymentFilter') {
            A.filters.payment_status = target.value;
            loadOrders();
            return;
        }
        if (target.id === 'ifUnit') {
            const nextUnit = target.value;
            const factor = unitFactor(A.inventoryUnit || nextUnit, nextUnit);
            const meta = unitMeta(nextUnit);
            $$('[data-cost-unit], [data-stock-unit], [data-min-unit]').forEach(node => {
                node.textContent = meta.short;
            });
            if (factor && factor !== 1) {
                const stock = $('#ifStock');
                const min = $('#ifMin');
                const cost = $('#ifCost');
                if (stock) stock.value = Number((num(stock.value) * factor).toFixed(6));
                if (min) min.value = Number((num(min.value) * factor).toFixed(6));
                if (cost) cost.value = Number((num(cost.value) / factor).toFixed(6));
            }
            A.inventoryUnit = nextUnit;
            return;
        }
        if (target.id === 'mfItem') {
            const item = (A.inventory?.items || []).find(row => Number(row.id) === Number(target.value));
            const label = $('#mfUnit');
            if (item && label) label.textContent = unitMeta(item.unit).short;
            return;
        }
        if (target.id === 'ufRole') {
            applyUserRolePermissions(target.value);
            return;
        }
        if (target.matches('[data-driver-photo], [data-driver-doc]') && target instanceof HTMLInputElement && target.files?.[0]) {
            const file = target.files[0];
            readImageFile(file)
                .then(dataUrl => {
                    if (target.matches('[data-driver-photo]')) {
                        A.driverPhotoData = dataUrl;
                        A.driverRemovePhoto = false;
                        const preview = $('#dfPhotoPreview');
                        if (preview) {
                            preview.src = dataUrl;
                            preview.hidden = false;
                        }
                    } else {
                        A.driverDocData = dataUrl;
                        A.driverRemoveDoc = false;
                        const preview = $('#dfDocPreview');
                        if (preview) {
                            preview.src = dataUrl;
                            preview.hidden = false;
                        }
                    }
                })
                .catch(error => toast(error.message, 'error'));
        }
    }

    /* ================= Start ================= */

    bindEvents();
    boot();
})();

