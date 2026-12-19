# torogallo-administrador · Panel administrador

Parte del sistema **TORO GALLO Restaurante** (4 repositorios): `torogallo-core`, `torogallo-menu`, **`torogallo-administrador`** (este) y `torogallo-transporte`.

## Archivos que debe contener este repositorio
Cópialos desde la carpeta del sistema en tu XAMPP (versión actual, 1.1.14), respetando las rutas:

```
admin/index.php
assets/css/admin.css
assets/js/admin.js
```

## Despliegue
- Se sube por FTP a la **raíz** del hosting (`/htdocs/`); queda en `https://<tu-sitio>/admin/`.
- **Orden:** despliega primero `torogallo-core` (API, `src/`, `.htaccess`, imágenes y Leaflet compartidos).
- Secretos del repositorio (Settings > Secrets and variables > Actions): `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`.
- Usa su propio archivo de estado (`.ftp-deploy-sync-state-administrador.json`).

## Seguridad
- Cambia la contraseña inicial del administrador antes de abrir el sistema al público.
- Nunca subir aquí `config/config.php`, `CREDENCIALES.md`, archivos `.sql`, claves o contraseñas (están en `.gitignore`).
