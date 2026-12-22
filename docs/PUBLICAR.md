# Publicar Loxo gratis

Al terminar tendrás un enlace. Quien lo abra en Safari podrá añadir Loxo a su pantalla de inicio.

**Condiciones para que sea gratis:** sin ingresos de ningún tipo, código público y poco uso. Transitous, que da el transporte, pide hablar con ellos a partir de 720 búsquedas al día.

## Antes de empezar

- Crea un correo solo para la app. Será visible para los servicios de datos.
- Ejecuta `npm run subida`. Deja en `subir-a-github` dos carpetas, `1` y `2`, sin claves ni datos personales reconocibles.

## 1. Subir el código a GitHub

1. Crea una cuenta en https://github.com. Tu nombre de usuario será público.
2. Pulsa **New repository**, ponle nombre y elige **Public**. No añadas ningún archivo.
3. En la página que aparece, pulsa **uploading an existing file**.
4. Abre la carpeta `1`, selecciona **todo lo que hay dentro** y arrástralo a la página. Pulsa **Commit changes**.
5. Pulsa **Add file**, **Upload files** y repite con el contenido de la carpeta `2`.

Al acabar deben verse `app`, `data` y `package.json` en la primera página, no las carpetas `1` y `2`.

El archivo `LICENSE` permite a cualquiera reutilizar el código. Si prefieres otra licencia abierta, cámbiala antes de subirlo.

## 2. Publicar en Vercel

1. Entra en https://vercel.com con tu cuenta de GitHub y elige el plan **Hobby**, el gratuito.
2. Importa el repositorio. Vercel reconoce Next.js: no cambies nada.
3. En **Environment Variables** añade `LOXO_USER_AGENT` con el valor `Loxo/0.1 (tu-correo-de-la-app)`.
4. Pulsa **Deploy**. Te dará una dirección acabada en `vercel.app`.

No pongas `ANTHROPIC_API_KEY`: cualquiera que entre gastaría tu saldo. Sin ella, el copiloto sigue respondiendo a rutas, moneda y billetes.

## 3. Comprobar

- Abre el enlace en una ventana privada. Si pide iniciar sesión, desactiva la protección en los ajustes del proyecto, apartado **Deployment Protection**.
- Ábrelo en un iPhone y sigue los pasos siguientes.

## Añadirla en iPhone

1. Abre el enlace en **Safari**. Desde Instagram o WhatsApp, ábrelo antes en Safari.
2. Toca **Compartir**. Si no lo ves, está dentro del botón de los tres puntos.
3. Elige **Añadir a pantalla de inicio**.
4. Deja activado **Abrir como app web** y toca **Añadir**.

La app muestra estos pasos en Inicio y en Perfil. Los viajes creados en Safari no pasan a la app instalada: conviene instalarla primero.

## Actualizar

Sube los archivos cambiados al mismo repositorio. Vercel publica la versión nueva sola.
