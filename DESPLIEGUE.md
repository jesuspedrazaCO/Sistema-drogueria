# Despliegue (gratis): Render (API) + Vercel (web) + Atlas (base de datos)

Orden: GitHub → Render → Vercel → conectar los dos → crear admin.

## 0. Antes de empezar
- Cuentas gratis en GitHub, Render y Vercel (entra con GitHub en las dos últimas).
- En Atlas: Network Access con `0.0.0.0/0` (Render gratis no tiene IP fija).
- Recomendado: base de datos de producción distinta a la de desarrollo (por ejemplo `drogueria_prod` en la URI) y rotar la clave de `drogueria_app`.

## 1. Subir el código a GitHub
Repositorio **privado** con la carpeta `sistema-drogueria` como raíz (que queden `backend/`, `frontend/`, `render.yaml` en la raíz).
```
cd sistema-drogueria
git init
git add .
git commit -m "Sistema droguería"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/drogueria.git
git push -u origin main
```
Revisa que **no** se suba ningún `.env` (el `.gitignore` ya lo excluye).

## 2. API en Render
1. Render → **New → Blueprint** → elige el repositorio. Lee `render.yaml`.
2. Te pide estas variables:
   - `MONGODB_URI`: la de Atlas (con la base de producción).
   - `CLIENT_URL`: por ahora pon `https://temporal.vercel.app`; la corriges en el paso 4.
   - `RESEND_API_KEY` y `EMAIL_FROM`: pueden ir vacías al inicio (el sistema funciona, solo no envía correos).
3. `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET` los genera Render solos.
4. Espera el deploy. Prueba `https://TU-SERVICIO.onrender.com/api/v1/health` → debe responder `ok`.

Anota la URL real de tu servicio.

## 3. Web en Vercel
1. Edita `frontend/vercel.json`: cambia `https://TU-SERVICIO.onrender.com` por la URL real de Render. Haz commit y push.
2. Vercel → **Add New → Project** → elige el repositorio.
3. **Root Directory:** `frontend`. Framework: Vite (lo detecta). Build `npm run build`, salida `dist`.
4. No necesita variables de entorno (la web llama a `/api` y Vercel lo reenvía a Render).
5. Deploy. Anota la URL (por ejemplo `https://drogueria-xxx.vercel.app`).

## 4. Conectar los dos
En Render → tu servicio → **Environment**: pon `CLIENT_URL` = la URL real de Vercel (sin `/` al final). Guarda; Render se redespliega.
Si después usas dominio propio, sepáralos con coma: `https://a.com,https://drogueria-xxx.vercel.app`.

## 5. Crear el primer administrador (una sola vez, desde tu PC)
En `backend/.env` pon temporalmente la `MONGODB_URI` de producción y corre:
```
npm run create-admin
```
Luego devuelve el `.env` a la URI de desarrollo. Entra a la web y inicia sesión.

## 6. Qué esperar del plan gratis
- **Render se duerme** tras 15 min sin uso; la primera petición tarda ~50 s. Solución gratis: un monitor de [UptimeRobot](https://uptimerobot.com) que consulte `/api/v1/health` cada 5 min (ojo: gasta horas del plan gratis; alcanza para un mes completo con un solo servicio).
- **Atlas M0 no tiene copias de seguridad.** Haz `mongodump` periódico o sube a un plan con backups cuando la droguería ya opere con datos reales.
- **Correos:** para invitaciones y recuperar contraseña, verifica un dominio en Resend y pon `EMAIL_FROM` con ese dominio.

## 7. Lista de verificación final
- [ ] `/api/v1/health` responde.
- [ ] Login funciona y al recargar la página la sesión se mantiene.
- [ ] Crear producto, comprar, vender y ver el kardex.
- [ ] Un usuario `vendedor` no ve costos.
- [ ] `.env` no está en GitHub y las claves JWT de producción son distintas a las de desarrollo.
