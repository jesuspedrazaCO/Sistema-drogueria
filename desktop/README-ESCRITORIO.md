# Droguería para Windows (sin internet)

App de escritorio: un instalador `.exe` que trae TODO (web + servidor + base de datos MongoDB local). Los datos quedan en el computador del cliente y funciona sin internet.

## 1. Generar el instalador (en TU computador Windows, con internet, una sola vez por versión)
Requisitos: Node.js 20+ y el proyecto completo.
```
cd desktop
npm install
npm run dist
```
- La primera vez descarga MongoDB para Windows (~300 MB) y lo guarda en `desktop/vendor/mongod.exe` (las siguientes veces no).
- Si la descarga falla: baja el ZIP de https://www.mongodb.com/try/download/community (Windows, ZIP), saca `bin\mongod.exe` y corre: `set MONGOD_EXE=C:\ruta\mongod.exe && npm run dist`.
- El instalador queda en `desktop/dist-installer/Droguería Setup 1.0.0.exe`. Ese archivo es el que le entregas al cliente (USB o enlace).

## 2. Instalar en el PC del cliente
1. Doble clic al instalador. Windows puede mostrar "Windows protegió su PC" (el instalador no está firmado): **Más información → Ejecutar de todas formas**.
2. Abrir "Droguería" (acceso directo en el escritorio). La primera vez tarda unos segundos.
3. Aparece **"Configuración inicial"**: nombre de la droguería y cuenta del administrador.
4. Aparece un **código de recuperación** (XXXX-XXXX-XXXX): anótalo en papel. Se muestra una sola vez.
5. Si no abre y dice que falta "Visual C++": instalar https://aka.ms/vs/17/release/vc_redist.x64.exe

## 3. Dónde queda todo
| Qué | Dónde |
|---|---|
| Datos (base de datos) | `%APPDATA%\DrogueriaApp\db` |
| Registros (para soporte) | `%APPDATA%\DrogueriaApp\logs` (`main.log`, `api.log`, `mongod.log`) |
| Claves internas y código de recuperación (hash) | `%APPDATA%\DrogueriaApp\config.json` |
| Copias de seguridad | `Documentos\Drogueria - Respaldos` |

Desinstalar el programa **no borra los datos**.

## 4. Copias de seguridad (muy importante: un solo PC = un solo disco)
- Se guarda **una copia automática por día** en `Documentos\Drogueria - Respaldos` (también al cerrar el programa). Se conservan las últimas 30.
- En **Ajustes → Copias de seguridad**: descargar copia, guardar ahora, restaurar desde archivo o desde la lista.
- Pídele al cliente que **copie esa carpeta a una USB (o nube) cada semana**. Si el disco se daña, sin esa copia se pierde todo.
- Restaurar reemplaza TODOS los datos (pide escribir RESTAURAR) y antes guarda una copia del estado actual.

## 5. Contraseñas sin correo
- Administrador → **Usuarios → llave**: genera una contraseña temporal que el usuario debe cambiar al entrar. Al crear un usuario se genera sola.
- Si el **administrador** olvida la suya: menú **Ayuda → Recuperar acceso de administrador** (tecla Alt para ver el menú), con su correo y el código de recuperación. Si se perdió el código: cerrar la app, borrar el bloque `"recovery"` de `config.json`, abrirla (genera uno nuevo) y repetir.

## 6. Actualizar
Generar un instalador nuevo (paso 1) e instalarlo encima: los datos se conservan.

## 7. Notas técnicas
- Base de datos: MongoDB como conjunto de réplicas de 1 nodo en `127.0.0.1` (puerto aleatorio guardado en config). El servidor escucha solo en `127.0.0.1`: no se expone a la red.
- Sin autenticación de MongoDB: cualquiera con acceso a la sesión de Windows puede leer la carpeta de datos (igual que cualquier archivo). Recomendar usuario de Windows con contraseña.
- Para varios PCs en red local haría falta otra configuración (no incluida).
