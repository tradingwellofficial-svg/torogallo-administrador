<?php
$version = '1.1.3';
?>
<!doctype html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="robots" content="noindex,nofollow">
    <meta name="theme-color" content="#14100c">
    <meta name="color-scheme" content="dark">
    <title>Administración · TORO GALLO</title>
    <link rel="icon" href="../favicon.ico" sizes="48x48">
    <link rel="icon" href="../assets/img/favicon-32.png" type="image/png" sizes="32x32">
    <link rel="apple-touch-icon" href="../assets/img/apple-touch-icon.png">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="../assets/css/admin.css?v=<?= $version ?>">
</head>
<body>
<div class="admin-app" id="adminApp">
    <div class="admin-boot" id="adminBoot">
        <div class="admin-boot-mark">
            <img src="../assets/img/logo-mark-192.png" alt="" width="54" height="54">
        </div>
        <div class="admin-boot-spinner"></div>
        <p>Cargando panel de TORO GALLO…</p>
    </div>

    <section class="login-screen" id="loginScreen" hidden>
        <div class="login-visual">
            <div class="login-glow"></div>
            <img src="../assets/img/logo-mark-192.png" alt="TORO GALLO" class="login-logo">
            <div class="login-visual-copy">
                <span class="admin-kicker">Panel de operaciones</span>
                <h1>Toro<br>Gallo</h1>
                <p>Pedidos, pagos, menú e inventario.<br>Todo el fuego en un solo lugar.</p>
            </div>
            <div class="login-visual-foot">
                <span>Yaritagua · Yaracuy</span>
                <span>Desde 1979</span>
            </div>
        </div>
        <div class="login-form-side">
            <form class="login-form" id="loginForm" autocomplete="on">
                <span class="admin-kicker">Acceso restringido</span>
                <h2>Inicia sesión</h2>
                <p class="login-sub">Ingresa con tu cuenta de administrador.</p>
                <div class="admin-field">
                    <label for="loginEmail">Correo</label>
                    <input class="admin-input" id="loginEmail" name="email" type="email" autocomplete="username" required placeholder="admin@torogallo.com">
                </div>
                <div class="admin-field">
                    <label for="loginPassword">Contraseña</label>
                    <input class="admin-input" id="loginPassword" name="password" type="password" autocomplete="current-password" required placeholder="••••••••">
                </div>
                <div class="login-error" id="loginError" hidden></div>
                <button class="admin-btn admin-btn-primary login-submit" type="submit" id="loginSubmit">Entrar al panel</button>
                <p class="login-help">Acceso exclusivo para el equipo de TORO GALLO.<br><a href="../index.php">← Volver a la tienda</a></p>
            </form>
        </div>
    </section>

    <div class="admin-shell" id="adminShell" hidden>
        <aside class="admin-sidebar" id="adminSidebar">
            <div class="admin-brand">
                <img src="../assets/img/logo-mark-192.png" alt="" width="40" height="40">
                <div>
                    <strong>TORO GALLO</strong>
                    <span>Administración</span>
                </div>
            </div>

            <nav class="admin-nav" aria-label="Secciones del panel">
                <button type="button" class="admin-nav-item" data-view="dashboard">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6V11h-6v9Zm0-16v5h6V4h-6Z"/></svg>
                    <span>Resumen</span>
                </button>
                <button type="button" class="admin-nav-item" data-view="orders">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>
                    <span>Pedidos</span>
                    <em class="admin-nav-badge" id="navOrdersBadge" hidden>0</em>
                </button>
                <button type="button" class="admin-nav-item" data-view="menu">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v7a3 3 0 0 0 3 3v6M7 4v7M11 4v7M17 4c-2 2-2 6 0 8v8"/></svg>
                    <span>Menú</span>
                </button>
                <button type="button" class="admin-nav-item" data-view="inventory">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7 12 3l8 4v10l-8 4-8-4V7Z"/><path d="m4 7 8 4 8-4M12 11v10"/></svg>
                    <span>Inventario</span>
                    <em class="admin-nav-badge is-warn" id="navStockBadge" hidden>0</em>
                </button>
                <button type="button" class="admin-nav-item" data-view="drivers" data-permission="drivers.view">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>
                    <span>Delivery</span>
                </button>
                <button type="button" class="admin-nav-item" data-view="customers">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.4"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5.2a3.4 3.4 0 0 1 0 6.6M17.5 14.4A5 5 0 0 1 21.5 19"/></svg>
                    <span>Clientes</span>
                </button>
                <button type="button" class="admin-nav-item" data-view="settings">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>
                    <span>Ajustes</span>
                </button>
                <button type="button" class="admin-nav-item" data-view="users" data-permission="users.view">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.4"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5.2a3.4 3.4 0 0 1 0 6.6M17.5 14.4A5 5 0 0 1 21.5 19"/></svg>
                    <span>Usuarios</span>
                </button>
            </nav>

            <div class="admin-sidebar-foot">
                <a class="admin-store-link" href="../index.php" target="_blank" rel="noopener">
                    <span>Ver tienda</span>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>
                </a>
                <div class="admin-user">
                    <div class="admin-user-avatar" id="adminUserAvatar">A</div>
                    <div class="admin-user-info">
                        <strong id="adminUserName">Administrador</strong>
                        <span id="adminUserRole">admin</span>
                    </div>
                    <button type="button" class="admin-logout" id="logoutBtn" title="Cerrar sesión" aria-label="Cerrar sesión">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/></svg>
                    </button>
                </div>
            </div>
        </aside>

        <div class="admin-main">
            <header class="admin-topbar">
                <button type="button" class="admin-menu-toggle" id="sidebarToggle" aria-label="Abrir menú">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
                </button>
                <div class="admin-topbar-title">
                    <span class="admin-kicker" id="viewKicker">Resumen</span>
                    <h1 id="viewTitle">Buenos días</h1>
                </div>
                <div class="admin-topbar-actions">
                    <span class="admin-live" id="adminLive"><i></i> En línea</span>
                    <span class="admin-date" id="adminDate"></span>
                </div>
            </header>

            <main class="admin-view" id="adminView" aria-live="polite"></main>
        </div>
    </div>

    <div class="admin-drawer-root" id="drawerRoot" hidden>
        <div class="admin-drawer-backdrop" data-close-drawer></div>
        <aside class="admin-drawer" role="dialog" aria-modal="true" aria-label="Detalle">
            <div class="admin-drawer-head">
                <div>
                    <span class="admin-kicker" id="drawerKicker">Detalle</span>
                    <h2 id="drawerTitle">Pedido</h2>
                </div>
                <button type="button" class="admin-icon-btn" data-close-drawer aria-label="Cerrar">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                </button>
            </div>
            <div class="admin-drawer-body" id="drawerBody"></div>
        </aside>
    </div>

    <div class="admin-modal-root" id="modalRoot" hidden>
        <div class="admin-modal-backdrop" data-close-admin-modal></div>
        <div class="admin-modal" role="dialog" aria-modal="true" aria-label="Formulario">
            <div class="admin-modal-head">
                <div>
                    <span class="admin-kicker" id="modalKicker">Editar</span>
                    <h2 id="modalTitle">Formulario</h2>
                </div>
                <button type="button" class="admin-icon-btn" data-close-admin-modal aria-label="Cerrar">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                </button>
            </div>
            <div class="admin-modal-body" id="modalBody"></div>
        </div>
    </div>

    <div class="admin-toasts" id="adminToasts" aria-live="polite"></div>
</div>

<script>
    window.ADMIN_CONFIG = {
        version: <?= json_encode($version) ?>,
        api: '../api/index.php?action='
    };
</script>
<script src="../assets/js/admin.js?v=<?= $version ?>" defer></script>
</body>
</html>
