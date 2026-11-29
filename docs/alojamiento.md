# Opciones de alojamiento (comparación breve)

Precios de lista consultados el 29/11/2026 en las páginas oficiales. Son **aproximados**, en USD por mes,
sin impuestos. El tipo de cambio a quetzales varía; se muestra solo como referencia (≈ 7.7 Q por USD).
Esto atiende Q-3; la decisión es del cliente y se toma al desplegar, no antes.

## Qué necesita MODULARES hoy

| Pieza | Fase 1 | Más adelante |
|---|---|---|
| Web (Next.js) | 1 servicio | igual |
| API (NestJS) | 1 servicio | igual o 2 instancias |
| PostgreSQL 16 gestionado con copias | sí | más espacio |
| Almacenamiento de archivos (S3) | sí, poco volumen | crece con planos y PDF |
| Correo transaccional (códigos de acceso) | sí | igual |
| Redis | **no se usa aún** | si hay 2+ instancias de API o colas |

## Comparación

| Opción | Cómo cobra | Estimado mínimo para Fase 1 | Notas |
|---|---|---|---|
| **Render** | Precio fijo por servicio; espacio de trabajo Hobby $0 o Pro $25 | Web $7 + API $7 + Postgres 1 GB $19 = **≈ $33** (≈ Q255). Con web de 2 GB ($25): **≈ $51** | Precio predecible, Postgres gestionado con copias, HTTPS incluido. 512 MB es justo para Next.js. |
| **Railway** | Plan Pro $20 que incluye $20 de consumo; luego $10 por GB de RAM y $20 por vCPU al mes | **≈ $20–35** según uso real | El más barato a poco tráfico, pero la factura varía cada mes. |
| **DigitalOcean** | App Platform por contenedor + base de datos gestionada | 2 contenedores $5 + Postgres $15 + Spaces $5 = **≈ $30** (más si los contenedores necesitan 1 GB) | Precios fijos; Spaces ya trae almacenamiento S3. |
| AWS Lightsail | Paquetes fijos | No se obtuvo precio oficial confiable en esta revisión | Más trabajo de administración; no recomendado para empezar. |

Complementos (sirven con cualquier opción):

| Servicio | Precio |
|---|---|
| Cloudflare R2 (archivos, S3) | Gratis hasta 10 GB; luego $0.015 por GB al mes; sin costo de descarga |
| Resend (correo) | Gratis hasta 3,000 correos al mes (100 al día); Pro $20 por 50,000 |

## Recomendación

**Render + Cloudflare R2 + Resend**, alrededor de **$35–55 al mes** (≈ Q270–425) para empezar.
Razones: precio fijo y fácil de entender, base de datos gestionada con copias automáticas, y R2 y Resend
empiezan gratis. Railway es la alternativa si se quiere pagar lo mínimo aceptando una factura variable.

Antes de producción hay que:

- validar el adaptador S3 con R2 o Spaces (Q-6);
- elegir escaneo antivirus (Q-5);
- configurar el dominio y el remitente de correo (Q-2);
- asegurarse de que `x-forwarded-for` lo fije el balanceador del alojamiento (ver README).

## Fuentes

- Render: https://render.com/pricing.md
- Railway: https://docs.railway.com/pricing/plans.md
- DigitalOcean App Platform: https://docs.digitalocean.com/products/app-platform/details/pricing/
- DigitalOcean PostgreSQL: https://docs.digitalocean.com/products/databases/postgresql/details/pricing/
- DigitalOcean (Spaces): https://digitalocean.com/pricing
- Cloudflare R2: https://developers.cloudflare.com/r2/pricing/
- Resend: https://resend.com/pricing
