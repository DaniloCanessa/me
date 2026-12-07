# Mercado Energy — Contexto del Proyecto

> Última actualización: 7 de diciembre 2026 (sesión 46 — **commiteado y desplegado** (7 dic 2026). Los 3 SQL de la sesión **ya corridos**: `proyecto_forma_pago_costos_aprobacion.sql`, `proyecto_etapas_fin_real.sql`, `proyecto_etapas_peso.sql`. (1) **Forma de pago al crear el proyecto:** "🏗️ Crear proyecto" en la cotización abre una ventana con **💵 Contado** / **💳 Tarjeta** y el total de cada uno; se guarda en `projects.forma_pago` + `projects.comision_tarjeta_pct` (% congelado al elegir tarjeta). Editable en Resumen → Datos del proyecto. Proyectos viejos = "Forma de pago sin definir" (se tratan como contado). Con tarjeta: chip en la cabecera, aviso con el total que paga el cliente con recargo y lo que le falta pagar, y el método de pago nuevo viene en "Tarjeta de crédito". (2) **Costos adicionales con aprobación del cliente** (`project_costs.aprobacion_cliente` pendiente/aprobado/rechazado, `cobro_clp` c/IVA, `motivo` error_proyecto/mayor_costo/pedido_cliente/otro): **aprobado** → `cobro_clp` (editable, por defecto = costo c/IVA, se le puede poner margen) se suma a Ingresos y a Por cobrar, así que la utilidad no baja; **no aprobado** → lo asume Mercado Energy; **pendiente** → no se cobra y resta de la utilidad, con aviso ámbar en la cabecera. Se cambia en la tabla (selector + monto editable). Los costos existentes quedan "rechazado" (los números no cambian). Helpers en `lib/project-money.ts`; el prellenado de factura de venta (`getSalesInvoicePrefill`) suma los adicionales aprobados. (3) **Un solo cálculo de totales** `totalesVenta()` en `lib/quote-terms.ts` (estilo factura SII: neto entero → IVA = round(neto×0,19) → total = neto+IVA), usado por el editor y el PDF de la cotización, `recalcTotals`, la cotización desde el simulador, el proyecto y el prellenado de facturas. Motivo: COT-2026-122 con tarjeta daba $12.756.620 en la cotización y $12.756.621 en el proyecto (el proyecto sumaba `total_clp` redondeado por línea; el editor y el PDF también usaban fórmulas distintas). Verificado contra la base: ahora ambos dan $12.756.620. (4) **Proyecto con tarjeta: Ingresos = total con tarjeta** (precio contado + recargo, mismo `totalConTarjeta` que la cotización); la **comisión Transbank** es un KPI de costo (la real de los pagos con factura; si no, estimada con el mismo recargo, también para lo que falta cobrar) → la utilidad casi no cambia. "Cobrado" = lo que pagó el cliente (depósito + comisión); la tabla de pagos y la cuenta corriente siguen mostrando lo **depositado** (caja real). (5) Pestaña **"Cotización original"** del proyecto: pie con subtotal neto, IVA, **total pago contado** y **total pago con tarjeta** (con `totalesVenta` + `totalConTarjeta`, idénticos a la cotización), destacando la forma de pago del proyecto. SQL de la sesión **ya corrido** por el usuario. (6) **PDF "Estado de cuenta" para el cliente** (`/api/admin/projects/[id]/estado-cuenta`, `lib/pdf/EstadoCuentaPDF.tsx`, botón "📄 Estado de cuenta (PDF)" en la cabecera del proyecto y en Pagos): cliente + instalación + forma de pago; valor del proyecto = cotización (neto + IVA) + cada adicional aprobado + recargo tarjeta (línea aparte, sin detalle); cada línea con "Neto $X + IVA $Y"; pagos recibidos (lo que pagó el cliente: depósito + comisión; en tarjeta sin factura, estimado) con N° de factura; saldo a pagar (verde "Proyecto pagado" si llega a 0) y datos bancarios. El cálculo se movió a **`resumenCobro()` en `lib/project-money.ts`**, que usan tanto la ficha como el PDF → siempre los mismos números. Verificado con COT-2026-122: total $12.887.868, pagado $6.283.350 (Factura N° 33), saldo $6.604.518. **Decidido por el usuario (7 dic 2026):** si el proyecto se paga con tarjeta, los adicionales aprobados **también llevan el recargo** (se pagan con la misma tarjeta) — es el comportamiento actual de `resumenCobro` ($1.954 en COT-2026-122). (7) **Gantt — término real y desvío** (⚠ requiere **`supabase/proyecto_etapas_fin_real.sql`**, columna `project_stages.fin_real`; sin ella falla guardar etapas): al poner una etapa al 100% (selector rápido o formulario) se pide la **fecha real de término**, por defecto la planificada. `scheduleStages` calcula `finReal` y `desvioDias` (días hábiles: + atraso, − adelanto) y **encadena las siguientes desde el término real** (el atraso queda en la etapa que lo causó). Tabla con columnas "Término plan" / "Término real" + badge de desvío; cabecera con "Desvío real ±N días hábiles"; recuadro **"Dónde nos atrasamos"** con las etapas atrasadas ordenadas (y sus notas, para anotar la causa); en el gráfico el atraso real se dibuja en rojo rayado después de la barra. Excel (columna Estado) y PDF (Término con +N/−N) también muestran el desvío. `finPlanificado` usa el término real en las terminadas. Probado con un caso sintético; no probado en el navegador. SQL `proyecto_etapas_fin_real.sql` **ya corrido**. (8) **Gantt — peso de cada etapa en el avance** (⚠ requiere **`supabase/proyecto_etapas_peso.sql`**, columna `project_stages.peso_pct`): antes el avance se ponderaba solo por días hábiles y en COT-2026-122 la TE4 (60 días) dejaba el proyecto en **24%** con la planta funcionando; con TE4 = 5% queda en **95%**. Botón **"⚖️ Pesos del avance"** en Etapas: panel con el % de cada etapa (precargado con el reparto actual, debe sumar 100%), "Guardar pesos" y "Volver a ponderar por días" (borra los pesos). Columna **Peso** en la tabla (gris = según días; ámbar = etapa sin peso, cuenta 0%). Lógica en `lib/gantt.ts` (`usaPesos`, `pesosEfectivos`, `avanceProyecto`; `subEstadoProyecto` la usa, así que Resumen, PDF y Excel también). Acción `saveStageWeights`. SQL `proyecto_etapas_peso.sql` **ya corrido**. **Peso editable por etapa** igual que el avance: input en la columna Peso de la tabla (guarda al salir o con Enter; Esc cancela) y campo "Peso %" en el formulario/ventana flotante. Al cambiar una etapa, **las demás se reajustan en proporción a su peso actual** para sumar 100% (`repartirPesos` en `lib/gantt.ts`, acción `setStageWeight`; sin pesos previos parte del reparto por días). Ej.: TE4 → 5% deja las etapas de 2 días en 10% y las de 1 día en 5%. ✅ **Plantilla "Planta fotovoltaica" con pesos por defecto** (7 dic 2026, aprobados por el usuario; `PLANTILLAS_GANTT` en `lib/gantt.ts`, `loadStageTemplate` los guarda): solicitud 3 · compra estructura 8 · paneles e inversores 10 · logística 4 · terreno 4 · montaje estructura 10 · paneles 15 · cableado DC 10 · inversores 6 · baterías 5 · tableros 5 · empalme 5 · pruebas 5 · capacitación 2 · TE4 8 (= 100%). Solo afecta proyectos nuevos que carguen la plantilla. `tsc` limpio; falta el build final (el dev server bloqueaba `.next`).)
>
> Última actualización: 23 de noviembre 2026 (sesión 45 — **commiteado y desplegado**; probado en local por el usuario. SQL corridos por el usuario: `pagos_tarjeta_factura.sql`, `compra_comprobante.sql`, `proyecto_etapas.sql`, `proyecto_etapas_inicio.sql`. ✅ `supabase/compra_grupo.sql` **corrido por el usuario (7 dic 2026)**: agrupó 1 compra existente (EMAT SPA, 3 líneas, $3.801.087). (1) **Comisión Transbank configurable** (config) y **pagos con factura de venta** (comisión calculada; `PaymentInvoiceForm`, `EditPaymentModal`). (2) **Compras:** avance de pago, factura de anticipo (`AnticipoInvoiceForm`), comprobantes (`ComprobanteButton`, bucket privado `receipts`), factura con varios ítems; las líneas de una misma factura quedan **agrupadas por `project_purchases.grupo_id`** (comprobante y documento se suben una vez para todo el grupo). Panel **"Compras sin factura"** (`PendingInvoicesPanel` + `attachInvoiceToPurchases`): seleccionar líneas pendientes y adjuntar una sola factura (folio, neto, PDF → `expense_captures`). (3) **Carta Gantt** (pestaña del proyecto, `GanttTab.tsx`, `lib/gantt.ts`, `stages-actions.ts`, tabla `project_stages`): etapas en días hábiles encadenadas, `paralela` (parte con la anterior), `inicio_manual` opcional (📌, reinicia la cadena desde esa etapa), sub-estado/atraso, columna de etapas redimensionable (localStorage), clic en una barra abre una **ventana flotante movible** para editar la etapa, plantilla única **"Planta fotovoltaica"** (15 etapas de la carta de COT-2026-122 con responsables) y botón **Eliminar carta Gantt**. Descargas **Excel** (`/api/admin/projects/[id]/gantt`, exceljs) y **PDF** (`/gantt/pdf`, `lib/pdf/GanttPDF.tsx`) con logo liviano `public/images/logotipo-doc.png` (7,7 KB), datos de `lib/empresa.ts` y dirección de la instalación (`lib/gantt-report.ts`). (4) **Instalación obligatoria:** selector "Instalación *" en la cotización (con dirección; link a la ficha si el cliente no tiene); `createProjectFromQuote` exige instalación (usa la única activa si hay una). El Resumen del proyecto muestra la ficha **Instalación** (`InstallationCard`, asignar/cambiar con `setProjectInstallation`). Pendientes: feriados chilenos y agrupación por fases en el Gantt; conciliación de comisión Transbank; marca vs proveedor.)
> Última actualización: 20 de noviembre 2026 (sesión 44, parte 3 — **commiteado y desplegado**. **PDF de cotización con montos netos.** En `lib/pdf/QuotePDF.tsx` las columnas por línea pasan a ser **"P. unit neto"** y **"Subtotal neto"** (precio unitario × (1 − descuento) × cantidad, sin IVA; antes mostraban c/IVA usando `total_clp`). Los totales no cambian (Subtotal neto → IVA 19% → Total) y ahora la suma de líneas cuadra con el subtotal neto. Texto de condiciones: "Precios netos, más IVA 19%". Pendiente revisar en un PDF real que "SUBTOTAL NETO" no se parta en dos líneas; si pasa, acortar a "SUBTOTAL".)
>
> Última actualización: 20 de noviembre 2026 (sesión 44, parte 2 — **commiteado y desplegado**. **Cotizaciones: forma de pago 70/30 por defecto y orden de ítems.** (1) Nueva forma de pago **"70% de anticipo al confirmar, 30% contra entrega."**, primera de la lista y **por defecto** en `client_notes` de toda cotización nueva (botón Nueva cotización, simulador y leads ×2); las existentes y las copias no cambian. Las formas de pago viven ahora en **`lib/quote-terms.ts`** (`FORMA_PAGO_DEFAULT`, `FORMAS_PAGO`). (2) **Ordenar ítems:** escritorio = **arrastrar y soltar** desde el asa ⠿ (HTML5 DnD nativo, sin librería; la fila solo es arrastrable con el asa apretada para no interferir con los textos; línea azul indica destino; `useOptimistic` + `reorderQuoteItems`); móvil = flechas ▲▼ (`moveQuoteItem`). Ambos reescriben `sort_order` 0..n. Las consultas de ítems ordenan por `sort_order, id` (antes había empates en cotizaciones viejas y el orden podía variar); el PDF y el link público respetan el orden.)
>
> Última actualización: 19 de noviembre 2026 (sesión 44, 18–19 nov — **commiteado y desplegado**. **Cotizaciones, clientes y catálogo: búsqueda, orden y gestión de productos.** (1) **Cotizaciones:** buscador por N° (`QuotesTable.tsx`; ignora guiones y "12" calza con "…-0012"); **cantidad solo entera** (input `step=1` + `Math.round` en `upsertQuoteItem`; los ítems viejos con decimales quedan igual hasta editarlos). (2) **Orden por encabezado** en clientes, cotizaciones y catálogo con el componente reutilizable `components/admin/SortableHeader.tsx` (`useSort`: asc → desc → original, vacíos al final, orden natural COT-2 < COT-10). Móvil sigue el orden pero no tiene control propio. (3) **Catálogo (`ProductsManager.tsx`):** buscador (nombre, SKU, marca, proveedor, notas; todas las palabras), fuera la columna Especificaciones y los botones Editar/Eliminar por fila; el **nombre abre la ficha** (azul al hover); **checks** por fila + todos (solo los visibles con filtros; borrar/duplicar actúa solo sobre los seleccionados visibles) con barra **✓ Precio vigente · Duplicar · Eliminar**; "Eliminar producto" dentro de la ficha. **Duplicar** (`duplicateProducts`): "(copia)", SKU `-COPIA`/`-COPIA-2`, stock 0 e **inactiva** (no aparece en el simulador). (4) **Marca** (`products.marca`, SQL `supabase/producto_marca.sql`, corrido): en ficha, tabla e importador (columnas marca/brand/fabricante → marca; antes iban a proveedor; si la planilla no trae marca no se pisa). Los productos existentes tienen marca vacía y la marca real puede estar en `proveedor` — pendiente decidir si se copia. (5) **Costo verificado** (`products.costo_verificado_at`, SQL `supabase/producto_costo_verificado.sql`, corrido): se mueve si cambia `costo_proveedor_clp` (trigger), con "✓ Precio vigente" (ficha o selección, `verifyProductCosts`) o al importar Excel con columna de costo; NO con margen/precio de venta. Columna "Costo verif." ordenable, ámbar si >90 días; arrancó con `updated_at`. (6) **Borrar producto no toca cotizaciones:** verificado `quote_items_product_id_fkey` = **ON DELETE SET NULL** (`n`) y `quote_items` guarda copia completa del ítem; el ítem queda como "ítem libre" en el editor.)
>
> Última actualización: 16 de noviembre 2026 (sesión 42 — **commiteado y desplegado**. (1) **Licitaciones — palabras corregidas (en la base, sin deploy):** Solar: `fotovoltaico` → **`fotovoltaic`** (con el match al inicio de palabra, `fotovoltaico` perdía "fotovoltaica(s)"). **TEC-PARTS** rehecha tras probar candidatas contra ~19.000 títulos de 30 días: fuera `equipos móviles` (solo traía seguros de vehículos y arriendo de celulares) y las frases largas que nunca calzaron (`tableros de fuerza y distribución`, `centro de control de motores`, `tableros eléctricos`, `tableros para vdf`, `partidores suaves`); entran `tablero(s) electric`, `tablero(s) de fuerza`, `tablero de control`, `tablero(s) de distribucion`, `centro de control de motor`, `variador`, `vdf`, `partidor`. Se mantienen las marcas, `plc` y `tableros de control`. **Descartadas a propósito:** `tablero` solo (tableros de básquetbol), `ccm` (siglas CCMV/CCMLA), `repuesto` (162 en 30 días, casi todo equipo médico) y maquinaria pesada genérica (casi todo arriendo) — agregar si TEC-PARTS vende repuestos de esas máquinas. Los correos ya los había repartido el usuario (Solar → ERNC Chile + Danilo; Climatización y TEC-PARTS → Danilo + ecepeda@tec-parts.cl). (2) **Botón "⟲ Últimos 10 días" por búsqueda** (`backfillSearch` en `lib/mercadopublico.ts`, action `backfillTenderSearch`): la revisión diaria solo mira hoy y ayer, así que una búsqueda o palabra nueva partía ciega. Recorre 10 días **solo por título** (sin la revisión por descripción), guarda las nuevas, **avisa a los correos de esa búsqueda** ("N licitaciones nuevas de los últimos 10 días") y a las ya guardadas solo les agrega la etiqueta. Tope 80 detalles por corrida (avisa si quedan). `maxDuration = 300` en `app/admin/licitaciones/page.tsx` (aplica a las server actions de la página). Prueba en seco contra la API real: el listado de 10 días tarda ~60 s; de 2.515 abiertas, Climatización 21 / Solar 8 / TEC-PARTS 5 calzan y **todas ya estaban guardadas** → la revisión diaria no está perdiendo nada. El botón no se apretó de verdad. (3) **Cotizaciones — descripción opcional por ítem:** columna **`quote_items.detalle text`** (migración `supabase/cotizacion_item_detalle.sql`, **ya ejecutada y verificada**). En `QuoteEditor`, cada ítem tiene un check **"Agregar descripción"** que abre un textarea (se guarda al salir, `updateQuoteItemDetalle`; desmarcar la borra). El PDF (`QuotePDF`) la imprime bajo el nombre del producto en gris 7,5 pt respetando saltos de línea; verificado con un PDF de ejemplo renderizado. `duplicateQuote` la copia. **No pasa a `project_items`** al convertir en proyecto (esa tabla no tiene el campo). Editor **no probado en el navegador**. (4) **Cotizaciones — utilidad (solo interno):** en `QuoteEditor` la columna "Margen %" pasa a **Utilidad** ($ y % sobre la venta; % s/costo en el tooltip; "sin costo" si el ítem no tiene costo; rojo si es negativa). Al editar, la celda pide margen s/costo (catálogo) o **costo unitario** (ítems libres). Recuadro ámbar junto a los totales (no sale en el PDF): venta neta, costo, utilidad, % s/venta y s/costo, **contando solo los ítems con costo** y avisando cuánta venta queda fuera. **Bug arreglado:** editar un ítem libre guardaba su costo en $0. Ojo: el kit PFV del simulador entra sin costo → cargarlo con Editar (pendiente opcional: que el simulador tome el costo del catálogo). Verificado en local con COT-2026-116.)
>
> Última actualización: 9 de noviembre 2026 (sesión 41, 6–9 nov — **commiteado y desplegado**. **Píxel de Meta + primera campaña de anuncios (en borrador).** Motivo: llegó un correo de Meta avisando que el píxel "no funciona" — el píxel **Pixel Mercado Energy (ID `1021948103465103`)** se creó en jun 2025 (lo creó Paulo Oyarzún, portafolio **Mercado Energy Chile** `691457717184756`, cuenta publicitaria `742818611501206`) cuando el sitio estaba en Jumpseller, y con el cambio de dominio dejó de recibir datos. (1) **Píxel instalado con consentimiento** (commit `c331af5`): `lib/meta-pixel.ts` (ID fijo en código — no es secreto, no hace falta variable en Vercel; `trackMeta`/`trackMetaCustom`, consentimiento en `localStorage` clave `me-cookie-consent`) + `components/MetaPixel.tsx` (montado en `app/layout.tsx`): aviso de cookies **Aceptar/Rechazar** abajo a la izquierda (no tapa WhatsApp); el píxel carga **solo si acepta** (Ley 21.719); **nunca en `/admin` ni `/lab`**. Enlace **"Preferencias de cookies"** en el footer (`CookiePreferencesLink.tsx`) borra la decisión y recarga. Eventos: `PageView` (también en navegación cliente), `Contact` (clic en cualquier `wa.me`, por delegación — el botón de WhatsApp es server component y no se tocó), `Lead` (formulario de contacto, solicitud desde el simulador, mantención y departamento) y `SimulacionCompletada` (custom, al ver resultados en el simulador público). **Verificado por CDP en local y en producción**: sin decidir/rechazado/admin → 0 requests a Meta; aceptado → `fbevents.js` + `PageView`, `Contact` y `PageView` al navegar. Ojo: Meta **ignora navegadores automatizados** (`navigator.webdriver`), para probar hay que sobreescribirlo. `Lead` no se probó de punta a punta (crearía leads/correos reales). (2) **En Meta (vía Chrome del usuario):** `mercadoenergy.cl` y subdominios en la **lista de autorizados** del píxel (resolvió el diagnóstico). La opción **"Coincidencias automáticas del sitio web" queda ACTIVADA** (decisión del usuario, opción B: manda email/teléfono en hash cuando aceptan cookies) → **`/privacidad` puntos 6 y 11 lo declaran** (commit `931a6a6`). (3) **Campaña "Hogares RM - Simulador" en BORRADOR, sin publicar:** Clientes potenciales, **$10.000/día a nivel de campaña** (no por anuncio; tope semanal $70.000). Conjunto "RM 25+ - Lead simulador": sitio web + píxel + evento **Cliente potencial (`Lead`)**, solo Región Metropolitana (desmarcado "llegar a personas interesadas fuera"), edad mínima 25 (Meta no permite fijar >25 en Advantage+), sin edad desconocida de WhatsApp, ubicaciones Advantage+. **3 anuncios** con los mismos textos (2 textos principales, título "Simula tu ahorro solar gratis", descripción "+200 proyectos instalados en Chile", botón "Ver detalles"), URL `https://www.mercadoenergy.cl/simulator` + parámetros `utm_source=meta&utm_medium=paid_social&utm_campaign=hogares_rm`: **Video dron - Carlos Alvarado** (`public/videos/video-carlos-alvarado.mp4`, sin audio), **Foto aerea - Carlos Alvarado** (`casa-carlos-alvarado.jpg`) y **Foto atardecer - Las Condes 8kW** (`proyecto-las-condes-8kw.jpg`, vertical — la que mejor se ve en historias/Reels). **"Mejoras en el texto" con IA desactivadas** en los 3 (que Meta no reescriba con afirmaciones no revisadas); **"Agregar música" desactivada** (al usuario no le gustó la que elige Meta; en videos Meta ni siquiera la ofrece). Medio de pago en la cuenta: Visa ····5257, umbral $63.314. Truco técnico para subir archivos al Administrador de anuncios: Meta crea el `<input type=file>` al hacer clic en "Subir" y lo dispara con `.click()` → se parchea `HTMLInputElement.prototype.click` para que no abra el diálogo nativo y luego se usa `file_upload`.)
>
> Última actualización: 22 de octubre 2026 (sesión 40, parte 2 — **commiteado y desplegado**. **Licitaciones: búsquedas con palabras y correos propios.** Motivo: el usuario notó que llegaban pocas licitaciones solares y muchas de aire acondicionado. **Diagnóstico con datos reales** (10 días, ~9.800 publicaciones): no era que la búsqueda fallara — de 339 guardadas, 264 eran de climatización/AC/calefacción (el Estado publica ~10 de climatización por cada 1 solar). Sí se escapaban variantes: "Programa Autoconsumo 2025" (Pica), "Luminarias solares", "termoeléctrico". (1) **Búsquedas** (`tender_searches`, migración `supabase/tender_searches.sql`, **ya ejecutada y verificada**): cada búsqueda tiene sus palabras (`tender_keywords.search_id`) y sus correos (`tender_recipients.search_id`); unique pasó a `(search_id, keyword)` / `(search_id, email)`. La revisión consulta Mercado Público **una vez** y cada búsqueda envía su correo (`[Nombre] N licitaciones nuevas`) solo a los suyos. `tenders.searches_matched uuid[]` guarda con qué búsquedas calzó (backfill hecho). Búsqueda sin correos activos no envía nada (se eliminó el fallback a `LEAD_RECIPIENT_EMAIL`). UI en `TendersManager`: tarjeta por búsqueda (renombrar/pausar/eliminar, chips de palabras y correos), alta de búsquedas, filtro por búsqueda y etiqueta en cada licitación. Búsquedas actuales: **Solar y energía** (26 palabras), **Climatización** (6) y **TEC-PARTS** (16, creada por el usuario para repuestos/tableros, solo su Gmail). Los 4 correos históricos quedaron en Solar y Climatización. (2) **Títulos genéricos se revisan por descripción:** si el título no calza pero contiene `TERMINOS_DUDOSOS` (energia, electric, luminaria, alumbrado, bateria, inversor, generador…), se trae el detalle y se buscan las palabras en la descripción (tope `MAX_DUDOSAS` = 60/corrida). Prueba en seco: 19 dudosas en un día, 0 calzaron — es red de seguridad, no cambia el volumen. (3) **Fin del correo duplicado:** llegaban 2 correos diarios porque corren el cron de Vercel (~08:00) y el respaldo de GitHub Actions (se atrasa a 12:00–15:00); el segundo mandaba "sin novedades". Ahora el heartbeat sale **una vez al día por búsqueda** (`tender_searches.last_email_date`, fecha Chile); las licitaciones nuevas siempre se envían. (4) **Match al inicio de palabra** (`matchKeywords`): "plc" ya no calza dentro de CAPLC/HPLC ni "ernc" en "internacionales"; los prefijos (`fotovoltaic`, `eolic`) siguen funcionando. Verificado contra 342 guardadas + 10 días: Solar y Climatización no pierden ninguna real. Extras: fechas de la revisión en hora de Chile (antes un sync manual de noche pedía el día siguiente) y errores de Resend ahora se detectan (`{ error }` no lanza excepción). Riesgo de bloqueo de la API: ~20–60 consultas/día, secuenciales con 1,2 s — muy lejos de cualquier límite. Commits `a4b4b73`, `69d240f`.)
>
> Última actualización: 21 de octubre 2026 (sesión 40 — **commiteado y desplegado**. **Cotizaciones: fecha editable, copiar cotización y formas de pago.** (1) **Fecha de emisión con calendario** en "Datos de la cotización" (`QuoteEditor`): columna nueva **`quotes.fecha_emision date`** (migración `supabase/cotizacion_fecha_emision.sql`, **ya ejecutada y verificada**); `null` = se usa la fecha de creación, así que las cotizaciones antiguas no cambian. La usan el **PDF** ("Fecha de emisión" y "Válida hasta" = fecha + `validity_days`), la lista `/admin/quotes` y la pestaña Cotizaciones de la ficha del cliente. Helper nuevo **`lib/quote-date.ts`** (`fechaEmisionISO`, `formatFecha`, `sumarDiasISO`): todo como 'YYYY-MM-DD' en hora de Chile — antes el PDF formateaba `created_at` en UTC y una cotización hecha de noche podía salir con la fecha del día siguiente. (2) **Botón "Copiar cotización"** (`duplicateQuote` en `app/admin/quotes/actions.ts`): crea un borrador nuevo con el mismo cliente, snapshot de contacto (nombre/RUT/atención/email/teléfono), instalación, lead, validez, condiciones comerciales e ítems; número nuevo (lo asigna la base), token nuevo, fecha de hoy y nota interna "Copia de COT-XXXX"; la original no se toca. `QuoteEditor` lleva `key={quote.id}` para que el formulario se rearme al navegar a la copia. (3) **Formas de pago propuestas** en Condiciones comerciales: selector con 50/50, 30/70, 40/40/20 y 100% al confirmar, que se escribe como primera línea del cuadro (reemplaza la anterior de la lista y conserva lo escrito a mano) + "Otra" para escribir libre. Constante `FORMAS_PAGO` en `QuoteEditor.tsx`. Commits `13dca39`, `3fd90e5`. `tsc` y build limpios; **no se probó en el navegador** (el usuario lo prueba en producción).)
>
> Última actualización: 12 de octubre 2026 (sesión 39 — **commiteado y desplegado**. **Video nuevo en el hero del home.** Se reemplazó `video-poroma.mp4` por el video de dron **DJI_0014** de la planta de casa Carlos Alvarado (origen: `01_BIZNEXUS/01_MERCADOENERGY/Imagenes/2025-04-15_casa Carlos Alvarado/`). El original era 4K, 13,5 s y **177 MB**; se dejó en **`public/videos/video-carlos-alvarado.mp4`** a 1080p H.264, sin audio y con `faststart` (arranca antes de terminar de bajar): **5,8 MB**, menos de la mitad del video anterior (14,7 MB). Único cambio de código: la ruta del `<source>` en `components/landing/HeroSection.tsx`; los degradados sobre el video siguen iguales. Build limpio, commit `4e70e13`. **`video-poroma.mp4` se conserva a pedido del usuario** para comparar cómo se ve; ya no lo usa nada y se puede borrar cuando el usuario lo confirme. Comando usado, por si hay que repetirlo con otro video: `ffmpeg -i <origen> -an -vf "scale=1920:-2,fps=30" -c:v libx264 -preset slow -crf 26 -pix_fmt yuv420p -profile:v high -movflags +faststart <destino>`.)
>
> Última actualización: 30 de septiembre 2026 (sesión 38 — **commiteado y desplegado**. **Logo animado para la firma de correo (Titan).** El usuario diseñó en Claude Desktop una firma HTML nueva cuyo logo apunta a `https://www.mercadoenergy.cl/firma/logo_me_giro3d_energia.gif`; se publicó el GIF (348 KB) en **`public/firma/`** (commit `af9f676`) y se verificó que la URL de producción responde 200 `image/gif`. La carpeta queda fuera del `proxy.ts` (solo protege `/admin`) y de los redirects 301 del sitio viejo. El usuario ya configuró la firma en Titan. **No borrar ni renombrar `public/firma/`**: los correos ya enviados cargan la imagen desde esa URL. Origen del archivo y el HTML de la firma: `01_BIZNEXUS/01_MERCADOENERGY/Imagenes/logo nuevo/logos/20260928_logo_correo/`. Nota: Outlook de escritorio muestra solo el primer cuadro del GIF.)
>
> Última actualización: 25 de septiembre 2026 (sesión 37 — **commiteado y desplegado**. (1) **Región, comuna y ciudad en la ficha de instalación.** Al crear una instalación no había dónde registrar la **región**, aunque la columna `installations.region_id` y el server action ya la esperaban; y comuna y ciudad eran texto libre, de ahí que en el CRM convivan "SANTIAGO" (Leonardo Persico, Edificio Jardines de Andalién, CONDOMINIO SANTA ROSA) y "Santiago" (Gonzalo Giacaman). Se agregó **`lib/chile-geo.ts`** (generado, no editar a mano): 16 regiones · **346 comunas** · **232 ciudades**, bajadas de los datasets públicos de la DPA/SUBDERE y del listado de ciudades del INE, con las mismas claves de región que `lib/regions.ts`. El componente **`components/admin/GeoFields.tsx`** pone los tres combos en cascada —comuna y ciudad filtradas por región; sin región elegida, el país entero agrupado por región en `<optgroup>`— con **"Otra…"** en comuna y ciudad para la localidad chica que no está en el listado oficial. Dos ayudas: al elegir comuna se propone la ciudad cuando es evidente (misma que la comuna, o **Santiago** para las 35 comunas del Gran Santiago, que en el listado del INE no figuran por separado), y en las fichas viejas sin región se **deduce de la comuna guardada** y se avisa en ámbar para confirmarla al guardar. La **normalización también corre al guardar** en `clients/actions.ts`, `simulator/actions.ts` y `quotes/actions.ts`: todo lo que entre como texto —el wizard, un lead convertido, lo escrito a mano— se guarda con el nombre oficial cuando existe ('SANTIAGO' → 'Santiago'), y lo que no está en la lista se guarda tal cual. La ficha ya muestra "Región Metropolitana de Santiago" en vez del id crudo `metropolitana`. **Verificado en el navegador** con la ficha de Leonardo Persico: cambio de región limpia y repuebla comuna/ciudad, elegir "Los Ángeles" completa la ciudad sola, "Otra…" abre el texto libre, y el formulario de alta trae las 346 comunas agrupadas. (2) 🔴 **Editar una instalación borraba el empalme**: `updateInstallation` mandaba `amperaje_a`, `potencia_contratada_kw`, `tension_suministro` y `notas` en `null` porque el formulario de edición no los incluye — se perdían en silencio cada vez que alguien corregía, por ejemplo, la comuna. Ahora solo se escribe lo que el formulario manda de verdad. (3) **Al convertir un lead en cliente se perdía la comuna** (se copiaban ciudad y región, nunca `comuna`, aunque el lead la trae). (4) **El PDF del simulador pasó de 20,4 MB a 704 KB** (29 veces menos, medido con el informe real de Leonardo Persico PFV 8.4 kW): el informe se rasteriza por página y se metía en **PNG y sin `compress`**, así que jsPDF guardaba los píxeles **en crudo** —1588 × 2246 × 3 bytes = 10,7 MB por página, 21.403.717 bytes el archivo—. Ahora va con `compress: true` y cada página se codifica **en JPEG (0,95) y en PNG y se queda la más liviana**, que no es siempre la misma: la portada lleva foto y degradados y gana JPEG (421 KB vs 868 KB), la página de tablas es casi todo color plano y **gana PNG** (418 KB vs 445 KB), con lo que el texto y las cifras quedan sin pérdida. De paso, el informe que se manda por correo deja de viajar como adjunto de 20 MB.)
>
> Última actualización: 14 de septiembre 2026 (sesión 36, 9–14 sep — **commiteado y desplegado**. (1) **Guarda de precio en el catálogo:** el bloque "Costos internos" —duplicado en el modal de `/admin/products` y en la ficha completa— se extrajo a `components/admin/CostosInternos.tsx`. Cuando `costo × margen` no coincide con el precio guardado, muestra los dos números y obliga a elegir **Conservar $X** / **Actualizar a $Y**; por defecto conserva, salvo que se haya tocado el costo o el margen en esa edición. Editar la cantidad de paneles ya no reescribe el precio en silencio. (2) **Simulador de empresas — planta dimensionable hasta el empalme.** Caso real: *Edificio Jardines de Andalién*, 72 kW de potencia contratada, y el simulador ofrecía solo 39,2 kW porque `buildBusinessKit` dimensiona al **90% del consumo anual** y no había forma de subir. Ahora `businessSizingRange()` (nuevo, en `lib/calculations.ts`) entrega **recomendada / mínima / máxima**, y `buildBusinessKit` acepta `overrideKWp`; en el paso de resultados hay un bloque **"Tamaño de la planta"** con slider (un paso = un panel) y botones *Recomendada* / *Máxima*, más un aviso ámbar de que sobre la recomendada el excedente se paga al 50%. Junto a los kW se muestra la **superficie de techo y los paneles** (`55 m² · 17 paneles de 700 W`), calculados con las medidas reales del panel y actualizados en vivo al mover el slider: al dimensionar lo primero que hay que saber es si el techo da. Verificado en el navegador con el caso real (**1.683 kWh/mes**, que es lo que lee la simulación de Andalién): **11,9 kW** (recomendada) → 55 m² · $3.664.826/año · payback 3 a 2 m · 82% de la cuenta; **71,4 kW** (máxima del empalme) → 332 m² · $13.905.320/año · payback 5 a 1 m · 100%. Seis veces la planta da 3,8 veces el ahorro: esa es la penalidad de inyectar al 50%. (3) 🔴 **El informe de empresa decía "de 550 W cada uno"** en una planta de 39,9 kW: los kits de empresa se arman al vuelo y no traen panel, así que `SimulationReportHtml` caía a la constante del código en vez del valor de `/admin/config`. Ahora la planta de empresa usa el **panel real del catálogo** (el del kit más grande; hoy Astroenergy 700 W) → potencia, cantidad de paneles y m² salen de sus medidas, igual que en residencial. Los m² pasaron de 2,7 m²/panel promedio a los reales (3,25) — el informe subestimaba el techo necesario ~17%. (4) 🔴 **La página 1 del informe se desbordaba en empresa:** la ficha del cliente lleva 2 campos más (potencia contratada y tensión) y el pie quedaba escrito **encima del precio del kit**. Se emparejaron campos cortos (`KVStackPair`): *Tipo de cliente + Teléfono*, *Potencia contratada + Tensión*, *Consumo promedio + anual*. El contenido termina en 1057 px con el pie en 1081 (antes 1119). Verificado en empresa **y** en residencial. (5) **Cabecera del informe sin costura:** la foto arranca en el 38% del ancho y ese borde era un canto duro; el degradado llegaba ahí con 0,73 de opacidad, así que lo atenuaba pero no lo escondía. **La foto se queda donde estaba** (62% derecha, al usuario le gustaba así): lo que cambió es el degradado — **opaco hasta el 40%**, que se come el canto entero, y **9 paradas en vez de 4**, porque con pocas el salto de opacidad se lee como banda vertical al rasterizar con html2canvas. Se probó A/B con una página temporal en `public/` (ya borrada) en vez de rehacer el wizard entero. (6) **Por qué la recomendada sale tan chica (pregunta del usuario):** la recomienda el **consumo**, no el empalme — `kWp = consumo mensual × 12 × 0,9 ÷ producción anual por kWp`, redondeado a paneles enteros. Los 11,9 kW son 17 paneles de 700 W, lo que implica un consumo entre **1.636 y 1.735 kWh/mes** en RM (1.436–1.523 en Biobío). El empalme es techo, no objetivo: el motor no lo llena porque el autoconsumo vale $220/kWh y la inyección $110. **Pendiente del usuario:** validar si esos ~1.683 kWh/mes son correctos para el edificio (podría ser que se cargaran pocas boletas y el resto lo estimara la extrapolación estacional, que se ingresara el monto en $ en vez de kWh —se convierte a $220/kWh y subestima—, o que sea solo el medidor de espacios comunes). **Verificación:** `tsc`, `eslint` y `npm run build` (limpio, desde cero) al cierre. Sin migraciones de base de datos.)
>
> Última actualización: 7 de septiembre 2026 (sesión 35 — **CRM: quién atiende a cada cliente + fix de fusión de fichas**. (1) `assigned_to` sale a la superficie: columna **"Atendido por"** en `/admin/clients` (editable en línea desde el listado, `assignClient`), selector en el modal de alta y en la ficha (`ClientDetail`). Toda ficha nace con vendedor: al crearla a mano toma el del formulario o, si no se tocó, el de la sesión abierta; al convertir un lead se hereda el vendedor del lead; al cotizar desde el simulador queda el usuario que cotiza. Hoy hay un solo usuario, así que no cambia nada visible — deja de dar igual con el primer vendedor que entre. **Sin migración**: `clients.assigned_to` ya existía desde `migration_fase2.sql`. (2) 🔴 **Fix real de datos: el email por sí solo unía a dos personas distintas.** En el back-office es normal poner el correo propio cuando no se tiene el del cliente, y la regla anterior ("mismo email = mismo cliente") colgaba todo lo del tercero de la ficha del dueño del correo — la simulación de **William Sarmiento terminó bajo Danilo Canessa**. Ahora `findClienteExistente` (`lib/db/clients.ts`, único para simulaciones y cotizaciones) exige **email + nombre compatible** (`mismoNombre`: normaliza tildes/espacios y acepta contención, para "William Sarmiento" vs "William Sarmiento Pérez"), y si no calza cae a nombre exacto. Antes esa lógica estaba duplicada en `app/admin/quotes/actions.ts` y `app/admin/simulator/actions.ts`. (3) El informe volvió a mostrar solo los watts del panel (fuera el nombre comercial del modelo). Commits `4610b24`, `b226ffd`, `33debe7`, `749941b` — **todos pusheados y desplegados**.)
>
> Última actualización: 23 de agosto 2026 (sesión 34 — **catálogo de paneles**: el panel pasa a ser entidad propia (`solar_panels`: marca, potencia, peso, ancho, largo, espesor) y cada kit apunta a uno vía `products.panel_id`. **La potencia del kit deja de escribirse a mano y se deriva** (paneles × W del panel), igual que los m² (medidas reales del panel + 2 cm por lado). Sección nueva `/admin/paneles` con matriz kits × paneles por checkbox, columnas ordenadas por potencia, y bloqueo de borrado nombrando los kits a reasignar. En las specs de cada kit solo se edita la cantidad de paneles: kWp y m² se recalculan en vivo (en la ficha completa y en el modal del listado). Los nombres comerciales se conservan; cuando la diferencia supera 0,25 kW el informe muestra ambas — *PFV 8,8 kW (8,4 kW)*. **Motivo:** `pfv-8.8kw` tenía 12 paneles y 8,8 kWp declarados (12×550=6,6 · 12×700=8,4), y la simulación generaba con 8,8 → sobreestimaba el ahorro ~4,8 %. Migración `supabase/paneles.sql` **ya corrida**; catálogo migrado a **Astroenergy 700 W** (2384×1303×33 mm, 38 kg) con cantidades ajustadas por el usuario. Commits `201c6cd`, `acb24c4`, `95d0406`. ⚠️ **Efecto colateral: al guardar un kit el precio se recalcula en silencio desde `costo_proveedor_clp × margen_pct`** y se sobrescribieron 5 precios; el peor —`pfv-2.2kw-battery` a $439.530 por un dígito faltante en el costo— **ya lo corrigió el usuario** ($3.671.910). Ver "PARA RETOMAR".)
>
> Sesión 33 — **simulaciones guardadas e informe rediseñado**: reabrir una simulación con `?simulacion=<id>` para corregir inputs o cambiar el kit (guardar crea versión nueva, nunca sobrescribe) + el autocompletado ofrece retomar una simulación previa; **informe PDF de exactamente 2 páginas** con paginación real (captura por página, no un lienzo cortado a ciegas), cabecera fotográfica, generación-vs-consumo, balance energético en 1/3+2/3, banda azul de KPIs y bloque de comparación de la cuenta cuando hay equipos proyectados; se elimina la "cobertura solar" (saturaba en la fracción diurna: era un parámetro del modelo disfrazado de resultado). **Dos bugs de dato al cliente:** las boletas `BT1-T6` caían como tarifa desconocida pero se pintaban en verde "Tarifa adecuada" → `normalizeTarifa()`; y el informe de **empresa** ignoraba el toggle de equipos proyectados, así que la pantalla mostraba una cosa y el PDF otra. **Todo commiteado y desplegado** — `0f6689a`, `cea367f`, `82b8dc0`, `f526882`. Sin migraciones nuevas.)
>
> Sesión 32 — **rediseño del sistema de facturas estilo ERP**: módulo único `/admin/facturas` con pestañas Compras · Ventas · Cobranza · Conciliación; ingreso de compras por **XML del DTE** (sin OCR); **plan de cuentas editable** con clasificación obligatoria y memoria por proveedor; **el proyecto deja de pedirse al ingresar** y pasa a ser centro de costo opcional; **anti-duplicados** por RUT+folio+tipo; **estado de pago y cobranza automática** de facturas de venta; **conciliación de ventas documento por documento** + veredicto del mes; balance desglosado por cuenta. Commits `db53ce7`, `9488632`, `24f25e1`, `47bfbfe` — **desplegados en la sesión 33**. Migraciones `supabase/facturas_v2.sql` y `supabase/simulaciones.sql` **ya corridas por el usuario**.
>
> Sesión 31 — **rediseño del simulador**: consumo real por mes, flujo de 6 pasos, hero de ahorro anual, escenario C con planta elegible + selector de kW en modo interno + 0% de reserva, gráficos generación-vs-consumo y balance energético, superficie por dimensiones del panel; **informe PDF con logo** y cabecera azul + 2 gráficos nuevos; **nuevo proyecto web** PFV 8 kW on-grid Las Condes. **Todo desplegado** — commits `46c2cec`, `feb123e`, `8fa6d0d`; al pushear se subió también el **módulo F29 de la sesión 30** (estaba sin pushear) → F29 ahora en producción. Sin migraciones nuevas. Sesión 30 — módulo tributario F29 + balance anual. Sesión 29 — simulador PFV existente + fotos comprimidas)
> Repositorio: https://github.com/DaniloCanessa/me
> Producción: **https://www.mercadoenergy.cl** (dominio definitivo, EN VIVO con SSL desde sesión 24). `mercado-energy.vercel.app` redirige 301 al dominio.

---

## ⚡ PRÓXIMO PASO AL REABRIR ESTE PROYECTO

**Sesiones 17 a 24 completadas, commiteadas y desplegadas.** Sesión 23: `c0bb683` redirects 301 + PWA, `3c21cfc` ícono PWA, `9088990` responsive listas, `360a378` responsive detalle. **Sesión 24:** `2aad819` flujo de captura de gastos + `874fc1a` enlace "ver boleta" + `5b4d522` 301 del `.vercel.app` al dominio nuevo (cambio de dominio en vivo). Requiere la migración `supabase/expense_captures.sql` (ya ejecutada por el usuario). **Sesión 25:** `ed03406` contraste móvil (light-only), `dd84b23` seguridad (sesión 12h + rate-limits + fix relay `send-report`), `29a98af` política de contraseñas. **Sesión 26:** `33ab4b6` badge de gastos pendientes, `5828c67` módulo de Finanzas + gastos generales manuales (requiere la migración `supabase/finanzas_gastos_generales.sql`, ya ejecutada por el usuario; **el usuario revisa el P&L con datos reales mañana**). **Sesión 27:** `d244580` correo diario de licitaciones (heartbeat los días sin novedades), `f77608d` preview de PDF + lightbox en la revisión de gastos, `1ca96d7` extrapolación estacional del consumo residencial (sin migraciones). Los 3 commiteados y desplegados. **`9e64c54`** corrige la coherencia del Paso de revisión con la estacionalidad y **`cdf14a9`** agrega el respaldo de cron por GitHub Actions + hardening del heartbeat (ver bloque de la sesión 27). **El cron de Vercel (Hobby) no se disparó la mañana del 16 jun** → se montó respaldo en GitHub Actions y se **rotó `CRON_SECRET`** (nuevo valor en Vercel Production + secreto de repo de GitHub; verificado verde por el usuario). La estacionalidad se **verificó en local** (función real `extrapolateSeasonalKWh`) **y en la UI real** (Chrome headless por CDP, wizard residencial completo): con un solo mes (abril=390) reproduce el ejemplo del modelo (media 408 · jul 466 · dic 370 · total ≈4.890 · peak julio); el mes ingresado se conserva exacto y los 11 faltantes salen estimados. **Sesión 28:** `d47e8e1` "Atención a" en clientes empresa + RUT/atención en el PDF de cotización (migración `supabase/cliente_atencion_rut_cotizacion.sql`, **ya ejecutada y verificada por el usuario**, desplegado). **Sesión 29 (21 jun):** Simulador con lógica de **PFV existente** (saldo de empalme / complemento / mantención) **commiteado y desplegado** (`9848928`) tras revisión del usuario — `tsc` y build limpios, verificado en la UI por CDP. Fotos de proyectos **comprimidas y desplegadas** (`0a9d88b`): casa-carlos-alvarado 9 MB→677 KB, panaderia-san-bernardo 3 MB→820 KB, poroma-img 3,6 MB→628 KB. **Sesión 30 (21-24 jun) — MÓDULO TRIBUTARIO F29 COMPLETO (13 commits SIN PUSHEAR, ver bloque sesión 30):** primero se validó el P&L de caja con datos reales (se corrigieron 2 datos en Supabase: comisión Transbank $99.151 → gasto general cat. Comisiones; duplicado Sodimac eliminado) y se agregó categoría al aprobar gasto general (`1876a13`). Luego el F29: facturas de venta (`5bd571b`), planilla F29 mensual (`6d2090d`), ciclo anticipo→factura (`2df6e5e`), Conciliación SII que importa el RCV del SII y cruza contra la app (`6ae247d`, `5a53bb3`), registro de gasto general + activo fijo desde la conciliación (`6acd8ad`), verificación del remanente + F29 oficial + fix de notas de crédito (`c7972bf`), cuadratura del balance (`42708fc`), export a Excel (`a7399bd`). **HALLAZGO CLAVE:** el crédito/débito del F29 deben salir del **RCV del SII** (CSV que el usuario descarga), NO de `project_purchases` — ver memoria [[f29-reconciliacion-real]]. Datos 2026 ene–may + F29 oficial cargados en Supabase (punto de partida). La verificación del remanente **flagueó marzo 2026** ($7.006 de remanente que febrero no dejó — revisar con contador). **Todo verificado end-to-end contra datos reales; NADA desplegado aún (el usuario revisa en local).**

**▶ PARA RETOMAR (sesión 44):**
0000000000. **Catálogo (sesión 44):** ✅ **probado en producción por el usuario (23 nov 2026)**: buscador, orden, checks (Duplicar / ✓ Precio vigente / Eliminar), la ficha y el PDF de cotización con montos netos funcionan bien. **Queda decidir marca vs proveedor:** el importador antiguo guardaba la marca en `proveedor`; si corresponde, preparar SQL que copie proveedor → marca en los productos que aplique. Opcional: selector "Ordenar por" en móvil; historial de precios (tabla de cambios) si se necesita ver la evolución de costos.
000000000. **🎯 ESTRATEGIA DE VENTAS POR INSTAGRAM/META (sesión 43, 17 nov 2026 — solo conversado, sin código aún).** Objetivo del usuario: vender → anuncio → simulador → contacto → WhatsApp/visita → venta. **Fuga detectada:** el simulador público pide nombre/email/teléfono en el Paso 2, pero solo llegan si el usuario aprieta el CTA final ("Coordina una reunión", `components/simulator/StepResults.tsx:1127`); quien simula y cierra la pestaña se pierde (las simulaciones públicas no se guardan, solo las del admin). **Plan propuesto (falta OK del usuario para el punto 1):** (1) guardar cada simulación completada como **lead "tibio"** en el admin + correo a `ventas@` para llamar/escribir por WhatsApp en <24 h (declararlo en `/privacidad`); (2) enviar el informe PDF por correo automáticamente al terminar; (3) publicar la campaña "Hogares RM - Simulador" sin esperar la música; (4) Instagram orgánico como respaldo de confianza (proyectos reales, casos con números, 2–3 posts/semana con "simula tu caso, link en la bio"); (5) medir a los 7–10 días.
00000000. ✅ **Probado en producción por el usuario (23 nov 2026), funciona bien.** Lo de la sesión 42: marcar "Agregar descripción" en un ítem, escribir, bajar el PDF; copiar una cotización con descripciones. Apretar **"⟲ Últimos 10 días" en TEC-PARTS** para recoger las licitaciones de tableros que sigan abiertas con las palabras nuevas (manda correo a ecepeda@tec-parts.cl si encuentra). Opcional: llevar `detalle` a `project_items`. Revisar el recuadro de utilidad en cotizaciones reales; opcional: costo del kit desde el simulador y columna Utilidad en `/admin/quotes`.
0000000. **Campaña de Meta (sesión 41) — el usuario la retoma mañana:** (a) el usuario está eligiendo **música en facebook.com/sound/collection** (biblioteca libre de derechos de Meta); cuando pase el archivo: mezclarla con el video del dron con `ffmpeg` (fundido de entrada/salida) y, si lo aprueba, armar **videos cortos de las 2 fotos** (8–10 s, acercamiento lento, misma canción) para que los 3 anuncios suenen igual y rindan mejor en Reels; subirlos y reemplazar el contenido de los anuncios (borrador en Administrador de anuncios → campaña "Hogares RM - Simulador"). (b) **Publicar lo hace el usuario** ("Obtener vista previa para publicar" → "Publicar"). (c) Pendiente del usuario: **verificación del anunciante** en Meta ("Verificar ahora", pronto obligatoria). (d) A los **7–10 días** de publicada: revisar resultados; si hay <10 `Lead`, cambiar el evento de optimización a `SimulacionCompletada` (requiere conversión personalizada). (e) En la cuenta hay **imágenes diseñadas de campañas 2025** ("¿Cansado de que te suban la cuenta?", "¿Se te cortó la luz?") que se pueden sumar como anuncios. (f) Confirmar que llegue el primer `Lead` real en el Administrador de eventos. (g) La sugerencia de Meta de conectar la **API de conversiones** (dice −17,8% en costo por resultado) quedó sin evaluar.
000000. ✅ **Licitaciones (sesión 40) — resuelto en la sesión 42:** `fotovoltaic` restaurado, botón "Últimos 10 días" desplegado, correos repartidos por el usuario y palabras de TEC-PARTS rehechas.
00000. ✅ **Probado en producción por el usuario (23 nov 2026), funciona bien.** Lo de la sesión 40: cambiar la fecha de una cotización y bajar el PDF; copiar una cotización; elegir una forma de pago. Ajustar los textos de `FORMAS_PAGO` si el usuario quiere otras propuestas.
0000. **Borrar `public/videos/video-poroma.mp4`** (14,7 MB sin uso) cuando el usuario confirme que le gusta el video nuevo del hero.
000. **Los datos históricos siguen sin normalizar:** lo nuevo entra con el nombre oficial, pero las fichas ya cargadas conservan "SANTIAGO" y compañía (se ven en la columna Ciudad de `/admin/clients`). Falta pasarles `canonizarComuna`/`canonizarCiudad` de una vez — un script contra Supabase, pendiente de decidir si se corre.
000a. **Empalme, potencia contratada, tensión y notas de la instalación no son editables en ninguna parte:** se muestran en la ficha y se llenan desde el simulador, pero el formulario de edición no los trae (por eso hizo falta el arreglo (2) de la sesión 37). Agregarlos al formulario si se quiere corregirlos a mano.
000b. **Mirar la portada del PDF en JPEG:** la página de tablas quedó en PNG (sin pérdida), pero la portada va en JPEG 0,95 y no se alcanzó a revisar a ojo cómo se ve su texto impreso. Bajar un informe y confirmarlo.
00a. **Anomalías del catálogo que salieron al mirar los precios reales (sesión 36), además de las de más abajo:** hoy los 14 kits tienen `precio == costo × margen` exacto, o sea el recálculo silencioso ya pasó por todos y **no queda precio original en la base contra el cual comparar** — la lista comercial es la única referencia. `pfv-11kw` y `pfv-13.9kw` son además los **únicos con margen 30%** (el resto va en 10–12%). Y **`pfv-11kw-battery` cuesta solo $541.000 más que `pfv-11kw`**, cuando en los demás kits la batería suma entre $1,26M y $2,78M de costo: está mal cargado casi seguro. `pfv-1.1kw` ($2.246.219) cuesta casi lo mismo que `pfv-2.2kw` ($2.287.815) por 0,7 kW menos — refuerza darlo de baja.
00b. **Simulador de empresas — decisiones que quedaron abiertas:** el selector de tamaño está visible **también en el simulador público**, no solo en el back-office (se puede acotar a `adminMode` con una línea si se prefiere interno). Y `business.cost_per_kwp_clp` sigue en **$1.000.000/kWp plano**: el usuario decidió revisarlo él contra costos reales.
0. ✅ **`pfv-2.2kw-battery` corregido por el usuario** (23 ago 2026): su `costo_proveedor_clp` tenía un dígito menos ($338.100 en vez de $3.338.100), lo que dejó el kit en $439.530 — más barato que el mismo kit sin batería. Ya está en **$3.671.910** ($1.748.529/kWp real), coherente con el de 3,3 kW con batería ($1.753.815/kWp).
0a. ⚠️ **El precio se recalcula en silencio al guardar.** `base_price_clp` sale de `costo_proveedor_clp × (1 + margen_pct/100)` en un campo oculto (`ProductEditForm` y `ProductsManager`), así que editar **cualquier** campo de un kit reescribe su precio. Al ajustar las cantidades de paneles en la sesión 34 se movieron 5 precios sin aviso. Los 4 restantes quedaron así y **conviene validarlos contra la lista real**: `pfv-11kw-battery` 17.700.000 → 13.703.300 · `pfv-3.3kw-battery` 5.460.000 → 6.138.352 · `pfv-13.9kw` 16.680.000 → 16.900.000 · `pfv-11kw` 13.200.000 → 13.000.000. ✅ **Resuelto en la sesión 36:** el bloque "Costos internos" se extrajo a `components/admin/CostosInternos.tsx` (compartido por el modal del listado y la ficha completa, antes duplicado) y ahora, cuando `costo × margen` no coincide con el precio guardado, muestra ambos números y obliga a elegir **Conservar $X** o **Actualizar a $Y**. Por defecto **conserva**, salvo que se haya tocado el costo o el margen en esa edición — que es la única forma de decir "quiero mover el precio". Así, editar la cantidad de paneles ya no reescribe el precio. ⚠️ Recordar que **Supabase es la misma base en local y producción**: cualquier edición de precio queda viva en el sitio de inmediato, sin desplegar.
0b. 🔴 **La anomalía de precio del 11 y 13,9 kW persiste, ahora en el costo:** `pfv-11kw` tiene costo $10.000.000 (30 % margen) contra $5.634.454 del kit de 10 kW. En $/kWp real: 10 kW = $643.938 vs 11 kW = $1.238.095. Sigue duplicándose entre un escalón y el siguiente.
0c. **Kits cuyo nombre comercial ya no calza con lo real** (se muestran con paréntesis en el informe): `pfv-11kw` = 15 paneles → **10,5 kW** y `pfv-1.1kw` = 2 paneles → **1,4 kW**. Con paneles de 700 W no hay forma de llegar a 1,1 kW (1 panel = 0,7; 2 = 1,4): ese kit conviene renombrarlo o darlo de baja.
0d. **Panel de 550 W eliminado del catálogo** en la sesión 34: hoy los 14 kits usan Astroenergy 700 W. Si vuelve a haber stock de 550, se re-crea en `/admin/paneles` y se reasignan los kits que corresponda.
0b. ✅ **Migraciones al día:** `supabase/facturas_v2.sql` y `supabase/simulaciones.sql` **ya corridas y verificadas por el usuario** (la limpieza de duplicados dejó 0 filas; `simulaciones.sql` recuperó 2 simulaciones). El módulo `/admin/facturas` y las simulaciones guardadas están operativos y desplegados.
0c. **Rediseño del catálogo de kits (pospuesto por el usuario, "tengo que pensar más cómo quiero trabajar con eso"):** pasar de 550 W a **paneles de 700 W**, con panel activo configurable, kit definido por cantidad de paneles, catálogo de inversores con ratio DC/AC y precio compuesto. **Falta que el usuario defina:** modelo y dimensiones del panel de 700 W, catálogo de inversores y ratio DC/AC objetivo.
0d. **Limpieza de datos en facturas (sesión 32, sin hacer):** reclasificar las compras de junio (el backfill las dejó todas como "Materiales y equipos"); corregir la factura de la Universidad de Chile (total $39.960 con neto e IVA en 0 — es exenta); cargar la fecha de compromiso de pago de Aleol; y cosmético, `origen` muestra "OCR" en facturas que en realidad vinieron del RCV.
0b. **Configurar la cobranza:** verificar `cobranza.email` en `/admin/config` (default `ventas@mercadoenergy.cl`) y probar el envío con `/api/cron/cobranza?test=1` (simula, no envía). Al desplegar: el `vercel.json` ya trae el segundo cron (12:30 UTC = 08:30 Chile) y existe el respaldo `.github/workflows/cron-cobranza.yml` (usa el mismo secreto `CRON_SECRET`, ya configurado).
1. ✅ **F29 DESPLEGADO (sesión 31):** los commits del módulo F29 de la sesión 30 (`1876a13`…`a7399bd`) se pushearon a producción junto con el rediseño del simulador (fueron arrastrados por el push de `46c2cec`). **Las 8 migraciones ya están corridas en Supabase** (`sales_invoices`, `f29_periods`, `anticipo_factura_cycle`, `sii_rcv`, `balance_anual`, `gasto_activo_fijo`, `f29_oficial`). ✅ **Correos al cliente alineados a la marca** (commit `e7c81ef`, desplegado en la sesión 33): la confirmación de lead (`app/api/leads/route.ts`) y el envío del informe (`app/api/send-report/route.ts`) pasaron del verde sin logo al **azul de marca con logo**, vía `lib/email-brand.ts`.
2. **Saldos de apertura del balance** (`/admin/balance`, vacíos): capital social **$1.000.000** (confirmado por el usuario, falta ingresarlo); **aportes socio y pérdida acumulada** los dudaba (cifras derivadas por sesión anterior) → validar con contador o sacar del F22. Son editables y están marcados "por confirmar".
3. **Revisar con el contador el descuadre del remanente de marzo 2026** ($7.006 que febrero no dejó — la verificación lo marca en rojo en el F29 de marzo).
4. **Registrar las facturas de gasto general que faltan** (la Conciliación SII de cada mes las marca 🔴): un clic por factura o "registrar todas", pre-llenadas del RCV. Y registrar facturas de venta + honorarios (BHE) según ocurran.
5. **Pendientes "útiles pero después"** (acordados sesión 30): conciliación de ventas por documento, DJ 1879 honorarios, depreciación de activo fijo, recordatorios de vencimiento (F29 día 12, renta abril).
6. **Sección empresas (sesión 36, parcial):** ✅ dimensionado hasta el empalme con selector, panel real y arreglo del desborde del informe. ⚠️ **Queda el precio:** `business.cost_per_kwp_clp` es **$1.000.000/kWp plano**, contra $640.000–$890.000/kWp del catálogo residencial real — una planta de 71,4 kW sale en $71.400.000. El usuario decidió **revisarlo él** contra costos reales de proyectos grandes (sesión 36). Pendiente también el análisis tarifario BT2/BT3/BT4. Nota: el selector de tamaño está visible **también en el simulador público**, no solo en el back-office.

**✅ CAMBIO DE DOMINIO COMPLETADO (sesión 24, 11 jun 2026):** `www.mercadoenergy.cl` ya sirve este proyecto con SSL y reemplazó la tienda Jumpseller. **El DNS se edita en HostGator** (nameservers `ns28`/`ns29.hostgator.cl`), NO en NIC Chile (que es solo el registrador). Registros puestos: apex `mercadoenergy.cl` **A → `216.198.79.1`**, `www` **CNAME → `81ad3f5d52b0cd8b.vercel-dns-017.com`** (valores nuevos de Vercel); el apex redirige 308 a www (lo hace Vercel). **Correo Titan preservado** (MX `mx1`/`mx2.titan.email` intactos — el sitio viejo estaba en Jumpseller y el correo en Titan). Las **301 del sitio viejo (~154 URLs, commit `c0bb683`)** ya están activas (institucionales 1:1 + fichas de producto a `/soluciones`). `mercado-energy.vercel.app` → **301 al dominio** (commit `5b4d522`, redirect host-based en `next.config.ts`). **✅ SEARCH CONSOLE + BING + SITEMAP LISTOS (sesión 24):** Google verificado por propiedad de **Dominio** (TXT `google-site-verification` en HostGator, TTL **3600** para no chocar con el SPF de Titan que ya estaba) + sitemap enviado. Bing verificado por **meta tag** `msvalidate.01` (en la metadata de `app/layout.tsx`, commit `0b49522` — Bing no importa propiedades de tipo "Dominio" desde GSC, por eso se agregó manual) + sitemap enviado. **✅ PWA reinstalada desde el dominio nuevo y funcionando** (confirmado por el usuario, 15 jun 2026).

**✅ CORREOS RESUELTOS (sesión 24):** el dominio `send.mercadoenergy.cl` ya estaba **verificado en Resend** (región São Paulo). Se cambió el remitente de los **6 envíos** del sandbox `onboarding@resend.dev` → **`notificaciones@send.mercadoenergy.cl`** (commit `b2cd0b1`), lo que destrabó los correos a **clientes** (confirmación de lead e informe de simulación) que antes **fallaban en silencio** (el sandbox solo entregaba al dueño de la cuenta). El buzón que recibe contactos/leads pasó de Gmail a **`ventas@mercadoenergy.cl`** (Titan; `contacto@` estaba bloqueado): se cambió el correo público del sitio en 10 lugares (commit `3b1c61f`) y `LEAD_RECIPIENT_EMAIL` en Vercel (Production) + `.env.local`. **Pendiente del usuario:** confirmar con una prueba real (formulario de contacto → llega a `ventas@`) y, si quieren remitente `@mercadoenergy.cl` a secas, verificar el dominio raíz en Resend.

**📱 APP MÓVIL (PWA) — Fases 1 y 2 LISTAS Y DESPLEGADAS (sesión 23):** el sitio es ahora una PWA instalable para uso interno. Se instala desde el navegador del celular entrando a `/admin` → "Agregar a pantalla de inicio"; queda con ícono "me" (rayo + círculo) y abre en pantalla completa en el login del admin. El backoffice completo es responsive (listas como tarjetas, detalles con scroll/apilado).

**🧾 CAPTURA DE GASTOS YA CONSTRUIDA Y DESPLEGADA (sesión 24):** bandeja en `/admin/gastos` — capturar boleta (cámara/galería) → revisar con OCR → aprobar. Con proyecto crea una compra (entra a la cuenta corriente); **sin proyecto** queda como gasto general. Ver detalle en el bloque de la sesión 24. **Verificado end-to-end por el usuario desde el celular: captura → OCR real → aprobación.**

**Estado de Vercel:** **el único proyecto válido es `mercado-energy`** (URL `https://mercado-energy.vercel.app`), que tiene TODAS las variables de entorno. **(sesión 24)** Se eliminó un proyecto Vercel **duplicado** llamado `me` que se auto-importó del mismo repo `DaniloCanessa/me`, desplegaba en paralelo y solo tenía 4 variables (sin las de Supabase → roto) — causaba confusión. Si Vercel vuelve a crear un duplicado al reimportar, **conservar siempre `mercado-energy`**. Variables en production: las históricas + **`MERCADO_PUBLICO_TICKET`** + **`CRON_SECRET`** + **`ANTHROPIC_API_KEY`** (cargada en sesión 24; antes faltaba — ver nota de OCR en verificación).

**Licitaciones operativo end-to-end:** tablas creadas en Supabase, primera sincronización real exitosa (2.435 publicaciones → 21 calzaron → email enviado), ticket definitivo verificado, cron diario activo a las 08:00 de Chile.

**Verificación post-deploy pendiente (producción):**
1. `/simulator` público → sin botón de subir boleta, ingreso flexible kWh/monto $
2. OCR con Opus 4.8 (`/admin/simulator` boletas de luz + captura de gastos) — **corregido en sesión 24: hasta entonces corría en MODO DEMO** porque `ANTHROPIC_API_KEY` nunca estuvo cargada en Vercel (devolvía datos de ejemplo fijos). Ya cargada → OCR de gastos verificado leyendo boletas reales; el del simulador usa la misma key (verificar cuando se use)
3. `/admin/products` → categoría "Kit Solar" visible con los 14 kits
4. Informe PDF → diseño azul de marca con etiqueta "+ IVA"
5. `/admin/licitaciones` → "Sincronizar ahora" funciona con el ticket definitivo
6. Botón flotante de WhatsApp → abre chat con +56 9 6654 6276, con halo pulsante (sesiones 20-21)
7. Favicon del rayo + título "Energía limpia y sustentable" en la pestaña (sesión 20)
8. `/admin/projects` → cuenta corriente con compras separadas y selector "IVA del precio" (sesión 21; verificado en local contra caso real)

**✅ Redes sociales ingresadas** (confirmado por el usuario, 15 jun 2026): las URLs ya están cargadas en `/admin/config` (sección "Redes sociales") → los íconos aparecen en el footer.

**Pendientes (media prioridad):**
- **Rate-limit con store compartido (Upstash Redis o tabla Supabase)** — anotado en sesión 25: el limitador actual es en memoria/por-instancia (primera barrera). Pasar a un tope global solo si se ve abuso real o crece el tráfico. No urgente
- **Captura de gastos v2 — lo que QUEDA:** auto-match de ítems de la boleta vs lista de compra **+** boletas multi-ítem (van juntos: requieren que `parse-receipt` lea las líneas de la boleta + UI de aprobación tipo tabla). **Ya hechos en sesión 26:** badge de pendientes y vista de gastos generales (dentro de Finanzas). **Descartado por el usuario:** link de captura público para terceros
- ~~Comprimir fotos pesadas de proyectos~~ ✅ HECHO (sesión 29, `0a9d88b`): casa-carlos-alvarado 9 MB→677 KB, poroma-img 3,6 MB→628 KB, panaderia-san-bernardo 3 MB→820 KB
- Conteo de leads en `/admin/leads` trae todas las filas y cortaría en 1.000 (mismo límite Supabase de sesión 18); hoy no afecta, cambiar a `count` exacto cuando crezca
- Emojis de avisos condicionales del Paso 7 del simulador (⚠️ 🔋 ⚙️ 💡 ❓ ℹ️ 🔴 ⚡) → íconos SVG (requiere correr el wizard completo para verificar cada aviso)
- Debuggear y arreglar importación de costos como compras (`importCostsAsPurchases()`)
- Precio de kWh dinámico por distribuidora/tarifa (hoy usa $220 fijo cuando no hay monto en boleta; los meses con solo monto $ usan el precio real promedio del usuario si existe)
- Notificaciones por email cuando llega un lead nuevo o un proyecto cambia de estado
- Pipeline de ventas: métricas de conversión por etapa en el dashboard
- Inconsistencia comercial menor: kits pre-armados con batería (ej: `pfv-8.8kw-battery` $13.560.000) vs Escenario C dinámico (kit + N × $1.000.000) — difieren en $1M para la misma capacidad

---

## Objetivo del proyecto

Plataforma web de simulación solar fotovoltaica para Chile. Permite a clientes residenciales y empresas estimar el ahorro, la Planta Fotovoltaica (PFV) recomendada y el retorno de inversión de un sistema solar, en base a sus boletas reales y región geográfica.

El flujo termina con una solicitud de contacto que deriva el lead a un especialista para visita técnica.

**Visión de largo plazo (desde sesión 4):** evolucionar hacia una plataforma completa de gestión comercial y energética con backoffice de configuración, cotizador online y CRM de leads.

---

## Estado actual

**Sesión 7: Cotizador operativo, importación masiva de productos desde Excel/CSV, y flujo lead → cotización implementado. Falta ejecutar SQL en Supabase y agregar JWT_SECRET.**

El wizard de 7 pasos está completamente funcional. Incluye: lectura OCR de boletas (múltiples archivos + Excel), captura de leads por email, lógica de 3 escenarios de PFV (residencial) + dimensionamiento continuo (empresa), baterías modulares (dropdowns 1–10 residencial, 1–100 empresa), toggle base/futuro en resultados, gráfico de líneas mensual, exportación de informe PDF (residencial y empresa), interpolación estacional de meses faltantes, aviso de sobredimensionamiento (Regla 2).

La landing page está completamente construida con identidad visual de marca. El simulador usa la paleta de colores de Mercado Energy (azules) en lugar de verdes.

**Desarrollos sesión 17 (4 junio 2026) — Rediseño visual: coherencia y elegancia en landing + simulador:**

> ⚠️ Todos estos cambios están **sin commit** en el working tree. Verificados con `tsc --noEmit` (sin errores) y render local (rutas 200). Capturas reales hechas con Chrome headless (`--headless=new --screenshot`).

- **Reestructuración del home (`app/page.tsx`):** se acortó el home. Quitadas del home las secciones `AboutUs`, `Solutions`, `Projects`, `SimulatorCTA` y `FinalCTA`. El home quedó: Hero → HowItWorks → ValueProposition → Brands → ContactSection → Footer.
- **Páginas independientes nuevas:** `app/soluciones/page.tsx`, `app/proyectos/page.tsx`, `app/nosotros/page.tsx`, `app/contacto/page.tsx`. Cada una con banda de título centrada (gradiente) + el componente correspondiente + Footer.
- **Navbar compartido (`components/landing/Navbar.tsx`):** componente `'use client'` reutilizable con menú móvil (hamburguesa). Dos variantes: `transparent` (sobre el video del hero) y `solid` (blanco con blur, sticky, para páginas internas). Reemplazó los navs duplicados. Enlaces: Soluciones · Proyectos · Nosotros · Contacto · botón "Simulador". El HeroSection ahora usa `<Navbar variant="transparent" />`.
- **Componente `Reveal` (`components/landing/Reveal.tsx`):** `'use client'`, IntersectionObserver para fade-in + translateY al hacer scroll, con `delay` para escalonar. Respeta `prefers-reduced-motion`.
- **Set de íconos SVG (`components/landing/icons.tsx`):** íconos de línea estilo Lucide (stroke 1.5, currentColor) que reemplazaron emojis en todo el sitio. Incluye: Monitor, Ruler, Zap, BarChart, Scale, Battery, MapPin, Handshake, BadgeCheck, Sun, Snowflake, Wind, Headset, Target, Home, Building, Car, Mail, Pin.
- **Pase de elegancia (todas las secciones):** tipografía `tracking-tight` + tamaños mayores, tarjetas premium (`ring-1 ring-[#b0cedd]/30` + sombras suaves azuladas + elevación hover), animaciones `Reveal`, gradientes en hero y stats. Componentes tocados: `HeroSection` (gradientes en capas sobre el video, animación de entrada escalonada, badge "Energía solar inteligente" eliminado), `HowItWorks`, `ValueProposition`, `AboutUs` (fix imágenes `fill` con `relative` + `sizes`), `Projects` (fix `sizes`), `ContactSection` (íconos SVG).
- **Banner de marcas (`components/landing/Brands.tsx`):** reemplazó la lista de texto por un marquee con scroll infinito (CSS keyframes, pausa al hover, difuminado en bordes, respeta reduced-motion). Logos en `public/images/brands/`. Logos oficiales reales: LONGi, Jinko, Livoltek, SMA (campo `wordmark: true` = logo horizontal sin texto al lado). Resto (Huawei, Canadian Solar, Victron, Pylontech, Dyness) usan favicons (pendiente conseguir logos oficiales).
- **Sección Soluciones rediseñada por completo:** alineada al brochure (`202605_Brochure empresas.pdf`). 4 servicios reales: Energía Solar, **Energía Eólica** (nuevo), Climatización Eficiente, **Consultoría y Soporte** (nuevo). Tarjetas horizontales con badge de gradiente azul + barra de acento al hover + banner CTA oscuro. Header interno opcional vía prop `showHeader` (en `/soluciones` se pasa `false` para no duplicar el título de página).
- **Misión y Visión en `/nosotros`:** sección "Lo que nos mueve" con los textos del brochure (orden Misión/Visión corregido al convencional; en el brochure venían intercambiados).
- **Cifras actualizadas:** "16 regiones" → "**+25 localidades**" (Hero, AboutUs, subtítulo de Proyectos). "+200 proyectos" se mantiene. Tercer stat del hero "25 años vida útil garantizada" → "**100% soluciones a medida**" (se quitó el compromiso de garantía).
- **CTAs unificados:** "Simular mi ahorro" → "**Simula tu proyecto**" en hero, FinalCTA, net-billing y formulario simulador. Botón del Navbar → "**Simulador**". Banner Soluciones → "Simula tu sistema ideal".
- **Componentes con props opcionales para reuso:** `Solutions({ showHeader })`, `Projects({ showHeader })`, `ContactSection({ showEyebrow })` — permiten usarlos con header (home) o sin él (bajo el título de página).
- **Simulador alineado al estilo del sitio:** `SimulatorClient` — header pasó de banda azul plana a blanco con blur + sticky + "Simulador solar" en texto con gradiente. `StepCustomerType` — emojis 🏠🏢 → íconos SVG en badges azules + tarjetas premium. Fix coherencia de color: `StepSupply` (texto seleccionado verde → azul de marca), `BillOCRUpload` (spinner verde → azul). **Paso 7 (`StepResults`)**: tarjetas alineadas (`ring` + sombra suave), hero de ahorro refinado (número `text-4xl tracking-tight` + sombra), bloques CTA → negro de marca `#010101`, botón CTA con hover `#1d65c5` + sombra, sección auto eléctrico 🚗 → `IconCar`. **Pendiente:** emojis de avisos condicionales del Paso 7.

**Desarrollos sesión 32 (14 agosto 2026) — SIMULAR PARA UN CLIENTE DEL CRM + CREAR COTIZACIÓN DESDE LA SIMULACIÓN (sin commitear, SIN migración):**

Motivo: *"quiero que desde el back office yo pueda simular a un cliente ya registrado y que traiga los datos"* + *"si hago una simulación es porque quiero crear una cotización y entregarla de esa forma"*. Hasta ahora simulación y cotización estaban **desconectadas**: `createQuote()` nacía vacía y el kit recomendado no viajaba a ninguna parte, pese a que `quotes.installation_id` e `installations.simulation_data` ya existían sin usar.

- **Autocompletado de clientes en el campo de nombre (`components/simulator/ClientNameField.tsx`, `lib/simulator-prefill.ts`, `lib/db/clients.ts` → `getClientsForSimulator`):** el dato entra donde naturalmente se escribe. Escribes 2+ letras en **"Nombre completo"** (residencial) o **"Razón social / Nombre empresa"** (empresa) y aparecen los clientes que calzan por nombre, empresa o email; al elegir uno se cargan sus datos y los de su instalación (**si tiene varias, pregunta cuál**; si no tiene, usa solo los del cliente). Queda una línea "✓ {cliente} — datos cargados desde el CRM · desvincular". **Solo back-office** (la página pública no recibe la prop `clients`). El formulario guarda estado propio, así que se remonta con `key={contactKey}` al elegir cliente — sin eso los campos no se actualizaban. **Descartado un primer intento** (botón "Simular para un cliente registrado" colgado sobre el wizard, `ClientPicker.tsx`): al usuario no le gustó y se eliminó. **El consumo NO se prellena a propósito:** sale de las boletas reales, que es de donde nace la estacionalidad; `consumo_promedio_mensual_kwh` es un dato de referencia del CRM, no el promedio de 12 boletas.
- **Cliente y ficha creados al COTIZAR, no al simular:** si el nombre no corresponde a nadie del CRM, el cliente se crea recién al generar la cotización (`source: 'simulador'`) — simular no debe ensuciar el CRM, cotizar sí es un compromiso. **Regla que quedó explícita:** simulador **público** → lead (`/api/leads`, estado `new`); simulador del **back-office** → cliente (además la cotización exige `client_id`, un lead no puede sostenerla). **Dos anti-duplicados:** antes de crear el cliente se busca por **email** y luego por **nombre exacto** (por si escribió el nombre en vez de elegirlo de la lista); y antes de crear la instalación se busca entre las del cliente por **dirección** (o comuna+región) — sin esto, simular dos veces la misma casa dejaba instalaciones duplicadas. **Este segundo caso se detectó probando en el navegador**, no en revisión de código.
- **Crear cotización desde el escenario activo (`components/simulator/QuoteFromSimulation.tsx` + `createQuoteFromSimulation` en `app/admin/quotes/actions.ts`):** bloque bajo la tarjeta del kit (solo `adminMode`) con vista previa de los ítems y el total neto. Cotiza **el escenario que se está viendo** (A/B/C o empresa), sin preguntar de nuevo. **Ítems:** la planta siempre; la batería como línea aparte cuando el escenario la incluye (`systemCostCLP − kit.priceReferenceCLP`). Los precios del simulador son **netos** (el informe lo dice explícitamente), igual que `unit_price_clp`, así que la convención calza. Deja nota interna con el escenario, liga `installation_id` y archiva el resumen en `installations.simulation_data`. Si se simuló "en frío" (sin partir de una ficha), ofrece un selector de cliente **sin reiniciar el wizard**.
- **Decisión del usuario:** el kit queda como **precio único** por ahora (el rediseño del catálogo se pospuso); una cotización = un escenario (dos opciones = dos cotizaciones, porque el `QuoteEditor` suma todos los ítems en un total).
- **FIX — la simulación se perdía al cotizar (`QuoteFromSimulation.tsx`):** el botón hacía `router.push` al editor, y como el estado del wizard vive en memoria, volver obligaba a rehacer la simulación entera. **Ya no navega:** al crear, el bloque muestra `✓ COT-XXXX creada · escenario` con enlace *"Abrir cotización →"*, la simulación queda intacta y el botón pasa a *"Crear otra cotización con este escenario"* — así se puede cotizar A y luego C sin repetir nada. La acción devuelve `quoteNumber` además del id.
- **Doble confirmación del OCR eliminada (`BillOCRUpload.tsx` + `StepBills.tsx`):** el flujo pedía "Confirmar N meses" en una pantalla de revisión y después "Continuar con N meses" abajo — dos revisiones de la misma grilla. Ahora, al terminar la lectura, **los meses se vuelcan directo a la tabla de 12 meses** (donde igual se iban a corregir) y queda un solo botón. Se eliminaron la etapa `review`, su tabla y sus handlers. Resguardos: aviso *"Se cargaron N meses desde la boleta"* con **"Deshacer lectura"** (restaura la tabla previa), etiqueta **"boleta"** en cada mes que vino del OCR, y aviso ámbar si el OCR corrió en modo demo. **El usuario confirmó que no usaba la pantalla intermedia para descartar meses.**
- **Verificado en el navegador (2ª ronda):** autocompletado escribiendo "viv" → aparece David con email e instalación → al elegirlo se cargan todos sus datos (el remontaje con `key` era necesario) → se creó COT-2026-105 **sin salir del simulador**. Cotización de prueba borrada. **Pendiente de probar por el usuario: el volcado directo del OCR con una boleta real** (no había boleta a mano para subir; el cambio está verificado por compilación y lectura de código, no en ejecución).
- **Nota sobre datos:** la instalación de Danilo Canessa la reclasificó el usuario a `business` el 14 ago — por eso sus 13.890 kWh/mes **sí son coherentes** (consumo industrial), y queda descartada la alerta de "dato mal cargado" de más arriba. En la ficha de David quedaron región `metropolitana` y comuna `Pudahuel` (reales, aportados por el enriquecimiento automático); el amperaje y el consumo que se usaron en las pruebas **se borraron** por ser inventados.
- **Verificado end-to-end en Chrome con datos reales:** se eligió a David Vivanco → el wizard trajo sus datos y avisó que faltaban región y amperaje → se completó el wizard → el bloque mostró "Planta fotovoltaica 8.8 kW on-grid — 16 paneles · $6.014.118" (coincide exacto con el catálogo) → se creó **COT-2026-102** con subtotal neto $6.014.118, IVA $1.142.682, **total $7.156.800**, ligada a la instalación "Casa", con la simulación archivada. **La cotización de prueba y el resumen archivado se eliminaron después** (los datos de consumo eran inventados). `tsc`, `eslint` y `npm run build` limpios.

**Desarrollos sesión 32 (17 agosto 2026) — INFORME DE SIMULACIÓN: métricas y gráfico (sin commitear):**

Observaciones del usuario tras usar el simulador con un cliente real. Las tres se aplicaron **en el informe PDF y en la pantalla de resultados** para que digan lo mismo.

- **El "70% de cobertura solar" era un parámetro disfrazado de resultado.** `coveragePercent = autoconsumo ÷ consumo`, y sin batería el autoconsumo está topado por `dayConsumptionRatio`, que vale exactamente **0,70** → con cualquier planta grande el número se satura en 70% aunque el sistema genere el 400% del consumo. Imposible de explicar a un cliente. **Reemplazado por "Dejas de pagar X% de tu cuenta de luz anual"** (`annualBenefitCLP ÷ totalOriginalGridCostCLP`), más el nuevo KPI **"Gasto actual"** ($/año que paga hoy). Se agregaron `annualBillCLP` y `billSavingsPercent` a `FinancialSummary` (`lib/types.ts` + `lib/calculations.ts`); el dato ya existía como `totalOriginalGridCostCLP`. Ojo: con sistemas sobredimensionados llega a 100% (el beneficio supera la cuenta) — es correcto (la cuenta queda en cero) y el aviso de "Sistema sobredimensionado" explica el excedente.
- **Fuera el KPI de "Ahorro mensual".** Razón del usuario, correcta: en verano se acumulan excedentes y en invierno se gastan, así que el promedio mensual no ocurre ningún mes. Queda solo el anual.
- **Gráfico de balance energético rehecho** (`BalanceChart` en el informe y `StackedBalanceChart` en pantalla). Antes: barra = producción (autoconsumo + inyección) y la red como **línea punteada** → dos escalas distintas en el mismo gráfico. Ahora, **opción elegida por el usuario**: sobre el eje la barra es **tu consumo del mes** (autoconsumo verde + red gris) y **bajo el eje la inyección** (azul). Cada barra suma una magnitud real. El eje se reparte según el peso de cada lado con un piso de 25% abajo para que la inyección siempre se vea. Leyenda y nota explicativa nuevas; se corrigió el subtítulo "producción · en kWh" que quedaba desactualizado.
- **Verificado en el navegador** con la ficha de David: el gráfico renderiza con los tres colores en la disposición correcta y el hero muestra "Dejas de pagar". `tsc` limpio. Los 2 errores de lint que quedan (`StepResults` 834 y 939) son **previos**: caen fuera de todos los hunks del diff, verificado contra `git diff`.
- **Ajustes posteriores del usuario (18 ago):**
  - **Inyección: conserva su celeste `#2563eb` y se le agrega rayado.** (Primero se interpretó mal la instrucción "ponla en el mismo color" como "el mismo del autoconsumo" y se pasó a verde; el usuario aclaró que era **mantener el celeste que ya tenía**.) El rayado se dibuja con **rects horizontales** (helper `franjas()`), NO con `<pattern>` SVG, porque el informe se rasteriza con **html2canvas** y los patrones no renderizan de forma confiable ahí. Las leyendas de ambos gráficos ganaron variante rayada (`hatched` en `LegendItem` del informe; SVG inline en la de pantalla).
  - **Escenario destacado elegible.** Estado `featuredScenario` (null = el que calcula el motor). Bajo las pestañas hay un **botón grande de ancho completo, borde punteado azul y estrella**: "Destacar este escenario en el informe — pasa a ser el recomendado"; al aplicarlo se convierte en una barra azul de confirmación con "Volver al automático". `effectiveRecommended = featuredScenario ?? recommendedScenario` manda en los badges de las 3 pestañas, en la etiqueta de la tarjeta del kit y en el `recommendedScenario` que recibe el informe. Motivo del usuario: tras conversar con el cliente puede convenir vender otro escenario (verificado: al destacar C, su badge pasa a "Recomendado" y A pasa a "Kit mayor").
- **Nota operativa:** `npm run build` falla con `EPERM: unlink .next/...` mientras el dev server está corriendo (lock de OneDrive/Windows, ya documentado en sesión 31). No es error de código.
- **🔴 BUG ENCONTRADO Y CORREGIDO — `simulator.day_consumption_ratio` no hacía nada (18 ago):** el usuario lo cambió de 0,70 a **0,35** en `/admin/config` y la simulación no se movió. Había **tres eslabones cortados**: (1) `buildBaseInput` en `StepResults` no incluía `dayConsumptionRatio` entre los overrides que pasa al `SimulatorInput`; (2) `calcMonthlyBalance` en `lib/calculations.ts` usaba `SOLAR_DEFAULTS.dayConsumptionRatio` **hardcodeado** en vez del input; (3) la fracción nocturna era otra constante fija (0,30), así que conectar solo la diurna en 0,35 habría hecho **desaparecer el 35% del consumo** del modelo. **Arreglado:** el ratio se pasa por el input, `calcMonthlyBalance` lo recibe como parámetro y la **nocturna se deriva como `1 − diurna`** para que siempre sumen 1. También se corrigieron los dos textos "Perfil de consumo: 70%/30%" (pantalla e informe), que mostraban la constante y no el valor real. La descripción del parámetro en la BD decía **"(NO cambiar)"** — se reemplazó, porque ahora sí funciona.
- **Parámetro separado por tipo de cliente (decisión del usuario):** `simulator.day_consumption_ratio` pasó a ser **solo residencial** (hoy en **0,35**) y se creó `simulator.day_consumption_ratio_business` (**0,85** por defecto), porque en una empresa el consumo ocurre en horario de trabajo y el valor residencial la castigaba injustamente. `SimulatorConfig` ganó `dayConsumptionRatioBusiness`, `SOLAR_DEFAULTS` ganó `businessDayConsumptionRatio: 0.85`, y `buildBaseInput` elige según `state.customerCategory`. Los textos "Perfil …% diurno" de pantalla e informe ahora dicen además si es perfil **residencial** o **empresa**. Ambos parámetros son editables en `/admin/config` con descripciones que empiezan en "RESIDENCIAL:" / "EMPRESA:". **Verificado end-to-end** ejecutando el motor con la config real de la BD: mismo consumo (350 kWh/mes) y mismo kit 6,6 kW → residencial 1.464 kWh de autoconsumo y payback 6,2 años; empresa 3.576 kWh y payback 5,3 años.
- **Impacto medido** (kit 6,6 kW · 350 kWh/mes · RM), al pasar de 70/30 a 35/65: autoconsumo **2.940 → 1.464 kWh**, inyección **7.158 → 8.631 kWh**, ahorro anual **$1.434.180 → $1.272.480 (−11%)**, payback **5,5 → 6,2 años**. Baja poco en proporción porque el excedente que deja de autoconsumirse se inyecta y se paga al 50%. **Las simulaciones anteriores a este arreglo corrieron con 70% diurno**, que para residencial es optimista.
**SIMULACIONES GUARDADAS (18 ago) — construido, PENDIENTE CORRER `supabase/simulaciones.sql`:**

- **Migración `supabase/simulaciones.sql`** (idempotente): tablas **`simulations`** (una instalación puede tener muchas; guarda `fecha_simulacion` **con hora**, `fecha_boleta`, `numero_boleta`, dirección/comuna/región, el escenario destacado y sus cifras, `input_json` con el estado completo del wizard para reabrir, `quote_id` y `corrige_id`) y **`simulation_bills`** (las boletas subidas, archivadas en el bucket privado `receipts` bajo `boletas-luz/`). Migra lo que había en `installations.simulation_data` a la primera simulación de cada instalación, sin perder historial.
- **La boleta queda archivada en el CRM.** `/api/parse-bill` ahora **guarda el archivo** además de leerlo y devuelve `storagePath`; el wizard retiene esas rutas (`BillOCRUpload` → `StepBills` → `SimulatorClient` → `StepResults`) y al guardar se enlazan a la simulación. Motivo del usuario: tener datos, boletas, simulaciones, instalaciones y cotizaciones en un solo lugar y no en carpetas del computador. Si la subida falla, el OCR igual sigue.
- **OCR extendido:** `ExtractedBill` ganó `numeroBoleta` y `numeroCliente`, con instrucciones en el prompt (busca "N° Boleta", "Folio", "N° Documento", "N° Cliente", "Rol"). Antes no se extraían y sin ellos no se puede detectar una boleta repetida.
- **Botón "Guardar simulación"** (`SaveSimulation.tsx` + `app/admin/simulator/actions.ts`). **Guardar es explícito**, no automático al llegar a resultados, para que las pruebas exploratorias no ensucien el CRM. Si el cliente no existe se crea junto con su instalación (mismo anti-duplicados que la cotización: email → nombre; instalación por dirección → comuna+región); si existe, solo se agrega la simulación y se enriquece la ficha.
- **Detector de boleta repetida:** antes de guardar busca por **número de documento** y, si no hay, por **período dentro de la misma instalación**. Si encuentra, muestra un aviso ámbar con la fecha/hora y las cifras de la anterior, y ofrece **abrirla** o **guardar igual como versión nueva**. Nunca sobrescribe.
- **Pestaña "Simulaciones" en la ficha del cliente**, en el orden pedido: Información · Instalaciones · Actividades · Cotizaciones · **Simulaciones** · Proyectos. Lista cada simulación con fecha y hora, boleta de origen, instalación, kWp, ahorro y payback, con badges "Corregida"/"Cotizada" y **enlaces a las boletas archivadas** (URL firmada).
- **DECISIÓN del usuario:** corregir una simulación genera **una NUEVA con fecha y hora**, no sobrescribe.
- **PENDIENTE de esta función (no construido):** (1) **reabrir** una simulación guardada para editar el kit o corregir inputs — el `input_json` ya se guarda, falta la UI que lo cargue en el wizard; (2) al elegir un cliente que **ya tiene simulaciones**, preguntar si quiere ver/trabajar sobre una existente o partir de cero.
- **Verificado:** `tsc` limpio y `eslint` sin errores nuevos (los 2 de `StepResults` son previos). Migración **YA CORRIDA** por el usuario (el error "Could not find table 'simulations' in the schema cache" que vio era el **caché de PostgREST** desactualizado justo tras crear las tablas; se resuelve solo o con "Reload schema cache" en Settings → API).

**🔴 BUG DEL INFORME PDF + envío por correo (18 ago, corregidos):**

- **El PDF descargado no correspondía al escenario en pantalla.** Reportado por el usuario: simuló 6 kW, abrió el informe, cambió a 8 kW —la pantalla mostraba 8 kW correctamente— y el PDF descargado seguía siendo el de 6 kW. **Causa:** `PDFDownloadButton` guarda el PDF en `pdfCache` (un `useRef`) para no regenerarlo entre la descarga y el envío, pero **ese caché nunca se invalidaba**. **Arreglado:** se calcula una `firmaInforme` con el kWp, costo y batería de cada escenario más el escenario recomendado; cuando cambia, un `useEffect` vacía el caché y el PDF se regenera.
- **El informe se enviaba al cliente con solo abrir la vista previa.** `useEffect(() => { if (isOpen) sendEmail(); }, [isOpen])` — bastaba mirar el informe para que al cliente le llegara esa versión, y con el bug del caché podía irle una versión que ya no correspondía (a **Gonzalo Giacaman le llegó el informe de 6 kW** por este camino). **Cambiado a envío explícito:** botón **"✉ Enviar al cliente"** en la cabecera del modal, que pasa a "✓ Enviado al cliente"; si después cambia el contenido del informe, la firma se recalcula y **se habilita reenviar** la versión corregida. La vista previa ya no envía nada.

**🔴 HALLAZGOS EN EL CATÁLOGO DE KITS (sesión 32, 14 ago 2026 — NADA MODIFICADO, el usuario está decidiendo el enfoque):**

- **BUG DE PRECIO, afecta cotizaciones reales:** los kits **pfv-11kw ($13.200.000)** y **pfv-13.9kw ($16.680.000)** siguen en el **$1.200.000/kWp de la carga inicial**, mientras el resto se actualizó con una curva realista que baja de $2.042.017/kWp (1,1 kW) a **$631.059/kWp (10 kW)**. Resultado: del kit de 10 kW al de 11 kW **el precio se duplica por 1 kW más**. Si una simulación cae en 11 kW o más, la cotización sale al doble.
- **Desalineo panel 550 W vs 650 W:** `config_parameters` tiene `simulator.panel_wattage_wp = 650` y `simulator.panel_area_m2 = 2,7`, pero **esos valores solo se usan en `buildBusinessKit` (empresas)**. Los kits residenciales de la BD están armados con paneles de **550 W** (2 paneles = 1,1 kW) y la superficie que ve el cliente sale de `requiredSurfaceM2()` en `lib/constants.ts`, que **hardcodea las dimensiones del panel de 550 W** (2,278 × 1,134 m + 2 cm por lado = 2,721 m²/panel) e **ignora la config por completo**.
- **Causa de fondo:** el kit guarda `sizekWp` y `panelCount` como datos independientes — son la misma información dos veces, y se contradicen en cuanto cambia el panel.
- **Propuesta entregada al usuario (pendiente de decisión):** (1) un **"panel activo" configurable** (modelo, Wp, alto, ancho, margen, precio) como única fuente de verdad; (2) **el kit se define por cantidad de paneles** y el kWp/superficie se derivan → cambiar de panel actualiza el catálogo solo (con 700 W la escalera sería 2/4/6/8/10/12/15/18/21 paneles = 1,4 a 14,7 kWp); (3) **catálogo de inversores** (hoy el kit no guarda inversor en ninguna parte) con selección por **ratio DC/AC** y filtro mono/trifásico según el empalme; (4) **precio compuesto** (paneles + inversor + estructura + batería + mano de obra + margen) en vez de precio fijo por kit. **Datos que faltan del usuario:** modelo y medidas reales del panel de 700 W, catálogo de inversores con potencias y fases, y el ratio DC/AC que usa.
- **Corrección de un diagnóstico previo:** el `installationNotes` con los m² viejos NO se muestra en pantalla — los kits vienen de la BD (`products`) y `rowToKit` en `lib/db/catalog.ts` no mapea ese campo; el texto solo existe en el fallback de `constants.ts`.

**Desarrollos sesión 32 (13 agosto 2026) — REDISEÑO DEL SISTEMA DE FACTURAS ESTILO ERP (sin commitear, requiere migración):**

Motivo del usuario: *"el sistema de facturas es muy engorroso"* + *"las facturas ya no quedarán asociadas a un proyecto, porque no siempre corresponden a un proyecto ni lo que se compra son suministros, como lo hacen los otros ERP"*. Diagnóstico: las compras entraban por **3 puertas distintas** con reglas distintas, la clasificación contable se pedía al final o nunca, no había anti-duplicados (así se coló el Sodimac duplicado de la sesión 30), ventas y compras vivían en módulos separados y la conciliación de ventas solo comparaba **totales** (decía que no cuadraba, no *cuál* factura faltaba).

- **Migración única `supabase/facturas_v2.sql`** (idempotente, con bloque `DO` que no aborta si hay duplicados + consulta final que los lista): tabla `purchase_accounts`, columnas `account_id`/`origen`/`xml_path`/`detalle_json` en `expense_captures`, backfill de la clasificación existente, índice único anti-duplicados, campos de cobranza en `sales_invoices`, tabla `sales_invoice_payments`, tabla `sii_rcv_ventas_detalle`, claves `cobranza.email`/`cobranza.activa` en `config_parameters`.
- **Ingreso por XML del DTE (`lib/dte.ts`, dep. nueva `fast-xml-parser`):** arrastras uno o varios XML → lee RUT, folio, fecha, neto/exento, IVA, total y las líneas de detalle **sin OCR**. Soporta el sobre `EnvioDTE`/`EnvioBOLETA` con varios documentos y el DTE suelto. Normaliza el folio sin ceros a la izquierda (el XML trae `0004521`, el RCV `4521` → si no, la conciliación no cruzaba). Detecta si el emisor somos nosotros → avisa que es una venta. **Probado con un sobre de 2 documentos** (factura + nota de crédito).
- **Plan de cuentas editable (`lib/db/accounts.ts` + `purchase_accounts`):** 15 cuentas iniciales en 3 grupos que son lo único que el balance mira — `costo_giro` → Costo de ventas, `gasto_admin` → Gastos de administración, `activo_fijo` → Activos (no es gasto). **Memoria por proveedor:** la segunda factura de un proveedor viene ya clasificada con la cuenta que usó la anterior. Clasificación en **un clic desde el listado** (`<select>` inline, sin abrir nada).
- **El proyecto dejó de pedirse al ingresar.** Pasa a ser **centro de costo opcional**: se vincula después desde la ficha del proyecto (`components/admin/LinkInvoicesPanel.tsx` + acciones `linkInvoicesToProject`/`unlinkInvoiceFromProject`/`getUnlinkedInvoices`), y eso crea la compra espejo en la cuenta corriente. Los proyectos conservan margen y cuenta corriente.
- **Módulo único `/admin/facturas`** con pestañas **Compras · Ventas · Cobranza · Conciliación SII**. `/admin/facturas-venta` y `/admin/conciliacion` **redirigen** (enlaces guardados siguen sirviendo). En el menú: **📄 Facturas** (badge = sin clasificar) y **🧾 Capturar boleta** (`/admin/gastos`, el flujo del celular, badge = pendientes). Se eliminó el botón "+ Gasto general" (su función quedó en el ingreso manual de Facturas) → de 3 puertas a 2.
- **Estado de pago + cobranza (`lib/cobranza.ts`, `/api/cron/cobranza`):** compromiso por condición (contado/15/30/60/90/manual), **pagos parciales** con % pagado y barra de progreso; si la factura tiene proyecto el pago entra **también** a su cuenta corriente (enlazado por `project_payment_id`, sin doble conteo). Correo **consolidado** con el azul de marca: 3 días antes, el día del vencimiento y cada 7 días mientras quede saldo. El escalón se guarda en la factura (`cobranza_nivel` + `cobranza_ultimo_envio`) **en vez de depender de que el cron corra todos los días** → si se salta un día el aviso sale igual al siguiente. Segundo cron en `vercel.json` (12:30 UTC) + respaldo `.github/workflows/cron-cobranza.yml`. **Verificado con 15 casos** (incluido el cron saltado, la factura abonada al 40% y la pausada).
- **Conciliación de ventas documento por documento:** el parser ya leía el CSV de **detalle** pero solo lo agregaba; ahora además guarda cada documento en `sii_rcv_ventas_detalle` y se cruza por folio contra `sales_invoices` con el mismo semáforo 🟢🔴🟠🟡. **Veredicto del mes** arriba de todo: *"✅ Todo cuadra"* o la lista exacta de problemas. **Fixes de paso:** las compras se cruzan contra **todas** las aprobadas (antes solo `tipo='factura'`, y eso dejaba fuera las notas de crédito), el folio se compara normalizado, y las notas de crédito de la app restan el IVA como en el RCV.
- **Balance y Finanzas alimentados por la clasificación:** el balance muestra **Compras por cuenta** con los 3 grupos y el detalle por cuenta, más un aviso si queda algo sin clasificar; el activo fijo ya no sale del flag `activo_fijo` sino del grupo de la cuenta. El desglose de Finanzas agrupa por cuenta (con respaldo al campo legado `categoria`).
- **HALLAZGO — 13 facturas duplicadas en producción:** al correr la migración, el índice anti-duplicados no se pudo crear porque los datos ya traían **8 grupos repetidos (21 filas donde debían ser 8)**: Universidad de Chile folio 1294599 ×4, Sodimac ×3 y ×2, Entel ×3, Jumpseller ×3, Max Service ×2, Voltingeniería ×2, Banco de Chile ×2. **Causa raíz encontrada:** `getConciliacion` busca las facturas de la app **dentro del mes** (`fecha` entre desde/hasta), así que una registrada con `fecha` nula o fuera del período aparecía siempre como "falta en app" y `registrarTodasGenerales` la reinsertaba en cada corrida. **Arreglado en código:** ahora se contrastan contra TODA la tabla antes de insertar (y se informa cuántas se omitieron), y el alta individual valida duplicado. **Limpieza — YA EJECUTADA y verificada (0 duplicados):** dos archivos, `supabase/facturas_v2_duplicados.sql` (solo revisa, seguro de correr entero) y `supabase/facturas_v2_duplicados_aplicar.sql` (borra 13 copias dejando 8, + crea el índice, + verifica). Se confirmó fila por fila que los montos eran idénticos dentro de cada grupo, y los `created_at` mostraron 5 corridas del "registrar todas" entre las 18:26 y 18:31 del 1 jul. **Impacto:** el F29 y el costo total del balance NO se vieron afectados (leen el RCV del SII); sí se infló el P&L de caja de Finanzas y el desglose por cuenta, que ahora quedaron correctos.
- **Lecciones del editor SQL de Supabase** (para futuras migraciones): (1) `config_parameters.value` es **JSONB** → los textos van como `to_jsonb('…'::text)`, no como literal suelto; (2) **no sirven las tablas auxiliares entre sentencias** de un mismo script — ni `TEMP` (el pool de conexiones las pierde) ni normales (el editor planifica todo el script antes de ejecutar la primera sentencia) → lo que dependa de un paso previo debe ir en **una sola sentencia con CTEs**.
- **Dato a corregir detectado de paso:** la factura de la Universidad de Chile (folio 1294599, $39.960) tiene `neto 0` e `iva 0` — probablemente exenta mal cargada. Como el desglose por cuenta usa el neto, aparece en $0. No afecta al F29. Corregible desde la pestaña Compras.
- **BUG ENCONTRADO Y CORREGIDO EN LA VERIFICACIÓN POR CHROME (`lib/db/sii.ts`):** la conciliación **derivaba el IVA del total** (÷1,19) en vez de usar el IVA declarado del documento, así que en las facturas **exentas** inventaba crédito. Se detectó con la factura de la Universidad de Chile (total $39.960, IVA real $0): la conciliación le asignaba $6.380 y el crédito de la app no calzaba con la pestaña Compras ($541.057 vs $534.677). `ivaFromCapture` ahora usa el `iva` guardado cuando existe y solo lo deriva si falta; se agregó `iva` al `select`. Verificado en la UI: ambas vistas marcan $534.677.
- **Verificado end-to-end en la UI (Chrome, sesión real de Danilo, `localhost:3000`):** el módulo carga; junio muestra **8 documentos · neto $2.814.093 · IVA crédito $534.677** (sin los duplicados); la **clasificación en un clic persiste** (Banco de Chile → Comisiones bancarias, confirmado tras recargar); el **veredicto** de la conciliación funciona y avisa correctamente que junio no tiene RCV cargado; **Cobranza** lista la factura 21 de Sociedad de Inversiones Aleol SpA ($6.553.121, 0% pagado, sin compromiso) con el panel de compromiso + registro de pago operativo.
- **PENDIENTE DEL USUARIO (datos, no código):** (1) **reclasificar las facturas de junio** — el backfill las dejó todas en "Materiales y equipos" y varias no lo son (Entel → Servicios básicos, Jumpseller → Oficina, Voltingeniería → Subcontratos, etc.); (2) **corregir el neto de la factura de la Universidad de Chile** (folio 1294599: total $39.960 con neto e IVA en 0 → si es exenta, neto $39.960 e IVA $0); (3) **cargar el compromiso de pago de la factura de Aleol**; (4) el badge de origen dice "OCR" en las facturas que en realidad vinieron del RCV (cosmético: `origen` quedó en su valor por defecto 'foto' en el backfill).
- **Verificado:** `tsc --noEmit` limpio, `eslint` limpio, `npm run build` OK (53 páginas). **Migración `facturas_v2.sql` YA CORRIDA en Supabase**, duplicados limpiados e índice anti-duplicados creado. **Nada commiteado ni desplegado.**

**Desarrollos sesión 31 (8-14 julio 2026) — REDISEÑO DEL SIMULADOR + informe con logo + nuevo proyecto (TODO DESPLEGADO):** Commits `46c2cec`, `feb123e`, `8fa6d0d` pusheados a `main`. **Al pushear se subió también el módulo F29 de la sesión 30 que estaba sin pushear** → F29 ahora en producción. **Sin migraciones nuevas** (solo motor/UI). Verificado end-to-end por CDP en el simulador (público y `/admin/simulator` con sesión de Danilo).

- **Motor — consumo real por mes (`46c2cec`):** `SimulatorInput.monthlyConsumptionByMonth`; `runSimulation` usa el consumo real de cada boleta (+ estimación estacional de los meses faltantes) en vez del promedio → la línea de consumo ya no es plana y mejoran cobertura/ahorro/payback mes a mes. Con PFV existente base "total" descuenta la producción de la planta existente mes a mes. `StepResults` arma el mapa por mes (base y con equipos proyectados).
- **Flujo más corto:** se eliminó el paso **"Revisión"** (`bill-review`) → wizard de 7 a **6 pasos** (`StepBillReview.tsx` quedó sin uso); se quitó la solicitud de **tarifa residencial** (BT1 por defecto, `StepSupply`); se eliminó la sección de **análisis tarifario** en boletas (`StepBills`), que además tenía el bug de validación del monto por `step=1000` (el caso de David Vivanco daba "valores entre 120.000 y 121.000").
- **Resultados:** el hero muestra **ahorro ANUAL** (antes mensual, que confundía). Escenario **C** rediseñado (se mantienen A/B/C): elige la **planta** (recomendada/económica), **selector de kW en modo interno** (`adminMode`, override de la planta principal; la "más económica" pasa a ser el **escalón de catálogo inmediatamente inferior**, o se oculta en el mínimo — helpers `closestNoBatteryKit` / `nextSmallerNoBatteryKit`), **controles segmentados** tipo iOS para módulos/reserva, y **opción 0% de reserva**. Nuevos gráficos **"Generación vs consumo mensual"** (columnas ámbar + línea de consumo, con los kW) y **"Balance energético mensual"** (barras apiladas autoconsumo+inyección + línea de red), con la tabla numérica **colapsable**. **Superficie necesaria** calculada con las dimensiones reales del panel (2,278 × 1,134 m, 550 W) + **2 cm por lado** (`requiredSurfaceM2` en `constants.ts`), en la tarjeta, el lead y el informe. Copy **"Con equipos nuevos" → "Con equipos proyectados"**.
- **Informe PDF (`SimulationReportHtml`, `46c2cec` + ajustes):** **logo de marca** (`mercadoenergy-blanco.png`) en la cabecera, que pasó de **negro a azul/navy** (degradado); se quitó el texto azul superior "PFV máxima (sin batería)" y el "Simulador Solar · Chile"; incorpora los **dos gráficos nuevos** con los kW en el título. Ojo: al abrir "Mostrar informe" se dispara el envío del PDF por correo al cliente (por eso se probó con cuidado).
- **Proyectos (web, `feb123e`):** nuevo proyecto **"Planta fotovoltaica residencial on-grid"** — PFV 8 kW on-grid en **Las Condes** con foto comprimida (`proyecto-las-condes-8kw.jpg`, 960×1280, 176 KB) + marcador en el mapa de Chile.
- **Superficie / 0% reserva / copy (`8fa6d0d`):** los tres ajustes finales del simulador (ver arriba).
- **Nota operativa:** en Windows/OneDrive el `npm run build` a veces falla con `EPERM: unlink .next/...` (lock de archivo); se resuelve con `taskkill //F //IM node.exe` + `rm -rf .next` + rebuild.

**Desarrollos sesión 30 (21-24 junio 2026) — MÓDULO TRIBUTARIO F29 + balance anual (DESPLEGADO en sesión 31; 8 migraciones ya corridas):**

Contribuyente: **BIZNEXUS GROUP SPA, RUT 77.958.683-9**, Régimen **Pro PyME 14D N°3**. Archivos del contador en `OneDrive/Documentos/01_BIZNEXUS/Facturas/` (carpetas `2026/2026MM/` con RCV CSV + certificados F29; `2025 - final/` con el balance de 8 columnas de referencia).

- **Validación previa del P&L de caja (`1876a13` + 2 fixes de datos en Supabase):** se reprodujo el P&L de caja contra datos reales. Se corrigió: comisión **Transbank $99.151** estaba como gasto de proyecto huérfano → se pasó a **gasto general categoría "Comisiones"**; **duplicado Sodimac $50.897** eliminado. Mayo caja quedó −$3.241.390. Commit: al **aprobar un gasto sin proyecto** ahora se elige categoría (antes caía en "Sin categoría") + categoría "Comisiones" agregada a `GENERAL_EXPENSE_CATEGORIES`.
- **Fase A — Facturas de venta (`5bd571b`, migr. `sales_invoices.sql`):** `/admin/facturas-venta` — registrar factura de venta (débito IVA) a mano, prellenada desde proyecto, o subiendo el PDF del SII con OCR (`/api/parse-receipt`). Tabla `sales_invoices` (tipo/folio/fecha/neto/iva/total, estado emitida/anulada, documento en bucket `receipts/ventas/`).
- **Fase B — Planilla F29 mensual (`6d2090d`, migr. `f29_periods.sql`):** pestaña "F29 (IVA)" en `/admin/finanzas` junto a "Caja". Renglones con código del SII. Campos manuales por mes en `f29_periods` (remanente 504, PPM 563/115/062, retención 151, reajustes 92/93). **OJO: luego (Conciliación) el crédito/débito pasaron a salir del RCV, no de project_purchases.**
- **Fase C — Ciclo anticipo→factura (`2df6e5e`, migr. `anticipo_factura_cycle.sql`):** `project_purchases` ganó `settles_anticipo_id` + `absorbs_anticipo`. Al registrar una factura se indica si salda un anticipo y si **lo absorbe** (el monto ya lo incluye → no se cuenta dos veces en caja) o es adicional. F29: anticipos no dan crédito; la factura da el crédito completo en su mes.
- **Conciliación SII (`6ae247d`, `5a53bb3`, migr. `sii_rcv.sql`):** `/admin/conciliacion` — sube los CSV `RCV_COMPRA`/`RCV_VENTA` del SII (parser separador `;`, 3 formatos: compras detalle, ventas resumen, ventas detalle). Cruza por **RUT+folio** contra la app (gastos + ventas) con semáforo: 🟢 calza / 🔴 falta en app / 🟠 no está en SII (crédito que el SII pudo omitir) / 🟡 monto distinto. **El F29 ahora lee crédito/débito del RCV** (cuadra exacto con el SII); respaldo a la app si no se importó.
- **Registrar gasto general + activo fijo (`6acd8ad`, migr. `gasto_activo_fijo.sql`):** desde la conciliación, las facturas 🔴 se registran como **gasto general** en un clic, pre-llenadas del RCV (sin tipear), con **categoría** + casilla **activo fijo** + imagen opcional. "Registrar todas las que faltan" en bloque. Activo fijo se descuenta de costos y va a Activos (1.1.05) en el balance.
- **Verificación del remanente + F29 oficial + fix NC (`c7972bf`, migr. `f29_oficial.sql`):** **FIX:** las notas de crédito recibidas (tipo 61) en el RCV de compras ahora RESTAN (antes sumaban — enero pasó de $157.998 a $142.578 = código 511 exacto). Tabla `f29_oficial` guarda los códigos del certificado de cada mes. **Verificación encadenada:** si el 504 declarado ≠ el 77 del mes previo (tolerancia de reajuste), el F29 muestra **alarma roja** — el SII a veces no arrastra el remanente. **Flagueó marzo 2026** ($7.006 que febrero, que pagó IVA, no dejó → revisar con contador).
- **Fase D — Balance anual / pre-balance (`c426cf7`, `42708fc`, migr. `balance_anual.sql`):** `/admin/balance` — estado de resultado (ingresos − costos − honorarios desde el RCV), IVA/PPM acumulados, **cuadratura** (Activo = Pasivo + Patrimonio, caja como residual), detalle por mes, **registro de honorarios (BHE)**. Saldos de apertura (`balance_config`: capital/aportes/pérdida acumulada) **editables y marcados "por confirmar con contador"** — no se dieron por buenos a ciegas (el usuario dudaba de aportes $2.370.803 y pérdida acum $3.016.500 calculados por una sesión previa; capital $1.000.000 sí confirmado).
- **Export a Excel (`a7399bd`, dep nueva `exceljs`):** botón en el balance → `/api/admin/balance/export` genera `.xlsx` (estado de resultado + cuadratura + detalle mensual + honorarios) para el contador.
- **Datos 2026 cargados en Supabase (punto de partida):** RCV ene–may (compras+ventas) importado y corregido (NC restan); F29 oficial ene–may cargado (certificados). Pre-balance 2026 ene–may: ingresos $2.184.005 · costos $2.692.361 · resultado del giro −$508.356 · IVA débito $414.961 · crédito $511.550. Junio aún no declarado (sin RCV).
- **Decisiones del usuario:** ventas con **factura** (emite); anticipos **solo a proveedores**; el F29 se alimenta del **RCV del SII**, no de costos de proyecto; la conciliación es **bidireccional** (también detecta crédito que el SII omite y remanente no arrastrado). Ver memoria [[f29-reconciliacion-real]].

**Desarrollos sesión 28 (17 junio 2026) — "Atención a" + RUT en cotización (desplegado) + simulador con PFV existente (en revisión):**

- **"Atención a" en clientes + RUT/atención en el PDF de cotización (commit `d47e8e1`, migración `supabase/cliente_atencion_rut_cotizacion.sql` — ya ejecutada; verificado por el usuario):** `clients.atencion_a` (contacto de la empresa que solicitó la cotización) en el modal de nuevo cliente y en la ficha (lectura/edición); al convertir un lead de empresa se autocompleta con el `contact_name` del lead. En `quotes` se snapshotean `client_rut` y `client_atencion` al crear la cotización (igual que nombre/email/teléfono), editables en el `QuoteEditor`. El **PDF** muestra bajo "Cotización para": nombre → **RUT** → **"Atención: [persona]"** → email/teléfono (decisión del usuario: empresa + RUT + atención). Archivos: `lib/types.ts`, `app/admin/clients/actions.ts`, `components/admin/ClientsManager.tsx`, `ClientDetail.tsx`, `app/admin/quotes/actions.ts`, `QuoteEditor.tsx`, `lib/pdf/QuotePDF.tsx`.
- **Simulador — lógica de PFV existente (IMPLEMENTADO, SIN COMMITEAR, en revisión del usuario; sin migración):** antes el wizard capturaba "ya tengo paneles" + kWp pero el **motor lo ignoraba**. Ahora:
  - **Pregunta de base de consumo** (`StepBills`, solo si `hasExistingSolar`): ¿el consumo ingresado es el de la **boleta de la compañía** (importación de red) o el **consumo total** (red + lo que produce su PFV)? Se guarda en `consumptionProfile.consumptionBasis` (`'grid' | 'total'`).
  - **Saldo de empalme** (`StepResults`): `headroom = empalme − PFV existente`. La planta nueva se dimensiona contra ese saldo y contra el **consumo residual** (base "total" → se descuenta la producción estimada de la PFV existente = kWp × producción regional ÷ 12; base "grid" → el consumo ingresado tal cual). Reutiliza el motor intacto: solo se ajustan `empalmeMaxKW`→saldo y `monthlyConsumptionKWh`→residual en `buildBaseInput`.
  - **Bifurcación:** saldo **< 1 kWp** (`MIN_HEADROOM_KWP`) → **"a tope"** → tarjeta de **revisión/mantención** + CTA "Quiero que me contacten" (lead con `maintenanceRequest: true`, simulación en cero para no romper `/api/leads`). Con saldo → resultados normales + banner "Propuesta para complementar tu PFV existente (~X kW disponibles)".
  - Aplica a **residencial y empresa**. **Verificado en la UI por CDP:** amp 10 + 3 kWp → mantención; amp 40 + 3 kWp → complemento "~5.8 kW". `tsc` y build limpios.

**Desarrollos sesión 27 (16 junio 2026) — Correo diario de licitaciones + preview de boletas en gastos + extrapolación estacional del consumo (commits `d244580`, `f77608d`, `1ca96d7`; sin migraciones):**

- **Correo diario de licitaciones / heartbeat (commit `d244580`, `lib/mercadopublico.ts`):** el cron ahora envía un correo **todos los días**, no solo cuando hay nuevas. Si hay licitaciones nuevas → el correo de siempre con el detalle. Si no → un correo *"Sin licitaciones nuevas hoy"* que confirma que la sincronización corrió (muestra fecha + cuántas publicaciones revisó). Así el usuario sabe que el sistema sigue vivo: **si un día no llega correo, esa es la señal de falla.** Se extrajo `getActiveRecipients()` (reusado) y se agregó `notifyNoNewTenders()`. El disparador de prueba ahora acepta **`?test=heartbeat`** para forzar el correo de "sin novedades" (admin-only); `?test=1` sigue enviando la muestra de nuevas. La lógica de detección y el horario del cron (08:00 Chile) no cambiaron.
- **Preview de PDF + lightbox en la revisión de gastos (commit `f77608d`, `components/admin/GastosManager.tsx`):** la revisión solo mostraba la boleta con `<img>`, que no renderiza PDFs (los archivos pueden subirse en PDF). Ahora: PDFs se muestran incrustados en `<iframe>` (modal) y con ícono 📄 en la tarjeta; enlace "abrir en pestaña nueva" para imagen y PDF; y un botón **"⛶ Ampliar"** que abre un lightbox a pantalla completa — con zoom (clic) en imágenes y visor nativo en PDF, cierre con × / clic fuera / Esc. Detección por extensión del `image_path`. Sin cambios de backend (el `signedUrl` sirve para ambos).
- **Extrapolación estacional del consumo residencial (commit `1ca96d7`):** reemplaza el relleno de meses faltantes por **promedio de vecinos** por una **extrapolación estacional** basada en el perfil nacional BT1 (modelo del usuario en `modelo-estacionalidad.md`). Coeficientes relativos (media = 1, peak invierno jul/ago, valle mar/dic) en `SEASONAL_COEFFICIENTS` (`lib/constants.ts`). Función pura `extrapolateSeasonalKWh()` (`lib/consumption.ts`): `mediaAnual = promedio(Cₘ / coef[m])` sobre los meses conocidos, y cada faltante = `round(mediaAnual × coef[mes])`. **Solo aplica a residencial y funciona desde 1 mes** (antes el relleno requería ≥2); **empresa mantiene el promedio de vecinos** (`buildProfile` ramifica con `isBusinessCustomer`, pasado desde `SimulatorClient`). **kWh o $ funciona igual:** la conversión $→kWh ocurre antes, la estacionalidad opera sobre kWh. Solo cambia el relleno de faltantes — `averageMonthlyKWh` (lo que usa el motor) y todo el cálculo aguas abajo intactos; los meses ingresados se conservan exactos y los faltantes quedan `source: 'interpolated'`. Verificado con el ejemplo del modelo (abril=390 → media 408 · julio 466 · dic 370 · total ≈4.890 · peak julio).
- **Coherencia del Paso de revisión con la estacionalidad (commit `9e64c54`, `StepBills.tsx` + `StepBillReview.tsx`):** al rellenar **siempre** los 12 meses en residencial, el Paso de revisión mostraba stats y copy desalineados. Detectado al **verificar en la UI real** (Chrome headless por CDP, wizard residencial completo con 1 mes) y corregido: (1) `peakMonthKWh`/`minMonthKWh` ahora se calculan sobre los **12 meses** (reales + estimados), no solo reales — son **display-only**, el motor no los usa, así que la simulación no cambia (antes "Mes más alto/bajo" daba 390/390 con 1 mes; ahora 466/370); (2) el contador **"Meses ingresados"** usa los meses con dato real (`N/12`), no `bills.length` (antes mostraba "12/12"); (3) el aviso ámbar roto ("Tienes 0 mes sin datos / promedio plano") se reemplazó por una **nota informativa azul** "Estimamos N meses…"; el ámbar solo aparece si quedan meses sin dato **ni** estimación (caso borde empresa); (4) en el gráfico, el mes de mayor consumo se resalta en **azul aunque sea estimado** (julio), para que la leyenda "Mes de mayor consumo" no quede huérfana. Re-verificado en la UI: alto 466 · bajo 370 · 1/12 · nota azul · julio azul, abril verde (real).
- **Incidente del cron + respaldo por GitHub Actions + hardening del heartbeat (commit `cdf14a9`):** el 16 jun el correo diario **no llegó en la mañana**. Diagnóstico: el código/pipeline estaba **sano** (corrida real local: `revisadas 1608, calzaron 5, nuevas 5, emailEnviado true` — había 5 licitaciones nuevas sin registrar) → la falla fue que **el cron de Vercel no se disparó**. Causa de fondo: **el proyecto está en plan Hobby**, donde el cron es "best-effort" con **ventana flexible de 1 h** y se puede saltar (lo confirma la propia UI de Vercel → Settings → Cron Jobs). Acciones:
  - **Respaldo `.github/workflows/cron-licitaciones.yml`:** GitHub Action que cada día a las **12:00 UTC** (08:00 Chile, igual que `vercel.json`) hace `curl` a `https://www.mercadoenergy.cl/api/cron/tenders` con `Authorization: Bearer ${{ secrets.CRON_SECRET }}`. Independiente de Vercel; el dedup del servidor evita duplicados si ambos corren. Falla **roja** en Actions si el endpoint no devuelve 200 (señal extra). Tiene `workflow_dispatch` para disparo manual. **Verificado por el usuario: "Run workflow" verde + correo recibido.**
  - **`CRON_SECRET` ROTADO (16 jun):** el valor antiguo en Vercel estaba marcado **"Sensitive"** → no se podía leer/copiar. Se generó uno **nuevo** y se puso idéntico en **Vercel (Production, requirió redeploy)** y en el **secreto de repo de GitHub** (`Settings → Secrets and variables → Actions`, nombre `CRON_SECRET`). El `.env.local` tiene otro valor distinto (solo pruebas locales). El valor viejo quedó invalidado.
  - **Hueco de keywords tapado (`lib/mercadopublico.ts`):** si `tender_keywords` falla o vuelve vacía, `syncTenders` ahora **igual envía un heartbeat** (con aviso ámbar destacado) en vez de retornar sin correo → "no llega correo" sigue significando "el cron no corrió", no "corrió pero falló en silencio". Además, si la API de Mercado Público no respondió en ninguna fecha, el heartbeat avisa que el "0 publicaciones" es por caída, no por ausencia de nuevas. `notifyNoNewTenders()` ahora acepta un `warning` opcional.
- **Pendientes del usuario resueltos (confirmados 15 jun):** PWA reinstalada desde el dominio nuevo y funcionando; URLs de redes sociales ingresadas en `/admin/config` (íconos visibles en el footer).

**Desarrollos sesión 26 (12 junio 2026) — v2 de gastos: módulo de Finanzas (P&L) + gastos generales con categoría + badge (commits `33ab4b6`, `5828c67` + migración `supabase/finanzas_gastos_generales.sql`):**

- **Badge de gastos pendientes (commit `33ab4b6`):** contador junto a "Gastos" en el sidebar. `app/admin/layout.tsx` llama `countPendingExpenses()` y lo pasa por `AdminShell` → `AdminSidebar` (prop `pendingExpenses` + `badge` en `NavItem`).
- **Módulo de Finanzas (`/admin/finanzas`, commit `5828c67`):** Estado de Resultados en **BASE CAJA**, por mes: **Ventas (cobrado) − Gastos de proyectos − Gastos generales = Resultado**. Decisiones del usuario: ventas = **pagos recibidos** (`project_payments`), base **caja**, montos en **neto** con toggle a **con-IVA**. Navegación por mes + desglose de gastos generales por categoría. `lib/db/finanzas.ts` consolida `project_payments` + `project_purchases` + `project_costs` + `expense_captures` (sin proyecto); cada fuente entrega su par {conIva, neto} respetando el flag `con_iva` (pagos = con IVA por regla del negocio).
- **Gastos generales "como tal" (commit `5828c67`):** migración `supabase/finanzas_gastos_generales.sql` (campo `categoria` + `image_path` nullable, para registrar gastos sin foto como arriendo/sueldos). Botón **"+ Gasto general"** en `/admin/gastos` (`GeneralExpenseButton`) → modal: monto, categoría (Arriendo/Sueldos/Servicios/…), ¿incluye IVA?, fecha, proveedor y **foto opcional**. Acción `createGeneralExpense` (estado `aprobado` directo, `sin_proyecto=true`). Categorías en `GENERAL_EXPENSE_CATEGORIES` (`lib/db/expenses.ts`).
- **Pendiente de validación:** el usuario revisa el P&L con datos reales (mañana). Si los números no calzan (IVA, qué cuenta como venta), se afina.
- **Pendiente v2 que QUEDA:** auto-match de ítems + boletas multi-ítem (juntos; mejora de `parse-receipt` para leer líneas + UI de aprobación). Link público de captura: descartado por el usuario.

**Desarrollos sesión 25 (12 junio 2026) — Seguridad del back-office + contraste móvil (commits `ed03406`, `dd84b23`, `29a98af`):**

- **Fix de contraste en móvil (commit `ed03406`):** `app/globals.css` tenía el bloque `@media (prefers-color-scheme: dark)` heredado de la plantilla → con el modo oscuro del sistema el texto se volvía casi blanco sobre fondos claros (inputs ilegibles en el celular). Se quitó el dark mode (la app es **light-only**), se declaró `color-scheme: light` y se fijó `color` en `input/textarea/select`. Arregla TODOS los formularios de una.
- **Auditoría de seguridad — lo que ya estaba bien:** contraseñas con bcrypt (cost 12), JWT HS256 con expiración + cookie `httpOnly`/`secure`/`sameSite=lax`, reset token con expiración (1h) y sin reuso, forgot-password sin enumeración de usuarios, OCR/PDF-cotizaciones/cron todos autovalidan sesión. **Ojo:** `proxy.ts` solo protege `/admin/:path*`, NO `/api/*` → cada API debe autovalidar.
- **Hardening (commit `dd84b23`):**
  - **Sesión 7 días → 12 h** (JWT exp + cookie maxAge en `/api/admin/login`). Decisión del usuario: 12h fijas (no por inactividad).
  - **`/api/send-report` era un RELAY DE CORREO ABIERTO** (sin auth: enviaba a cualquier email con cualquier PDF desde el dominio verificado) → rate-limit 5/h por IP + validación de email + tope de tamaño del PDF (~5 MB).
  - **Rate-limit** anti fuerza-bruta en login (10 / 15 min por IP) y en formularios (contacto 10/h, forgot-password 5/h, leads 30/h). Helper `lib/rate-limit.ts` — **en memoria, por instancia** (primera barrera, no tope global).
- **Política de contraseñas (commit `29a98af`):** `lib/password.ts` → `validatePassword` (mín. 8 + 1 mayúscula + 1 carácter especial), aplicada **server-side** en crear usuario, reset por admin y reset por email, + ayuda en pantalla. Aplica a contraseñas nuevas; las existentes siguen válidas hasta que se cambien.
- **Pendiente anotado (NO urgente):** rate-limit con **store compartido (Upstash Redis o tabla Supabase)** para tope global multi-instancia — hoy el límite es por-instancia. Hacerlo solo si se ve abuso real en logs o el sitio escala. Upstash vía Vercel Marketplace (~30-45 min, plan gratis); requiere volver el limitador `async` (await en los 6 call sites).

**Desarrollos sesión 24 (9 junio 2026) — Flujo de captura de gastos: boletas de compra con OCR y bandeja de aprobación (commits `2aad819`, `874fc1a` + migración `supabase/expense_captures.sql`):**

- **Modelo:** tabla `expense_captures` (la bandeja) + bucket privado de Storage `receipts` (ambos creados en la misma migración). Cada boleta vive con su estado (`pendiente`/`aprobado`/`rechazado`), datos de la boleta (proveedor, rut, tipo, folio, fecha, neto, iva, total, `con_iva`) y `project_id` **nullable** (NULL = sin proyecto / gasto general de la empresa). Trazabilidad: `captured_by`, `reviewed_by`, `reviewed_at`, `purchase_id`, `ocr_status`, `ocr_json`
- **Captura ≠ clasificación:** la captura es tonta (foto + proyecto opcional + nota); el **OCR corre al revisar**, no al capturar → se mantiene interno (admin) y el link de captura podrá abrirse a terceros más adelante sin exponerlo
- **OCR nuevo `app/api/parse-receipt/route.ts`:** extractor para **boletas/facturas de compra chilenas** (emisor: razón social + RUT, tipo, folio, fecha, neto, IVA, total, si el total incluye IVA). Admin-only, Opus 4.8 (override `OCR_MODEL`), mock sin API key. Acepta archivo directo **o** una ruta del Storage (para la revisión). Es DISTINTO de `/api/parse-bill` (boletas de luz)
- **`lib/db/expenses.ts`:** tipo `ExpenseCapture` + lecturas (`getExpenseCaptures`, `getExpenseCapture`, `countPendingExpenses`) + Storage (`uploadReceiptImage`, `getReceiptSignedUrl` con URL firmada 1 h). Bucket **privado**, todo server-side con la service role, sin políticas RLS
- **Captura (`/admin/gastos/capturar` + `CaptureExpenseForm`):** dos botones **"Tomar foto"** (`<input capture="environment">`) y **"Elegir de galería"** (`accept image/*,application/pdf`). Selector de proyecto con 3 opciones: "Decidir al revisar", "Sin proyecto (gasto general)", o un proyecto vigente. Permite cargar varias seguidas
- **Bandeja (`/admin/gastos` + `GastosManager`):** grilla de tarjetas filtrable por estado, con miniatura (URL firmada). Al abrir una: modal con la imagen, botón **"Procesar OCR"** (llama a `/api/parse-receipt`, rellena y persiste vía `saveExpenseCapture`), campos editables, selector de proyecto + ítem (cargado on-demand con `getProjectItemsForExpense`), toggle "el total incluye IVA", y **Aprobar / Rechazar / Eliminar**
- **Aprobar (`app/admin/gastos/actions.ts`):** **con proyecto** → inserta un `project_purchase` (cantidad 1, precio = total, `con_iva` del toggle) que entra a la cuenta corriente del proyecto + enlaza `purchase_id`; **sin proyecto** → queda `aprobado` con `sin_proyecto=true` (no toca ninguna obra). Eliminar borra también la imagen del Storage. Aprobación **abierta** (cualquier usuario con sesión, no solo admin — decisión del usuario)
- **`lib/auth.ts`:** nuevo `getAdminUser()` (payload del JWT) para `captured_by`/`reviewed_by`. Ítem **🧾 Gastos** agregado al `AdminSidebar`
- **Enlace "ver boleta" desde el proyecto (commit `874fc1a`):** se cruza `expense_captures.purchase_id` con las compras del proyecto (en `app/admin/projects/[id]/page.tsx`, prop `receiptUrls`) y se muestra un 📎 a la imagen (URL firmada) en las filas de compras (por ítem y sin ítem) y en los movimientos de la cuenta corriente. Sin cambios de esquema; solo aparece en compras nacidas de un gasto capturado
- **Verificado:** `tsc` limpio + build OK; el usuario ejecutó la migración en Supabase. **Probado end-to-end desde el celular: captura → OCR real → aprobación.**
- **OCR activado en producción (post-deploy, sesión 24):** el OCR (gastos y boletas de luz) corría en **modo demo** porque `ANTHROPIC_API_KEY` nunca había estado en Vercel. Se creó la key en Anthropic, se cargó en Vercel (Production) y en `.env.local`, y se **eliminó el proyecto Vercel duplicado `me`** (incompleto) dejando solo `mercado-energy`. Se agregó un aviso en la UI cuando el OCR está en modo demo (commit `7b13f3b`) y compresión de la foto en el navegador antes de subir, para no exceder el límite de los Server Actions (commit `ddeac02`). También: botón Cancelar en la captura (`e805448`) y texto oscuro en los campos para contraste en móvil (`f82531b`)
- **Cambio de dominio a `www.mercadoenergy.cl` EN VIVO (commit `5b4d522`):** DNS editado en HostGator (apex A `216.198.79.1`, www CNAME `81ad3f5d52b0cd8b.vercel-dns-017.com`), correo Titan preservado, 301 del `.vercel.app` al dominio, 301 del sitio viejo activas. Ver detalle en "próximo paso" arriba. Pendiente del usuario: Search Console + Bing + sitemap, reinstalar PWA
- **Correos por dominio propio (commits `b2cd0b1`, `3b1c61f`):** remitente de los 6 envíos → `notificaciones@send.mercadoenergy.cl` (dominio verificado en Resend; el sandbox solo entregaba al dueño de la cuenta → los correos a clientes fallaban en silencio). Buzón receptor de contactos/leads → `ventas@mercadoenergy.cl` (Titan): correo público del sitio actualizado en 10 lugares + `LEAD_RECIPIENT_EMAIL` en Vercel y `.env.local`. Ver detalle en "próximo paso" arriba
- **Fix logout + prueba de correo de licitaciones (commit `448c598`):** el logout (`/api/admin/logout`) redirigía a `http://localhost:3000/admin/login` porque usaba `NEXT_PUBLIC_BASE_URL` (no seteada en prod) → ahora usa `request.nextUrl` (host real, funciona en cualquier dominio). Disparador de prueba **`/api/cron/tenders?test=1`** (admin-only): envía un correo con las últimas 3 licitaciones por el camino real, para verificar el envío sin esperar nuevas — **la lógica diaria NO cambió** (sigue avisando solo cuando hay licitaciones nuevas, por decisión del usuario). Ambos verificados por el usuario
- **Pendiente v2:** auto-match de ítems de la boleta vs lista de compra; boletas multi-ítem; link de captura público/tokenizado para terceros; badge de pendientes + notificación; vista de gastos generales

**Desarrollos sesión 23 (9 junio 2026) — Redirecciones 301 del sitio antiguo, PWA (app móvil) y backoffice responsive (commits `c0bb683`, `3c21cfc`, `9088990`, `360a378`):**

- **Redirecciones 301 del sitio antiguo (`next.config.ts`, commit `c0bb683`):** se navegó el sitemap del sitio actual (`www.mercadoenergy.cl`, 154 URLs, era una tienda e-commerce). Función `redirects()` con `statusCode: 301` literal (no `permanent: true`, que en Next.js emite 308 — la doc en `node_modules/next/dist/docs` lo confirma):
  - Institucionales 1:1: `/nosostros`→`/nosotros`, `/contact`→`/contacto`, `/servicios`→`/soluciones`, `/terminos-y-condiciones`→`/terminos`, `/politica-de-privacidad`→`/privacidad`, `/politica-de-reembolso`→`/devoluciones`, `/forma-de-pago`→`/net-billing`, `/blog` y `/entrada-del-blog`→`/`
  - ~145 fichas de producto (solar, climatización, calefont/termos, piscinas, accesorios) → `/soluciones` con reglas de prefijo/comodín por categoría (decisión del usuario: catch-all a `/soluciones`)
  - Verificado con dev server real (curl): todas devuelven 301 al destino correcto; las páginas propias siguen en 200. **Se activan cuando el dominio nuevo sirva este proyecto**
- **PWA instalable — Fase 1 de la app móvil (commits `c0bb683` + `3c21cfc` ícono):**
  - `app/manifest.ts` (convención Next 16): `name "Mercado Energy"`, `short_name "me"`, `start_url /admin`, `scope /`, `display standalone`, `theme_color #1d65c5`
  - `public/sw.js` (service worker mínimo, sin offline aún) + `components/ServiceWorkerRegister.tsx` (registro en cliente, montado en `app/layout.tsx`). Headers de `/sw.js` (content-type + no-cache) y `viewport.themeColor` en el layout raíz
  - Íconos generados con `sharp` desde el logo (rayo + círculo + "me"): `public/icons/icon-192/512/maskable-512.png` + `app/apple-icon.png`
  - **Backoffice con drawer móvil:** `components/admin/AdminShell.tsx` (nuevo) — en escritorio el sidebar es fijo (igual que antes); en móvil es un drawer off-canvas con barra superior + hamburguesa, se cierra al navegar. `AdminSidebar` ganó prop `onNavigate` + altura completa. `app/admin/layout.tsx` ahora usa `AdminShell`
  - **Push notifications**: pendiente para Fase 3 (sumar listeners `push`/`notificationclick` al SW + VAPID). **Se evita Serwist** (offline) porque requiere webpack y el proyecto usa Turbopack
- **Backoffice responsive Fase 2 — tablas a tarjetas (commit `9088990` listas, `360a378` detalle):**
  - Patrón: tabla en escritorio (`hidden md:table`) + tarjetas apiladas en móvil (`md:hidden`), compartiendo estado y handlers. **Listas:** Proyectos (`ProjectsTable`), Cotizaciones (`QuotesTable`), Leads (con `StatusSelect` + drawer `LeadDetail`), Productos (`ProductsManager`, sidebar de categorías → `<select>` en móvil), Clientes (`ClientsManager`), Config (`ConfigTable`, edición inline conservada), Usuarios (`UsersManager`)
  - **Detalle:** `ProjectDetail` — sus 8 tablas financieras (ítems, compras por ítem, compras sin ítem, factura multi-ítem, costos, pagos, cuenta corriente, cotización original) envueltas en scroll horizontal con ancho mínimo (mejor que tarjetas para grillas de comparación por columna) + padding lateral reducido en móvil. `LeadCRM` — barra de tabs con scroll horizontal. `QuoteEditor` — layout de 2 columnas se apila en móvil, panel a ancho completo (la tabla ya tenía scroll). Licitaciones — solo padding (ya usaba tarjetas). El **dashboard ya era responsive** (grids + listas tipo tarjeta)
  - Verificado: `tsc --noEmit` limpio + `npm run build` OK en cada tramo. Prueba visual del admin autenticado queda pendiente en dispositivo (no hay sesión admin por terminal)
- **Feature de captura de gastos — DISEÑADO, sin construir (decisiones del usuario para retomar):**
  - **Hallazgo clave:** el OCR actual (`/api/parse-bill`, Opus 4.8) es solo para **boletas de electricidad** (distribuidora, tarifa, gráfico 13 meses). Para gastos hay que crear un extractor nuevo (`/api/parse-receipt`) para **boletas/facturas de compra** (proveedor, RUT, folio, fecha, neto, IVA, total), reusando la infraestructura existente (auth interno, Anthropic, imagen/PDF)
  - **Entrada:** cámara **o** galería (`<input capture>` / selección de archivo) — la foto puede llegar por WhatsApp de un tercero no familiarizado con el sistema
  - **Arquitectura acordada:** separar **captura** (cualquiera: foto + proyecto, baja fricción) de **clasificación** (admin completa proyecto/ítem/IVA y aprueba) → bandeja "gastos por revisar". **Link de captura en el CRM desde el inicio** (el usuario sumará otro usuario pronto). La **aprobación no queda amarrada solo al admin** (que otra persona pueda aprobar; nada burocrático). Más adelante: sección de **usuarios con perfiles/roles**
  - **Flujo:** imagen → OCR automático → seleccionar proyecto → ítem único o de la lista de compra → confirmar datos pre-llenados → guardar (`addProjectPurchase`, ya soporta el selector Neto/Incluye IVA de la sesión 21). Mapea a `project_purchases` (existente). **v2:** auto-match de ítems de la boleta contra la lista de compra del proyecto; boletas multi-ítem en una pasada

**Desarrollos sesión 22 (7 junio 2026) — SEO para cambio de dominio, optimizaciones y ajustes de UI (commits `f01d144`, `aed56a4`, `13d9491`, `0677673`, `13c1a99`):**

- **SEO completo (preparación cambio de dominio a `www.mercadoenergy.cl`, commit `13c1a99`):**
  - `lib/seo.ts`: constantes `SITE_URL`/`SITE_NAME`/`OG_IMAGE` + helper `pageMetadata({title, description, path})` que arma título, descripción, canónica, Open Graph y Twitter card
  - `app/layout.tsx`: `metadataBase`, plantilla de títulos `%s — Mercado Energy`, robots index, OG/Twitter por defecto y **JSON-LD `LocalBusiness`** con datos reales (Biznexus Group SpA, Miguel León Prado 134 Santiago, tel +56 9 6654 6276, email)
  - `app/robots.ts`: permite público, bloquea `/admin` `/lab` `/api`, apunta al sitemap + host
  - `app/sitemap.ts`: 10 páginas públicas con prioridades
  - Metadata propia por página (home, simulador, soluciones, proyectos, nosotros, contacto, net-billing y las 3 legales). Las legales y net-billing migradas al helper (antes tenían el sufijo hardcodeado → con la plantilla se duplicaba)
  - `noindex` en `/admin` (layout) y `/lab/bill-parser`
  - **Imagen OG** `public/og-image.jpg` (1200×630, 141 KB): foto del proyecto Poroma + capa oscura + logo blanco, generada con System.Drawing
  - Verificado en local: robots.txt, sitemap.xml, títulos con plantilla, canónicas, OG, Twitter y JSON-LD correctos
- **Optimizaciones de rendimiento (commits `f01d144`, `aed56a4`):**
  - **Video del hero 4K → 1080p** (`video-poroma.mp4`): 41 MB → 14 MB (−66%), sin audio, faststart, con ffmpeg (instalado vía winget). Calidad visualmente idéntica al 65% de opacidad
  - `/admin/leads`: 5 consultas secuenciales a Supabase → 1 `Promise.all`
  - Dashboard admin: consulta de usuarios integrada al `Promise.all` existente
  - Eliminado `console.log` de debug en formulario de costos de proyectos
  - Eliminado `components/SimulatorResults.tsx` (componente legacy sin imports)
- **Ajustes de UI (commits `13d9491`, `0677673`):**
  - Botón WhatsApp más destacado: halo verde pulsante cada 2s (`animate-ping`, respeta reduced-motion), 56→64px, sombra intensa + anillo blanco
  - net-billing y páginas legales: logo a versión blanca (`mercadoenergy-blanco.png`) sobre el nav negro, tamaño al doble (h-10 → h-20)
  - Footer: enlaces Soluciones/Proyectos/Quiénes somos/Contacto apuntaban a anclas rotas (`#soluciones`, etc.) de secciones que dejaron de estar en el home en sesión 17 → ahora `Link` a las páginas reales
  - Hero: eliminado "— sin compromiso"; ContactSection: eliminado "Visita técnica gratuita, sin compromiso."
  - Simulador Paso 1: título "¿Quién eres?" → "¿Qué proyecto quieres simular?"
  - Menos espacio entre secciones: home (HowItWorks↔ValueProposition 14rem→8rem) y /nosotros (AboutUs↔"Nuestro propósito" 13rem→7rem)
  - Menos espacio bajo "Última actualización" en páginas legales
  - Páginas `/soluciones` `/proyectos` `/nosotros` `/contacto` ya existían como independientes desde sesión 17

**Desarrollos sesión 21 (6 junio 2026) — IVA por compra en cuenta corriente y WhatsApp destacado (commits `48f92f9`, `aa3e1a7`):**

- **Bug reportado (proyecto "Instalación aire acondicionado"):** 3 compras ($168.067 / $3.047.535 / $373.433 netos) aparecían como 2 líneas en la cuenta corriente y el subtotal daba $4.270.952 en vez de $4.200.000. Causas: (1) compras sin folio se fusionaban entre sí (llave de agrupación caía en "Sin proveedor-Sin folio-fecha"); (2) el sistema aplicaba ×1.19 a TODAS las compras, sin forma de indicar que un monto ya incluía IVA
- **Campo `con_iva` en `project_purchases`** (`supabase/project_purchases_con_iva.sql`, ejecutado): `false` = neto (se aplica ×1.19, comportamiento histórico), `true` = el monto ya incluye IVA. Tipo `ProjectPurchase` actualizado
- **Agrupación corregida en cuenta corriente:** solo se agrupan compras que comparten **folio real** (misma factura); sin folio, cada compra es su propia línea
- **Selector "IVA del precio"** (Neto s/IVA / Incluye IVA) en `PurchaseForm` y `PurchaseEditForm`, con etiquetas dinámicas de precio/total. Badge ámbar "c/IVA" en las filas de compras con IVA incluido
- **Botón "Editar" en compras asignadas a ítems** (antes solo se podían eliminar; `PurchaseEditForm` ganó prop `colSpan` para reuso en ambas tablas)
- **Coherencia neto vs neto:** la tabla de compras por ítem ahora compara montos netos contra el costo cotizado (antes el footer mezclaba comprado c/IVA vs costo neto). Helpers `purchaseConIva()` / `purchaseSinIva()` usados en `totalComprado`, `compradoSinIva` y cuenta corriente
- `addProjectPurchase`/`updateProjectPurchase` leen `con_iva` del form; `importCostsAsPurchases` y compra masiva insertan `con_iva: false` (costos de catálogo son netos)
- Eliminados los `console.log` de debug de la cuenta corriente (quedaban de la sesión 14)
- **Verificado por el usuario con el caso real:** las 3 compras aparecen separadas y el subtotal da $4.200.000 ✓
- **Botón WhatsApp más destacado** (`WhatsAppButton.tsx`): halo verde pulsante cada 2s (`animate-ping`, respeta reduced-motion), tamaño 56→64px, sombra más intensa + anillo blanco para contraste sobre fondos oscuros

**Desarrollos sesión 20 (6 junio 2026) — Botón WhatsApp, redes sociales parametrizables y branding (commit `1ed376d`):**

- **Botón flotante de WhatsApp** (`components/landing/WhatsAppButton.tsx`, async Server Component): click-to-chat gratuito vía `wa.me` (sin API de pago), fijo abajo a la derecha, verde oficial #25d366, hover expande etiqueta "¿Conversemos?". Montado en las 6 páginas públicas (home, /soluciones, /proyectos, /nosotros, /contacto, /net-billing) — NO en simulador ni admin
- **Parámetros de texto en `/admin/config`:** columna `value` de `config_parameters` convertida de NUMERIC a **JSONB** (`supabase/whatsapp_config.sql`, ejecutado — los 15 parámetros numéricos se preservaron). Nuevas categorías:
  - **WhatsApp**: `whatsapp.number` (configurado: 56966546276) y `whatsapp.default_message`. Validación server-side del número (solo dígitos 8–15, sin "+")
  - **Redes sociales**: `social.instagram/facebook/youtube/tiktok` (`supabase/social_config.sql`, ejecutado vía API). URL completa o vacío = red oculta en el footer. ⚠️ Seed vacío — falta que el usuario llene las URLs
- `updateConfigParam` (`app/admin/config/actions.ts`): acepta texto para categorías `whatsapp`/`social`, revalida la landing (`revalidatePath('/', 'layout')`) al guardar — los cambios se reflejan sin redeploy. `ConfigTable` renderiza input de texto ancho para esas categorías (`TEXT_CATEGORIES`)
- **Helpers DB** (`lib/db/config.ts`): `getWhatsAppConfig()` y `getSocialConfig()` con fallback graceful
- **Teléfono en contacto:** +56 9 6654 6276 con `IconPhone` nuevo, bajo "Oficina" en `ContactSection` (link `tel:`)
- **Redes sociales en el footer:** fila de íconos (`IconInstagram/Facebook/YouTube/TikTok` en `icons.tsx`, glifos rellenos) bajo el email — solo se muestran las que tienen URL configurada
- **Marca Solis** agregada al banner de marcas (`public/images/brands/solis.png`, `wordmark: true`)
- **Branding:** favicon nuevo del rayo (`app/icon.png` cuadrado 656×656 + `app/favicon.ico` regenerado — ojo: favicon.ico tiene prioridad sobre icon.png). Título de pestaña → "Mercado Energy — Energía limpia y sustentable". Navbar del home (variante transparent) → logo blanco completo `mercadoenergy-blanco.png` (h-24/28); páginas internas mantienen `logotipo.png` (h-16/20, agrandado). Footer → monograma blanco `me-blanco.png` (h-36) directo sobre el negro, sin el cuadro blanco. Header del simulador → logo h-16/20
- **Limpieza:** eliminado `temp_create_quote.sql` (INSERT de prueba con placeholders, sin valor)

**Desarrollos sesión 19 (5 junio 2026) — Licitaciones de Mercado Público:**

- **Integración con la API pública de ChileCompra** (`api.mercadopublico.cl`): autenticación por ticket gratuito. La API no soporta búsqueda por keyword → se listan las publicaciones por día y se filtran localmente. Ticket definitivo solicitado y configurado (`MERCADO_PUBLICO_TICKET` en local y Vercel; fallback al ticket de prueba público en desarrollo)
- **`lib/mercadopublico.ts`**: cliente API (listado por fecha, detalle por código, retry ante inestabilidad, rate limit ~1 req/s) + `syncTenders()`: revisa hoy y ayer, filtra solo licitaciones con cierre futuro, match por keywords (sin acentos/mayúsculas) sobre nombre + descripción, inserta nuevas, notifica por email
- **Tablas Supabase** (`supabase/tenders.sql`, ejecutado): `tenders` (PK codigo_externo, estado_interno con pipeline nueva/vista/interesa/descartada/postulada), `tender_keywords` (24 seed parametrizables), `tender_recipients` (correos de notificación, seed danilo.canessa@gmail.com)
- **`/admin/licitaciones`** (`TendersManager.tsx`): lista con link a la ficha de Mercado Público, organismo/región, monto, cierre con cuenta regresiva (rojo ≤3 días), chips de keywords que calzaron, pipeline con botones (Me interesa/Postulada/Descartar/Restaurar), filtros por estado, "Marcar todas como vistas", editor de keywords y de correos de notificación (chips toggle/eliminar/agregar, errores de duplicado amigables)
- **Cron diario** (`vercel.json` → `/api/cron/tenders`, 12:00 UTC = 08:00 Chile): protegido con `CRON_SECRET` (Vercel lo envía como Bearer) o sesión admin; `maxDuration 300`
- **Email vía Resend** a todos los correos activos de `tender_recipients` (fallback `LEAD_RECIPIENT_EMAIL`): solo cuando hay licitaciones nuevas, con nombre/organismo/cierre/keywords/link
- **Probado end-to-end con la API real**: 2.435 publicaciones revisadas → 21 sincronizadas → email recibido. Con el ticket definitivo: mismas 8 abiertas, 0 duplicados (dedup correcto). Se eliminaron 13 ya cerradas tras agregar el filtro de cierre futuro

**Desarrollos sesión 18 (5 junio 2026) — OCR Opus 4.8 interno, simulador en backoffice, informe de marca:**

- **Ajustes finos de landing (continuación sesión 17):**
  - Video del hero más claro (`opacity-40` → `opacity-65`, gradientes suavizados) — el proyecto Poroma se ve
  - Soluciones: 5ta tarjeta **Asesoría Energética** (análisis de tarifa/consumo/horarios, full-width), banner negro CTA eliminado, subtítulo "...solar, eólico, de climatización y soporte"
  - **Mapa de Chile interactivo** (`components/landing/ProjectsMap.tsx`, 'use client'): marcadores azules pulsantes posicionados en % sobre la imagen `pais-con-proyectos.png`, tooltip con proyecto al hover/tap. Coordenadas en campo `map: {x, y}` de cada proyecto en `Projects.tsx`
  - Proyectos: texto "...hogares, empresas, colegios, jardines infantiles, comunidades rurales..."
  - Nosotros: espacio título→AboutUs reducido a la mitad, subtítulo "Conoce el equipo detrás de Mercado Energy"
  - **Biznexus Group SPA · RUT eliminado** de Footer, LegalLayout y NetBilling (se mantiene en términos/privacidad como razón social legal y en datos bancarios del cotizador)
- **Paso 3 (StepSupply) homogenizado + flujo departamento:**
  - Estilo del sitio: header `text-3xl tracking-tight`, tarjetas `ring-1 ring-[#b0cedd]/30`, íconos SVG en badges con gradiente (emojis eliminados). Íconos nuevos en `icons.tsx`: Briefcase, GraduationCap, Factory, Buildings, Upload
  - Opción "Otro" **oculta** (el tipo `'otro'` se mantiene en `PropertyType` por compatibilidad con leads antiguos)
  - Grilla adaptativa: residencial 2 columnas, empresa 4
  - **Departamento**: oculta el resto del formulario y muestra tarjeta "no instalamos paneles" con 3 alternativas (climatización, respaldo baterías, asesoría energética) + botón "Quiero que me contacten" que envía la solicitud vía `/api/contact` con los datos ya capturados en el Paso 2 (cero fricción)
- **Paso 4 (StepBills) homogenizado + ingreso flexible:**
  - Tabla parte en el **mes anterior al actual** (el mes en curso aún no se factura) — la boleta con gráfico de 13 meses llena los 12 slots completos
  - **Ingreso kWh O monto $**: un mes cuenta con cualquiera de los dos; si solo hay monto, `kWh = monto ÷ precio` (precio real promedio de meses con ambos datos, fallback $220). El campo kWh muestra el estimado `≈ N` en azul, editable
  - Fix bug: clase inválida `bg-[#dde3e9]/50/40` en filas rellenadas → `bg-[#389fe0]/5`
  - Mensaje anti-abandono público: "con 2 o 3 meses basta — estimamos el resto"
- **OCR solo usuarios internos + Opus 4.8:**
  - `lib/auth.ts` (nuevo): `isAdminAuthenticated()` — valida JWT de cookie `admin_token` (server-side)
  - `/simulator` (público): botón OCR **oculto** (prop `ocrEnabled` server-side); `/api/parse-bill` devuelve **401 sin sesión** (antes era público — cualquiera podía consumir crédito Anthropic)
  - Modelo OCR: **`claude-opus-4-8`** por defecto (antes Haiku 4.5). Comparativa con boleta real difícil (foto rotada, gráfico de barras): Haiku inventó valores, Sonnet 4.6 leyó bien pero corrió meses ±1, **Opus 4.8 clavó 13/13 meses exactos** y verificó contra lecturas del medidor. Override vía env `OCR_MODEL`
  - Prompt mejorado: busca el gráfico "consumo últimos 13 meses" (pág. 2), maneja fotos rotadas 90°, empareja cada barra con su etiqueta del eje (no cuenta posiciones), valida primera barra = última barra (mismo mes, un año antes), **prohíbe inventar valores** (omite barras ilegibles y lo reporta en notes)
- **Simulador en el backoffice (`/admin/simulator`):** misma lógica que `/simulator` renderizada junto al sidebar (layout admin, protegido por proxy), `ocrEnabled` siempre. Prop `embedded` en `SimulatorClient` oculta el navbar público. Enlace "Simulador ⚡" en `AdminSidebar`
- **Fix límite 1000 filas de Supabase:** con 1.182 productos, `/admin/products` y el dropdown del cotizador cortaban en 1.000 filas — los 14 kits `solar_kit` (última categoría alfabética) eran invisibles. Ambas consultas ahora paginan con `.range()` + tiebreaker `id`
- **Informe PDF rediseñado a identidad de marca (`SimulationReportHtml.tsx`):**
  - Paleta verde antigua → azules de marca (#1d65c5/#389fe0) + cabecera negra #010101 con eyebrow cian y línea de gradiente. Emojis eliminados. Verde esmeralda solo en impacto ambiental (semántico)
  - **Fix cálculo:** faltaba la línea "Ahorro nocturno por batería" en el desglose (Escenario C no sumaba). KPI dice "autoconsumo + inyección + batería" cuando aplica
  - Usa config viva (`recommended.input.systemLifeYears/injectionValueFactor`) en vez de constantes — vida útil y % inyección del backoffice se reflejan en textos, ROI y payback
  - Cita legal corregida: "Ley 20.936" → "Art. 149 bis DFL 4 — Ley 21.118"
  - Botón "Descargar PDF" del modal en azul de marca
- **Precios "+ IVA" (netos, sin cambiar cálculos):** etiqueta en Paso 7 (tarjeta PFV + bloque CTA) e informe (tarjeta kit + comparación A/B/C) + nota metodológica "Los precios indicados son netos y no incluyen IVA"
- **Config actualizada por el usuario en `/admin/config`:** panel 550 Wp → **650 Wp**, área 2,5 → **2,7 m²**. Solo afecta dimensionamiento de **empresas** (`buildBusinessKit`); los kits residenciales tienen specs propios en `products` (siguen en base 550 Wp — decisión consciente, no se regeneró el catálogo). **Superado en la sesión 34:** los kits residenciales ahora derivan su potencia del panel asignado en `solar_panels` (hoy Astroenergy 700 W), no de esta config. `panelWattageWp`/`panelAreaM2` de `/admin/config` quedan aplicando **solo a empresas**

**Desarrollos sesión 7 (24 abril 2026) — Cotizador + catálogo + flujo lead:**

- **Fix dropdown cotizador:** removido `overflow-hidden` del card de ítems (`QuoteEditor.tsx:402`) — era el ancestro que cortaba el dropdown por z-index. Dropdown ahora tiene `max-h-60 overflow-y-auto` + `z-[200]` para scroll y superposición correcta.
- **Fix ProductsManager:** div de cierre faltante para el contenedor `flex gap-4 items-start` — causaba estructura HTML inválida.
- **Ítem libre en cotizador:** toggle "Desde catálogo" / "Ítem libre" en `AddItemSection` (`QuoteEditor.tsx`). Modo libre muestra 6 botones de acceso rápido (Mano de obra, Despacho, Materiales varios, Ingeniería y proyecto, Puesta en marcha, Garantía extendida) + campo descripción editable + campo **Precio c/IVA directo** (sin costo+margen). Preview de subtotal en tiempo real.
- **Fix `upsertQuoteItem` (`app/admin/quotes/actions.ts`):** soporta campo `unit_price_direct` (precio final con IVA, se divide por 1.19 para obtener `unit_price_clp`). Fix de bug donde `margen_pct = 0` era tratado como 30 por el `|| 30` — corregido con chequeo explícito de string vacío.
- **Importación masiva de productos desde Excel/CSV:**
  - `app/admin/products/import/actions.ts` — Server Action `importProducts(rows[])`: upsert por SKU en lotes de 50. Si el SKU existe se actualiza; si es nuevo se inserta.
  - `components/admin/ProductImporter.tsx` — componente cliente: drag-and-drop o selección de archivo (`.xlsx`, `.xls`, `.csv`), detección automática de columnas (nombres en español e inglés), mapeo configurable de columnas, normalización de categorías y tipo de cliente, preview de primeros 8 productos, contador de productos válidos, botón de descarga de plantilla de ejemplo.
  - `app/admin/products/import/page.tsx` — página `/admin/products/import`.
  - `app/admin/products/page.tsx` — botón "↑ Importar desde Excel" en el header que lleva a la página de importación.
- **Flujo lead → cotización:**
  - `createQuoteFromLead(leadId)` en `app/admin/leads/actions.ts` — crea cotización pre-rellena con datos del lead (`client_name`, `client_email`, `client_phone`), setea `lead_id` en la cotización, actualiza status del lead a `'quoted'`, redirige al editor.
  - `LeadDetail.tsx` actualizado: botón **"+ Nueva cotización"** en el header del drawer (usa `useTransition` + server action). Sección **"Cotizaciones (N)"** muestra todas las cotizaciones vinculadas al lead con número, fecha, monto y estado — clickeables para abrir el editor.
  - `app/admin/leads/page.tsx` actualizado: fetch de cotizaciones agrupadas por `lead_id` (`quotesMap`), pasadas como prop `quotes` a cada `LeadDetail`. Indicador `"X cot."` en azul debajo del estado en la tabla de leads.

**Desarrollos sesión 5 (24 abril 2026) — Backoffice operativo + inicio Fase 2:**
- **Fix proxy.ts (Next.js 16):** `middleware.ts` renombrado a `proxy.ts` y función `middleware` → `proxy`. Era requerido por Next.js 16 (v16.0.0 breaking change); sin el cambio las rutas `/admin/*` devolvían 404.
- **SQL ejecutado en Supabase:** tablas `config_parameters` (15 parámetros) y `products` (14 kits) creadas con seed. Backoffice Fase 1 completamente operativo.
- **Formateo de valores en ConfigTable:** función `formatValue(key, value)` en `ConfigTable.tsx` — detecta claves `_clp` y aplica formato `$1.000.000` (Intl.NumberFormat es-CL). Otros valores usan separador de miles sin símbolo de moneda.
- **Inicio Fase 2 — Cotizador:** tablas `quotes` + `quote_items` creadas en Supabase con numeración automática `COT-YYYY-NNN` (trigger PostgreSQL). `@react-pdf/renderer` instalado. Tipos `Quote`, `QuoteItem`, `QuoteStatus` agregados a `lib/types.ts`. DB helper `lib/db/quotes.ts` con `getQuotes()`, `getQuote(id)`, `getQuoteByToken(token)`.

**Desarrollos sesión 4 (23 abril 2026) — Fase 1 Backoffice:**
- **Admin layout + sidebar:** `app/admin/layout.tsx` + `components/admin/AdminSidebar.tsx`. Sidebar con navegación a Leads / Productos / Configuración. Se muestra solo cuando hay sesión activa (no en login).
- **Backoffice de configuración (`/admin/config`):** tabla editable de parámetros del simulador agrupados por categoría (simulator, battery, business, regulatory). Edición inline con Enter/Escape. Server Action `updateConfigParam`. Tabla `config_parameters` en Supabase (15 parámetros).
- **Catálogo de productos (`/admin/products`):** CRUD completo (crear, editar, activar/desactivar, eliminar). Modal con specs dinámicos por categoría (solar_kit, battery). Tabla `products` en Supabase con 14 kits seed. Filtros por categoría.
- **Migración del simulador a Server Component:** `app/simulator/page.tsx` convertido a Server Component que inyecta `config` y `catalog` desde Supabase. Lógica de wizard extraída a `app/simulator/SimulatorClient.tsx`.
- **Config dinámica en el motor de cálculo:** `lib/types.ts` agrega `SimulatorConfig` y extiende `SimulatorInput` con overrides opcionales. `lib/calculations.ts` lee config del input con fallback a `constants.ts`. `buildBusinessKit()` acepta `opts` con parámetros configurables. Catálogo pasado como parámetro a `selectKits()` y `calcThreeScenarios()`.
- **DB helpers:** `lib/db/config.ts` y `lib/db/catalog.ts` — fetch server-side con fallback graceful a constants.ts si la DB no responde.
- **StepResults actualizado:** acepta `config?: SimulatorConfig` y `catalog?: SolarKit[]`. `buildBaseInput()` recibe config y propaga overrides al SimulatorInput.

**Desarrollos sesión 3 (23 abril 2026):**
- PDF empresa: se agregaron campos **Potencia contratada** (kW) y **Tensión de suministro** (BT/AT) en el bloque "Información eléctrica" del informe. Aparecen solo cuando `isBusiness === true`. Archivo modificado: `SimulationReportHtml.tsx` (bloque líneas ~320–335).

**Desarrollos sesión 2 (21 abril 2026):**
- Fix análisis tarifario: BT1 eliminada de lista de tarifas comparables para clientes en BT2/BT3 (instalaciones trifásicas no pueden bajar a BT1 sin cambio de infraestructura)
- Aviso de capacidad de empalme: nuevo bloque informativo en paso 7 cuando equipos futuros superan el 60% o 90% del empalme. Incluye amperajes de pico por tipo de equipo y sugiere empalmes adicionales de 40A. Mercado Energy puede gestionar la factibilidad con la distribuidora.
- Selector de tipo de cargador EV: Modo 2 (16A) o Wallbox (32A) en paso 6
- Selector de reserva de batería: 10%–50% configurable por el usuario en el bloque ámbar del paso 7 (residencial y empresa). Default 30%.
- Fix bug financiero batería: `batteryDischargeSavingsCLP` no se contabilizaba en el beneficio anual. Corregido: ahorro nocturno de batería ahora se suma correctamente. Nueva línea "Ahorro nocturno por batería" visible en el desglose financiero.
- UI paso 5: leyenda de colores permanente en el gráfico de barras (azul = mes mayor consumo, verde = datos reales, gris = interpolados)
- UI paso 7: botones de consumo actual/futuro y escenarios A/B/C rediseñados con borde y relleno explícito para mayor claridad visual. Estado inicial del toggle = "Consumo actual".

**Desarrollos sesiones 14-15 (1 junio 2026) — Sistema IVA en proyectos:**

- **Problema inicial:** items libres en cotizaciones no mostraban costos de referencia, IVA no se calculaba correctamente en costos adicionales, subtotales inconsistentes
- **Migración SQL project_costs con campo con_iva:** `supabase/project_costs_con_iva.sql` — agregado campo `con_iva BOOLEAN NOT NULL DEFAULT true` con actualización de registros existentes
- **Migración SQL project_purchases con costo_referencia:** `supabase/project_purchases_cantidad.sql` — agregado campo `costo_referencia_sin_iva NUMERIC`
- **Tipos actualizados en lib/db/projects.ts:** `ProjectCost` incluye `con_iva: boolean`, `ProjectPurchase` incluye `costo_referencia_sin_iva: number | null`
- **Formulario automático de costos en ProjectDetail.tsx:**
  - Campos duales "Sin IVA" y "Con IVA" con cálculo automático bidireccional
  - Detección automática del campo activo por valor ingresado
  - Validación para prevenir bucles infinitos en la sincronización
  - Actualización automática de totales y cuenta corriente
- **Corrección de cuenta corriente:** todos los montos ahora se muestran consistentemente con IVA (19%)
  - Costos adicionales: aplicación de IVA según campo `con_iva`
  - Compras: aplicación de IVA automático (`Math.round(purchase.monto_clp * 1.19)`)
  - Subtotales: cálculo consistente con IVA incluido
- **Fix detección items libres en QuoteEditor.tsx:** cambio de `costo_proveedor_clp === 0` a `product_id === null` para correcta identificación
- **Fix cálculo margen en cotizaciones:** corrección de `margenPesos` para items libres usando precio neto versus costo
- **Función importCostsAsPurchases (pendiente debug):** creada en `actions.ts` para importar costos de referencia de cotizaciones como compras de proyecto
- **Botón importación en cotizaciones:** agregado "📦 Importar costos como compras" en tab cotizaciones de proyectos
- **Problemas solucionados:**
  1. ✅ Items libres sin costos de referencia visibles
  2. ✅ IVA no calculado en formulario de costos 
  3. ✅ Subtotales inconsistentes entre secciones
  4. ✅ Cuenta corriente no mostraba montos con IVA
  5. ⚠️ **PENDIENTE:** importación de costos como compras no funciona

**SQL ejecutado esta sesión:**
```sql
-- project_costs_con_iva.sql
ALTER TABLE project_costs ADD COLUMN IF NOT EXISTS con_iva BOOLEAN DEFAULT true;
UPDATE project_costs SET con_iva = true WHERE con_iva IS NULL;
ALTER TABLE project_costs ALTER COLUMN con_iva SET NOT NULL;

-- project_purchases_cantidad.sql  
ALTER TABLE project_purchases ADD COLUMN IF NOT EXISTS costo_referencia_sin_iva NUMERIC;
```

**Desarrollos sesión 16 (2 junio 2026) — Eliminación de proyectos e items libres corregidos:**

- **Problema reportado:** usuario no podía agregar items libres en cotizaciones, y el margen no se mostraba correctamente
- **Eliminación de proyectos con selección múltiple:**
  - Función `deleteProject(projectId)` en `actions.ts` — elimina proyecto y todas las entidades relacionadas (payments, purchases, costs, items)
  - Función `deleteMultipleProjects(projectIds[])` — eliminación en lote de múltiples proyectos
  - Componente `ProjectsTable.tsx` con checkboxes individuales y "seleccionar todos"
  - Barra de acciones que aparece al seleccionar proyectos con botón "🗑️ Eliminar seleccionados"
  - Confirmaciones antes de eliminar para prevenir eliminaciones accidentales
  - Estados de loading durante eliminaciones masivas
- **Corrección crítica de errores de sintaxis en items libres:**
  - **Frontend (QuoteEditor.tsx línea 288):** error `\` → `/` en cálculo de margen que impedía agregar items libres
  - **Backend (actions.ts línea 117):** comentario mal formateado `\ Modo precio` → `// Modo precio` que causaba error de servidor
  - **Cálculo de margen (QuoteEditor.tsx línea 129):** guardaba `costo_proveedor_clp: 0` para items libres → corregido a guardar el costo real
- **Visualización de margen corregida:** items libres ahora muestran margen porcentual calculado en lugar de "—"
  - Fórmula implementada: `((precio - costo) / costo) × 100`
  - Para caso real del usuario: precio 1,472,268 - costo 1,600,000 = margen -8.0% (pérdida documentada)
- **Debugging de error 404:** problema temporal después de reinicio de servidor en creación de cotizaciones → resuelto
- **Aclaración sobre pagos:** confirmado que los pagos se registran correctamente CON IVA incluido (flujo normal del negocio)
- **Estado actual:** items libres funcionan 100%, eliminación de proyectos operativa, LISTO para probar importación de costos como compras

**Hotfix sesión 16 (3 junio 2026) — Build de Vercel corregido:**

- **Problema detectado:** build de Vercel fallando por error de TypeScript en `ProjectDetail.tsx:691`
  - Error: tipo `ProjectPurchase` requiere propiedad `costo_referencia_sin_iva: number | null`
  - Faltaba en mapeo optimistic de compras masivas → causaba `Type error` en build
- **Solución aplicada:** 
  - Agregado `costo_referencia_sin_iva: null` en mapeo optimistic de `ProjectPurchase[]`
  - Build local verificado exitoso antes de commit
  - Commit `37c73ec`: "fix: agregar costo_referencia_sin_iva requerido en ProjectPurchase optimistic"
- **Deploy corregido:** push exitoso → Vercel rebuild automático → build ✅ funcionando
- **Estado actual:** proyecto desplegado correctamente en producción

---

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| Framework | Next.js 16.2.6 (App Router) |
| UI | React 19.2.4 + Tailwind CSS v4 |
| Lenguaje | TypeScript (strict) |
| Hosting | Vercel (deploy automático desde GitHub) |
| Email | Resend (`app/api/leads/route.ts`) |
| OCR | Claude Opus 4.8 — solo usuarios internos (`app/api/parse-bill/route.ts`, override env `OCR_MODEL`) |
| PDF simulador | html2canvas + jsPDF (`PDFDownloadButton.tsx`) |
| PDF cotizaciones | `@react-pdf/renderer` server-side (Fase 2, pendiente) |
| BD | Supabase (leads + config_parameters + products + tenders) |
| Auth admin | Cookie `admin_token` vs `ADMIN_SECRET` + middleware |
| Licitaciones | API Mercado Público / ChileCompra (`lib/mercadopublico.ts`, ticket en `MERCADO_PUBLICO_TICKET`) + Vercel Cron diario |

**Nota importante:** Tailwind v4 usa `@import "tailwindcss"` en lugar de directivas `@tailwind`. No mezclar con la sintaxis de v3.

**Nota importante Vercel:** `new Resend(...)` y lectura de `process.env.ANTHROPIC_API_KEY` deben hacerse **dentro del handler** (no a nivel módulo), o el build de Vercel falla porque las variables no están disponibles en tiempo de evaluación del módulo.

---

## Arquitectura

```
mercado-energy/
├── app/
│   ├── layout.tsx                  # (sesión 22) metadataBase, plantilla de títulos, OG/Twitter, robots, JSON-LD LocalBusiness; font Geist, lang="es"
│   ├── robots.ts                   # (sesión 22) robots.txt: público indexable, bloquea /admin /lab /api, apunta al sitemap
│   ├── sitemap.ts                  # (sesión 22) sitemap.xml: 10 páginas públicas con prioridades
│   ├── page.tsx                    # Home (acortado sesión 17): Hero, HowItWorks, ValueProposition, Brands, ContactSection, Footer + metadata SEO
│   ├── icon.png                    # Favicon (logotipo-2.png — Next.js lo detecta automáticamente)
│   ├── soluciones/page.tsx         # (sesión 17) Página Soluciones: Navbar + título + <Solutions showHeader={false}>
│   ├── proyectos/page.tsx          # (sesión 17) Página Proyectos: Navbar + título + <Projects showHeader={false}>
│   ├── nosotros/page.tsx           # (sesión 17) Página Nosotros: Navbar + AboutUs + Misión/Visión (textos del brochure)
│   ├── contacto/page.tsx           # (sesión 17) Página Contacto: Navbar + <ContactSection showEyebrow={false}>
│   ├── simulator/
│   │   ├── page.tsx                # Server Component: fetch config+catalog + valida sesión admin → ocrEnabled
│   │   └── SimulatorClient.tsx     # 'use client': wizard completo. Props ocrEnabled (OCR interno) y embedded (sin navbar, para backoffice)
│   ├── net-billing/
│   │   ├── page.tsx                # Página explicativa Net Billing
│   │   └── NetBillingClient.tsx    # Diagrama animado SVG con toggle día/noche
│   ├── terminos/page.tsx           # Términos y condiciones (Ley 19.496, 19.799, 21.719)
│   ├── privacidad/page.tsx         # Política de privacidad (Ley 21.719 completa, 7 derechos)
│   ├── devoluciones/page.tsx       # Política de devoluciones (Ley 19.496, 21.398, SERNAC)
│   ├── admin/
│   │   ├── layout.tsx              # Admin layout: sidebar + main (sin sidebar en login)
│   │   ├── login/page.tsx          # Login con ADMIN_SECRET
│   │   ├── leads/                  # CRM leads: tabla + filtros + drawer detalle + botón crear cotización
│   │   ├── config/                 # Parámetros del simulador (CRUD inline)
│   │   ├── products/               # Catálogo: CRUD + sidebar categorías + filtro stock (consulta paginada >1000 filas)
│   │   │   └── import/             # Importación masiva Excel/CSV (página + server action upsert por SKU)
│   │   ├── quotes/                 # Cotizaciones: lista + editor + PDF (dropdown productos paginado)
│   │   ├── licitaciones/           # (sesión 19) Licitaciones Mercado Público: lista + pipeline + keywords + correos
│   │   └── simulator/page.tsx      # (sesión 18) Simulador embebido en el backoffice: <SimulatorClient ocrEnabled embedded>
│   ├── lab/
│   │   └── bill-parser/page.tsx    # Laboratorio experimental de OCR
│   └── api/
│       ├── leads/route.ts          # POST: recibe lead, envía email via Resend
│       ├── contact/route.ts        # POST: formulario de contacto landing (Resend)
│       ├── parse-bill/route.ts     # POST: imagen/PDF/Excel → JSON via Claude Opus 4.8 (requiere sesión admin)
│       ├── cron/tenders/route.ts   # (sesión 19) GET: sincronización diaria de licitaciones (CRON_SECRET o admin)
│       └── send-report/route.ts    # POST: envía informe PDF por email al lead
│
├── components/
│   ├── landing/
│   │   ├── Navbar.tsx              # (sesión 17) 'use client': nav compartido responsive (variantes transparent/solid, menú móvil)
│   │   ├── Reveal.tsx              # (sesión 17) 'use client': fade-in al scroll (IntersectionObserver, reduced-motion)
│   │   ├── ProjectsMap.tsx         # (sesión 18) 'use client': mapa de Chile con marcadores interactivos (tooltip por proyecto)
│   │   ├── icons.tsx               # (sesión 17-18) Set de íconos SVG de línea (landing + simulador: Briefcase, GraduationCap, Factory, Buildings, Upload...)
│   │   ├── HeroSection.tsx         # <Navbar transparent> + video con gradientes + stats bar + animación entrada
│   │   ├── HowItWorks.tsx          # Cómo funciona (íconos SVG + Reveal)
│   │   ├── ValueProposition.tsx    # Propuesta de valor (íconos SVG + tarjetas premium + Reveal)
│   │   ├── SimulatorCTA.tsx        # CTA intermedio (ya NO se usa en el home)
│   │   ├── AboutUs.tsx             # Quiénes somos + equipo (usado en /nosotros)
│   │   ├── Solutions.tsx           # Soluciones: 4 servicios del brochure, prop showHeader (usado en /soluciones)
│   │   ├── Brands.tsx              # Banner marquee de logos (scroll infinito, public/images/brands/)
│   │   ├── Projects.tsx            # Grilla de proyectos + mapa Chile, prop showHeader (usado en /proyectos)
│   │   ├── FinalCTA.tsx            # CTA final (ya NO se usa en el home)
│   │   ├── ContactSection.tsx      # Formulario de contacto, prop showEyebrow (home + /contacto) + email/oficina/teléfono
│   │   ├── WhatsAppButton.tsx      # (sesión 20) Botón flotante WhatsApp (async, lee número/mensaje de config_parameters)
│   │   ├── Footer.tsx              # (async) Footer: monograma me-blanco, redes sociales desde config, mapa, pagos, legal
│   │   └── LegalLayout.tsx         # Layout compartido para páginas legales
│   ├── lab/
│   │   └── BillParser.tsx          # UI standalone del lab OCR
│   └── simulator/
│       ├── StepCustomerType.tsx    # Paso 1: Residencial / Empresa y grandes consumidores
│       ├── StepContact.tsx         # Paso 2: datos de contacto (región obligatoria)
│       ├── StepSupply.tsx          # Paso 3: propiedad, empalme (residencial) o potencia/tensión (empresa)
│       ├── StepBills.tsx           # Paso 4: ingreso de boletas + OCR + distribuidora/tarifa manual
│       ├── BillOCRUpload.tsx       # Sub-componente: upload múltiple (JPG/PNG/PDF/Excel)
│       ├── StepBillReview.tsx      # Paso 5: revisión visual (gráfico 12 meses)
│       ├── StepFutureConsumption.tsx # Paso 6: AA, termo, auto eléctrico
│       ├── StepResults.tsx         # Paso 7: escenarios, baterías, CTA, PDF
│       ├── PDFDownloadButton.tsx   # Botón + modal de informe (html2canvas + jsPDF)
│       ├── SimulationReportHtml.tsx # HTML del informe para captura
│       └── SimulatorResults.tsx    # Componente legacy
│   ├── admin/
│   │   ├── AdminSidebar.tsx        # 'use client': nav lateral con usePathname (active state)
│   │   ├── ConfigTable.tsx         # 'use client': tabla editable de config_parameters
│   │   ├── ProductsManager.tsx     # 'use client': tabla + modal CRUD + filtros categoría/stock
│   │   ├── ProductImporter.tsx     # 'use client': importación masiva Excel/CSV con mapeo de columnas
│   │   ├── QuoteEditor.tsx         # 'use client': editor de cotización con ítems catálogo/libre
│   │   ├── LeadsFilter.tsx         # 'use client': filtros tipo/región + toggle "⚠ Seguimiento pendiente"
│   │   ├── LeadsKanban.tsx         # 'use client': vista Kanban con drag & drop entre columnas de estado
│   │   ├── ClientsManager.tsx      # 'use client': lista clientes con búsqueda + modal crear
│   │   ├── ClientDetail.tsx        # 'use client': detalle cliente (tabs info/instalaciones/actividades/cotizaciones/proyectos)
│   │   └── UserFilter.tsx          # 'use client': filtro de usuario en dashboard
│   └── ui/
│       └── ProgressBar.tsx         # Barra de progreso de 7 pasos (colores de marca)
│
└── lib/
    ├── seo.ts                      # (sesión 22) SITE_URL/SITE_NAME/OG_IMAGE + helper pageMetadata() para metadata por página
    ├── auth.ts                     # (sesión 18) isAdminAuthenticated(): valida JWT de cookie admin_token (server-side)
    ├── mercadopublico.ts           # (sesión 19) Cliente API ChileCompra + syncTenders() + email de notificación
    ├── types.ts                    # Interfaces TypeScript (incluye SimulatorConfig, SimulatorInput extendido)
    ├── constants.ts                # Valores por defecto (fallback cuando DB no responde)
    ├── regions.ts                  # 16 regiones de Chile con producción mensual kWh/kWp
    ├── calculations.ts             # Motor: runSimulation, calcThreeScenarios, selectKits, buildBusinessKit
    ├── consumption.ts              # Cálculos de consumo futuro (AA, termo, EV, calcEmpalmeLoad)
    ├── tariffAnalysis.ts           # runTariffAnalysis(): comparación de tarifas BT/AT, alternativas y ahorro
    ├── format.ts                   # Formateo de valores (CLP, kWh, %, payback)
    └── db/
        ├── config.ts               # getSimConfig(): fetch DB → SimulatorConfig (fallback a constants)
        ├── catalog.ts              # getResidentialCatalog(): fetch DB → SolarKit[] (fallback a KIT_CATALOG)
        └── quotes.ts               # getQuotes(), getQuote(id), getQuoteByToken(token)
```

---

## Wizard — 7 pasos

### Paso 1 — Tipo de cliente (`StepCustomerType`)
- Selección: **Residencial** (casa/departamento) o **Empresa** (oficina/colegio/otro)
- El valor interno sigue siendo `'natural' | 'business'` en `CustomerCategory`
- Avance automático al seleccionar

### Paso 2 — Contacto (`StepContact`)
- **Residencial:** nombre, email, teléfono, dirección, ciudad, comuna, región
- **Empresa:** razón social, contacto, email, teléfono, dirección, ciudad, comuna, región
- Región **obligatoria** — determina la producción solar en la simulación

### Paso 3 — Suministro (`StepSupply`)
- Tipo de propiedad (filtrado por categoría de cliente). Opción "Otro" oculta desde sesión 18 (el tipo `'otro'` sigue en `PropertyType` por leads antiguos)
- **Departamento (sesión 18):** no se puede simular — se oculta el formulario y se muestra tarjeta con 3 alternativas (climatización, respaldo con baterías, asesoría energética) + botón "Quiero que me contacten" que envía la solicitud por `/api/contact` con los datos del Paso 2
- **Residencial:** amperaje del empalme (obligatorio) — botones 10 / 15 / 20 / 25 / 32 / 40 / 50 / 63 A
  - Limita el tamaño máximo de la PFV (`empalmeMaxKW = amperajeA × 220 / 1000`)
  - SVG ilustrativo de referencia para ubicar el número en el tablero eléctrico
- **Empresa:** dos campos obligatorios:
  1. **Potencia contratada (kW)** — presets 10, 20, 30, 50, 75, 100, 150, 200, 300 kW + campo libre
     - Se usa directamente como `empalmeMaxKW` para limitar el dimensionamiento de la PFV
  2. **Tensión de suministro (BT / AT)** — determina el régimen tarifario aplicable
     - BT: Baja Tensión < 1 kV → tarifas BT1–BT4
     - AT: Alta Tensión ≥ 1 kV → tarifas AT2–AT4, transformador propio
- Toggle: ¿Ya tiene paneles solares? (+ campo kWp si aplica)
- **Distribuidora y tarifa NO se piden aquí** — se extraen de la boleta en el paso 4

### Paso 4 — Boletas (`StepBills`)
- Tabla con los últimos 12 meses **facturables** (parte en el mes anterior al actual — el mes en curso aún no se factura)
- Por mes: consumo en **kWh O monto variable CLP** (cualquiera de los dos cuenta; si solo hay monto, se estima `kWh = monto ÷ precio` con el precio real promedio del usuario o $220 referencial — el estimado se muestra `≈ N` en azul, editable)
- Mensaje anti-abandono para público: "con 2 o 3 meses basta — estimamos el resto"
- **OCR integrado (SOLO usuarios internos, prop `ocrEnabled`):** botón "Subir boleta para autocompletar" con badge "Modo interno", usando `BillOCRUpload`
  - Soporta JPG, PNG, PDF
  - **Múltiples archivos a la vez** — procesamiento secuencial, merge por mes-año
  - Claude Opus 4.8 extrae datos; el usuario revisa y confirma antes de aplicar
  - Al confirmar, pre-rellena la tabla y propaga distribuidora/tarifa al wizard
  - Para duplicados de mes: se prefiere el registro con `variableAmountCLP` informado
  - Mock mode cuando no hay `ANTHROPIC_API_KEY`
- **Ingreso manual:** campos opcionales de distribuidora y tarifa al ingresar el primer mes
- **Interpolación estacional:** meses sin dato se estiman promediando ±2 vecinos del calendario. Requiere ≥2 meses reales
- Requiere al menos 1 mes para continuar

### Paso 5 — Revisión de boletas (`StepBillReview`)
- Estadísticas: promedio, máximo, mínimo, completitud (X/12)
- **Gráfico de barras CSS con los 12 meses — leyenda permanente de 3 colores:**
  - Azul (`#389fe0`): mes de mayor consumo
  - Verde: meses con datos reales
  - Gris: meses estimados por interpolación estacional
  - kWh mostrado encima de **todas** las barras (máxima en bold)
- Tabla detallada: mes, kWh, monto CLP, $/kWh calculado
- Avisos contextuales: precio promedio calculado, meses faltantes

### Paso 6 — Consumos futuros (`StepFutureConsumption`)
- **Aire acondicionado:** steppers por tamaño BTU (9.000 / 12.000 / 18.000)
- **Termo eléctrico:** steppers de ocupantes → calcula capacidad y kWh/mes
- **Auto eléctrico:** cantidad de autos + **tipo de cargador** (Modo 2 cable portable 16A / Wallbox 32A)
- Resumen en vivo: consumo actual vs. proyectado
- **Las baterías ya NO se seleccionan aquí** — se configuran en el paso 7 (Escenario C)

### Paso 7 — Resultados (`StepResults`)
- **Toggle consumo actual / con equipos nuevos** (cuando hay adiciones en paso 6)
  - Recalcula los escenarios con el kWh correspondiente a cada modo
  - Funciona tanto para residencial como empresa
- **3 escenarios de PFV** (solo residencial — ver sección de lógica)
- KPIs, PFV recomendada, desglose financiero (con VAN y payback descontado), tabla de balance mensual
- **Gráfico de líneas SVG** debajo de la tabla: producción, autoconsumo, inyección, red (12 meses)
- **Avisos regulatorios empresa:**
  - Si la PFV óptima supera 300 kW: aviso sobre límite net billing Art. 149 bis DFL 4
  - Siempre: aviso de tratamiento tributario (Art. 149 quinquies DFL 4)
- **Recomendación de tarifa:**
  - `unknown` → pedir que confirme tarifa en boleta
  - `BT4.x` / `AT` → recomendar batería para gestión de horas de punta
- **Análisis EV:** recomendación día/noche/mixto calculada con el balance energético real
- Impacto ambiental: CO₂ evitado y equivalencia en árboles
- **CTA:** "Coordina una reunión con nuestro equipo técnico" → POST `/api/leads` → email via Resend
- **Exportar informe:** disponible para residencial Y empresa. Modal con preview y descarga PDF

---

## Nomenclatura

| Anterior | Actual |
|---|---|
| Persona natural | Residencial |
| Kit solar / Kit X kWp | PFV X kW (Planta Fotovoltaica) |
| kit-Xkwp | pfv-Xkw (IDs en catálogo) |

El tipo interno `CustomerCategory = 'natural' | 'business'` no cambia — solo cambia la etiqueta en la UI.

---

## Lógica de PFV residencial — 3 escenarios

### Principio fundamental
Siempre se recomienda la PFV de **mayor tamaño que cabe dentro del límite del empalme**. Este es el escenario base (A). Nunca se sub-dimensiona por defecto.

### Cálculo del límite de empalme
```
Residencial:  empalmeMaxKW = amperajeA × 220 / 1000
Empresa:      empalmeMaxKW = potenciaContratadaKW  (directo en kW, sin conversión)
```

### Función `selectKits(empalmeMaxKW)` en `lib/calculations.ts`
- **kitA:** PFV más grande cuyo `sizekWp ≤ empalmeMaxKW`. Es siempre la recomendada principal.
- **kitB:** PFV inmediatamente inferior a kitA en el catálogo (opción económica). Es `null` si kitA ya es la más pequeña.

### Escenario A — PFV máxima, sin batería
- Label en UI: "Recomendado"

### Escenario B — PFV menor, sin batería
- Un escalón abajo de kitA
- Label en UI: "Opción económica"
- Solo se muestra si `kitB !== null`

### Escenario C — PFV máxima con baterías
- Misma PFV que escenario A
- Batería: `N × 5 kWh` donde N ∈ {1, 2, 3, 4, 5, 6} — selector en la UI
- Precio: `pfv.priceReferenceCLP + N × 1.500.000 CLP`
- Label en UI: "Con baterías"

---

## Lógica de baterías

### Parámetros clave (en `lib/constants.ts`)
```typescript
SOLAR_DEFAULTS.batteryUsableFraction        = 0.70  // default 70% disponible (reserva 30%)
SOLAR_DEFAULTS.batteryModuleKWh             = 5     // kWh por módulo de batería
SOLAR_DEFAULTS.batteryModulePriceCLP        = 1_500_000  // CLP por módulo
SOLAR_DEFAULTS.batteryDailyCycleEfficiency  = 0.80  // eficiencia ida+vuelta del ciclo
```

**Reserva configurable por el usuario (sesión 2):** el usuario puede elegir entre 10%–50% en el paso 7. El valor se pasa como `batteryUsableFraction` en `SimulatorInput` y sobreescribe el default. A mayor reserva = menos kWh usables en la noche; a menor reserva = más kWh aprovechados pero menos respaldo ante cortes.

### Modelo de carga y descarga (por mes en `calcMonthlyBalance`)
```
// batteryUsableFraction viene de SimulatorInput (configurable, default 0.70)
capacidad_usable_diaria  = batteryCapacityKWh × batteryUsableFraction
reserva_emergencia       = batteryCapacityKWh × (1 - batteryUsableFraction)

máx_carga_mensual  = (capacidad_usable_diaria / eficiencia) × días_del_mes
máx_descarga_mensual = capacidad_usable_diaria × eficiencia × días_del_mes

carga_batería   = min(excedente_solar, máx_carga_mensual)
descarga_batería = min(
  carga_batería × eficiencia,
  máx_descarga_mensual,
  consumo_nocturno
)
```

### Beneficio mensual — fórmula corregida (sesión 2)
```
totalMonthlyBenefitCLP = selfConsumptionSavingsCLP     // ahorro diurno (autoconsumo × kWhPrice)
                       + injectionIncomeCLP             // inyección × (kWhPrice × 0.5)
                       + batteryDischargeSavingsCLP     // descarga nocturna × kWhPrice (antes faltaba → bug)
```
Bug anterior: el ahorro nocturno de la batería no se contabilizaba, lo que hacía que menor reserva apareciera con *peor* payback aunque económicamente fuera mejor.

---

## Motor de simulación

### Función principal `runSimulation(input, kit, batteryCapacityKWh, systemCostOverride?)`
Corre la simulación completa para una PFV y capacidad de batería dados. Retorna `SimulatorResult` con balance energético mensual (12 meses), KPIs financieros e impacto ambiental.

### Modelo energético mensual
```
producción_mensual = kit.sizekWp × región.productionKWhPerKWp[mes]

consumo_diurno  = consumoMensual × 0.70   ← FIJO, no cambiar
consumo_nocturno = consumoMensual × 0.30  ← FIJO, no cambiar
```

**IMPORTANTE:** `dayConsumptionRatio = 0.70` es un parámetro fijo de negocio. No debe calcularse dinámicamente desde datos de amanecer/atardecer. Es una simplificación deliberada para tener un modelo predecible y auditable.

### Empresas (`runBusinessSimulation`)
- No usa catálogo — dimensionamiento continuo con `buildBusinessKit()`
- Objetivo: cubrir el 90% del consumo anual (`businessCoverageTarget = 0.90`)
- Capped por `empalmeMaxKW` (potencia contratada) y por 300 kW (Art. 149 bis DFL 4)
- Si la PFV óptima supera 300 kW → `exceedsNetBillingLimit = true` (aviso en UI)
- Precio: `$1.000.000/kWp`
- No tiene escenarios A/B/C ni selector de baterías
- Sí tiene informe PDF (escenario único)

### Cálculo financiero (DFL 4)
```typescript
// Payback simple
paybackYears = systemCostCLP / annualBenefitCLP

// VAN a 25 años con tasa 10% real (Arts. 165d / 182 bis DFL 4)
annuityFactor = (1 - (1 + 0.10)^-25) / 0.10  ≈ 9.077
vanCLP = annualBenefit × annuityFactor - systemCostCLP

// Payback descontado (tasa 10% real)
t = -ln(1 - 0.10 × Cost/AnnualBenefit) / ln(1.10)
// Si arg ≤ 0 → Infinity → "No recupera" en la UI
```

### Precio del kWh
1. Promedio de `variableAmountCLP / consumptionKWh` de las boletas ingresadas
2. Si no hay boletas con monto: precio referencial **220 CLP/kWh**

### Net billing (inyección a la red)
Valor de inyección = **50%** del precio de compra del kWh (norma vigente CNE, Art. 149 bis DFL 4).

---

## Marco regulatorio — DFL 4 (Ley General de Servicios Eléctricos Chile)

Leída completa (3.666 líneas). Artículos relevantes implementados:

| Artículo | Descripción | Implementación |
|---|---|---|
| Art. 149 bis | Net billing: derecho a inyectar; máx 300 kW por inmueble | `DFL4.netBillingMaxKWp = 300` — caps `buildBusinessKit()` |
| Art. 149 ter | Excedentes transferibles a otras propiedades del mismo dueño | Nota informativa (no afecta cálculo) |
| Art. 149 quinquies | Exención tributaria: ahorro y pagos NO son renta para personas naturales y empresas en régimen simplificado. Empresas Primera Categoría SÍ tributan sobre pagos por excedentes | Banner informativo en resultados empresa |
| Arts. 165d / 182 bis | Tasa de descuento 10% real anual para proyectos eléctricos | `DFL4.discountRateReal = 0.10` — usado en VAN y payback descontado |
| Art. 225 l) | "Potencia conectada": potencia máxima dada la capacidad del empalme | Campo `potenciaContratadaKW` en `SupplyData` para empresas |

### Constante `DFL4` en `lib/constants.ts`
```typescript
export const DFL4 = {
  netBillingMaxKWp: 300,     // Art. 149 bis
  discountRateReal: 0.10,    // Arts. 165d / 182 bis
};
```

### Tratamiento tributario empresas (Art. 149 quinquies)
- **Personas naturales:** ahorro y pagos de excedentes = libre de impuesto
- **Empresas régimen simplificado (14 ter):** igual que personas naturales
- **Empresas Primera Categoría con contabilidad completa:** pagos por excedentes SÍ son renta gravable. El ahorro por autoconsumo no (reduce costos operacionales).
- Nota: se muestra siempre en resultados empresa como aviso

---

## Catálogo PFV Residencial

> ⚠️ La tabla de abajo es el **estado real en Supabase al 23 ago 2026** (sesión 34).
> Desde esa sesión **los kWp y los m² NO se escriben**: se derivan de `paneles ×
> potencia del panel` y de las medidas del panel asignado. Lo único editable en las
> specs de un kit es la cantidad de paneles. El respaldo en código (`KIT_CATALOG` en
> `lib/constants.ts`) solo se usa si la base no responde, y tiene precios distintos.

**Panel en uso:** Astroenergy **700 W** — 2384 × 1303 × 33 mm, 38 kg.
Se administra en `/admin/paneles` (tabla `solar_panels` + `products.panel_id`).
El panel de 550 W se eliminó del catálogo; si vuelve a haber stock, se re-crea ahí.

### Sin batería
| ID | Nombre comercial | Paneles | kWp reales | m² | Precio ref. |
|---|---|---|---|---|---|
| pfv-1.1kw  | 1.1 kW  | 2  | **1.4**  | 7  | $2.246.219 |
| pfv-2.2kw  | 2.2 kW  | 3  | 2.1      | 10 | $2.287.815 |
| pfv-3.3kw  | 3.3 kW  | 5  | 3.5      | 16 | $3.078.151 |
| pfv-5.5kw  | 5.5 kW  | 8  | 5.6      | 26 | $4.445.319 |
| pfv-6.6kw  | 6.6 kW  | 9  | 6.3      | 29 | $5.609.411 |
| pfv-8.8kw  | 8.8 kW  | 12 | **8.4**  | 39 | $6.014.118 |
| pfv-10kw   | 10 kW   | 14 | 9.8      | 46 | $6.310.588 |
| pfv-11kw   | 11 kW   | 15 | **10.5** | 49 | $13.000.000 |
| pfv-13.9kw | 13.9 kW | 20 | 14.0     | 65 | $16.900.000 |

### Con batería
| ID | Nombre comercial | Paneles | kWp reales | m² | Precio ref. |
|---|---|---|---|---|---|
| pfv-2.2kw-battery | 2.2 kW | 3  | 2.1      | 10 | $3.671.910 |
| pfv-3.3kw-battery | 3.3 kW | 5  | 3.5      | 16 | $6.138.352 |
| pfv-5.5kw-battery | 5.5 kW | 8  | 5.6      | 26 | $6.908.000 |
| pfv-8.8kw-battery | 8.8 kW | 12 | **8.4**  | 39 | $8.250.000 |
| pfv-11kw-battery  | 11 kW  | 15 | **10.5** | 49 | $13.703.300 |

En **negrita** los kits cuyo nombre comercial difiere de lo real en más de 0,25 kW:
el informe los muestra como *PFV 8,8 kW (8,4 kW)*. El resto es redondeo comercial y
no se muestra.

**Precio:** `base_price_clp` se **recalcula al guardar** como `costo_proveedor_clp ×
(1 + margen_pct/100)`. Editar cualquier campo de un kit reescribe su precio; si el
costo del proveedor está mal, el precio se corrompe en silencio.

**Módulo de batería (escenario C):** 5 kWh, $1.500.000 CLP (hasta 6 módulos = 30 kWh)

### Empresas — Dimensionamiento continuo
- Rango: desde ~1 kWp hasta 300 kWp (límite net billing DFL 4)
- Precio: $1.000.000/kWp
- Para sistemas > 300 kW: se requiere otro marco regulatorio (PMGD/PMG)

---

## Regiones de Chile

16 regiones con producción solar mensual (kWh/kWp) calibrada con eficiencia del sistema:

| Zona | Regiones | Producción anual (kWh/kWp) |
|---|---|---|
| Norte | Arica, Tarapacá, Antofagasta, Atacama, Coquimbo | 1.750 – 2.090 |
| Central | Valparaíso, RM, O'Higgins, Maule, Ñuble, Biobío | 1.343 – 1.576 |
| Sur | Araucanía, Los Ríos, Los Lagos | 1.050 – 1.210 |
| Austral | Aysén, Magallanes | 745 – 890 |

---

## Parámetros clave (todos en `lib/constants.ts`)

```typescript
CHILE_BT1.referenceKWhPriceCLP          = 220         // CLP/kWh referencial
CHILE_BT1.fixedChargeCLP                = 1_200       // cargo fijo mensual

DFL4.netBillingMaxKWp                   = 300         // Art. 149 bis DFL 4
DFL4.discountRateReal                   = 0.10        // Arts. 165d / 182 bis DFL 4

SOLAR_DEFAULTS.injectionValueFactor     = 0.50        // net billing 50%
SOLAR_DEFAULTS.dayConsumptionRatio      = 0.70        // 70% consumo diurno — NO CAMBIAR
SOLAR_DEFAULTS.nightConsumptionRatio    = 0.30        // 30% consumo nocturno — NO CAMBIAR
SOLAR_DEFAULTS.systemLifeYears          = 25          // vida útil sistema
SOLAR_DEFAULTS.panelWattage             = 550         // W por panel residencial
SOLAR_DEFAULTS.panelAreaM2              = 2.5         // m² por panel

SOLAR_DEFAULTS.batteryUsableFraction    = 0.70        // 70% usable para descarga nocturna
SOLAR_DEFAULTS.batteryModuleKWh         = 5           // kWh por módulo de batería
SOLAR_DEFAULTS.batteryModulePriceCLP    = 1_500_000   // precio por módulo
SOLAR_DEFAULTS.batteryDailyCycleEfficiency = 0.80     // eficiencia ida+vuelta

SOLAR_DEFAULTS.evConsumptionIncreasePerCar  = 0.33    // +33% por auto eléctrico
SOLAR_DEFAULTS.businessCoverageTarget       = 0.90    // cobertura objetivo empresas

BUSINESS_DEFAULTS.costPerKWpCLP         = 1_000_000  // precio empresa por kWp
```

---

## Exportación de PDF

Implementado con **html2canvas + jsPDF** (compatible con React 19).

- Componente: `SimulationReportHtml.tsx` — HTML puro con estilos inline para captura
- Botón: `PDFDownloadButton.tsx` — captura con html2canvas, genera PDF con jsPDF, con caché
- Modal con preview del informe antes de descargar
- Al abrir el modal: envía el informe por email al lead automáticamente (una sola vez)
- Disponible para **residencial y empresa**

### Contenido del informe residencial
- Header verde: nombre, región, tarifa, fecha
- Datos del cliente (identificación + ubicación + datos eléctricos)
- Gráfico de consumo mensual (barras SVG)
- PFV recomendada: tamaño, paneles, área, precio, batería si aplica
- 4 KPIs: cobertura, ahorro mensual, ahorro anual, período de retorno
- Texto explicativo generado
- Gráfico de generación mensual proyectada (línea SVG)
- Desglose financiero: autoconsumo, inyección, total anual, ROI
- **Sección de comparación A/B/C** con los 3 escenarios
- Impacto ambiental y nota metodológica

### Contenido del informe empresa
- Igual que residencial, pero **sin sección de comparación A/B/C**
- Header dice "Sistema dimensionado · PFV X kW" en lugar de escenario recomendado
- Tipo de cliente: "Empresa"

### Props de `PDFDownloadButton`
```typescript
interface Props {
  state: WizardState;
  scenarios?: KitScenarios;       // residencial
  recommendedScenario?: 'A'|'B'|'C'; // residencial
  businessResult?: SimulatorResult;  // empresa
  clientName: string;
  clientEmail: string;
}
```

---

## Captura de leads

**Funcionando.** Al hacer clic en el CTA:
- `StepResults` hace POST a `/api/leads` con todos los datos del lead y simulación activa
- El payload incluye `supply_details` con `amperajeA` (residencial) o `potenciaContratadaKW` + `tensionSuministro` (empresa)
- Resend envía email HTML al operador con `replyTo` del lead
- `from: 'Mercado Energy <notificaciones@send.mercadoenergy.cl>'` (dominio verificado en Resend desde sesión 24; antes era el sandbox `onboarding@resend.dev`)
- Variables de entorno necesarias: `RESEND_API_KEY`, `LEAD_RECIPIENT_EMAIL`

---

## OCR de boletas

**Funcionando end-to-end. Desde sesión 18: SOLO usuarios internos con sesión de admin** (el botón está oculto al público y `/api/parse-bill` devuelve 401 sin la cookie `admin_token` — protege el crédito Anthropic).

```
Usuario interno sube 1 o más archivos (JPG/PNG/PDF)
  → BillOCRUpload procesa secuencialmente
  → POST /api/parse-bill por cada archivo (requiere sesión admin)
    → Claude Opus 4.8 (claude-opus-4-8, override vía env OCR_MODEL) lee la boleta
    → Retorna JSON: distribuidora, tarifa, períodos con kWh y montos
  → Se mergean períodos de todos los archivos (prioridad: el que tiene variableAmountCLP)
  → Usuario revisa tabla editable y confirma
    → Se rellenan los meses en la tabla del paso 4
    → distribuidora y tarifa se propagan al WizardState
```

**Por qué Opus 4.8 (test sesión 18 con boleta Enel real — foto rotada 90°, papel arrugado, historial en gráfico de barras):** Haiku 4.5 inventó valores (166/154/174 vs reales 594/630/803); Sonnet 4.6 leyó los valores reales pero corrió la asignación de meses ±1 y saltó una barra; **Opus 4.8 extrajo los 13 meses exactos** y verificó el período actual contra las lecturas del medidor por iniciativa propia.

**Reglas del prompt OCR (reforzado sesión 18):**
- Períodos que cruzan meses (ej: 17 jul → 18 ago) → mes de **término** (agosto)
- Montos en CLP como enteros (sin puntos de miles)
- Busca el gráfico "consumo de los últimos 13 meses" (página 2 en Enel) como fuente principal del historial
- Maneja fotos rotadas 90°/180°
- Empareja cada barra con la etiqueta del eje que tiene debajo (no cuenta posiciones de memoria); valida que primera y última barra sean el mismo mes (un año de diferencia)
- **Prohibido inventar valores**: si una barra es ilegible, omite el mes y lo reporta en `notes` con confidence `medium`
- Header `anthropic-beta: pdfs-2024-09-25` solo se envía para archivos PDF (no para imágenes)

**Mock mode:** cuando no hay `ANTHROPIC_API_KEY`, retorna datos simulados con patrón estacional realista.

---

## Licitaciones — Mercado Público (ChileCompra)

**Operativo end-to-end desde sesión 19.** Detecta licitaciones del Estado que calzan con los servicios de Mercado Energy y notifica por email.

```
Cron diario 08:00 Chile (vercel.json → /api/cron/tenders)
  → syncTenders() en lib/mercadopublico.ts
    → Lista publicaciones de hoy y ayer (API ChileCompra, ticket en MERCADO_PUBLICO_TICKET)
    → Filtra: solo cierre futuro + match con tender_keywords (sin acentos/mayúsculas)
    → Trae detalle solo de las que calzan (rate limit ~1 req/s, retry ante inestabilidad)
    → Inserta nuevas en tabla tenders (dedup por codigo_externo)
    → Email vía Resend a tender_recipients activos (fallback LEAD_RECIPIENT_EMAIL)
  → Gestión en /admin/licitaciones: pipeline (nueva/vista/interesa/descartada/postulada),
    keywords y correos parametrizables (chips toggle/eliminar/agregar)
```

**Claves:**
- La API no soporta búsqueda por keyword → filtrado local. Ficha pública: `mercadopublico.cl/fichaLicitacion.html?idLicitacion=CODIGO`
- Tablas: `tenders`, `tender_keywords` (24 seed), `tender_recipients` — SQL en `supabase/tenders.sql`. **Desde la sesión 40:** `tender_searches` agrupa palabras y correos por búsqueda (`supabase/tender_searches.sql`), cada búsqueda envía su propio correo, heartbeat una vez al día por búsqueda, match al inicio de palabra y revisión por descripción de títulos genéricos
- Env vars: `MERCADO_PUBLICO_TICKET` (definitivo, cargado en Vercel y local), `CRON_SECRET` (Vercel lo envía como Bearer al cron)
- Sincronización manual: botón "Sincronizar ahora" en la página (server action) o GET al cron con sesión admin

---

## Decisiones de diseño clave

### PFV siempre al máximo del empalme
Se recomienda la PFV más grande posible dentro del límite físico del empalme. Nunca se sub-dimensiona por defecto.

### Empresas usan potencia contratada, no amperaje
Para empresas, el límite del empalme es la **potencia contratada en kW** (campo `potenciaContratadaKW`), capturada directamente sin conversión. El amperaje se muestra solo para residencial (monofásico 220 V).

### `dayConsumptionRatio` fijo en 0.70
Parámetro de negocio fijo y deliberado — **no debe calcularse dinámicamente** desde datos de amanecer/atardecer. Simplificación que hace el modelo predecible y auditable.

### Baterías: 70% uso / 30% reserva
El 30% se reserva para cortes de luz. Controlado con `batteryUsableFraction = 0.70`.

### Tarifa `'unknown'`
Se guarda sin resolver en `SupplyData.tarifa`. Solo se resuelve a `'BT1'` dentro del motor de cálculo en `buildBaseInput`. Permite mostrar avisos diferenciados en resultados.

### Distribuidora y tarifa — captura diferida al paso 4
Se capturan automáticamente si el usuario sube una boleta (OCR), o manualmente en el paso 4. Se propagan al `WizardState` mediante `onUpdateSupply`.

### VAN usa tasa 10% real (DFL 4)
La tasa del 10% real anual es la tasa de actualización referencial del sector eléctrico chileno (Arts. 165d y 182 bis DFL 4). Se usa para calcular el VAN a 25 años y el payback descontado. Un VAN positivo significa que el proyecto crea valor por encima de esta tasa de referencia.

### Protección de entregables
`select-none` + `onCopy preventDefault` en `StepBillReview` y `StepResults`.

---

## Landing page

### Estructura (10 secciones en `app/page.tsx`)
1. `HeroSection` — nav, video de fondo (`/videos/video-poroma.mp4`), headline, CTA, stats bar
2. `HowItWorks` — proceso en 3 pasos
3. `ValueProposition` — beneficios clave
4. `SimulatorCTA` — CTA intermedio
5. `AboutUs` — equipo e historia
6. `Solutions` — residencial vs empresa
7. `Brands` — marcas de equipos
8. `Projects` — 9 proyectos ejecutados con imagen y tags
9. `FinalCTA` — CTA final
10. `ContactSection` — formulario (Persona natural / Empresa + nombre de contacto)
11. `Footer` — logotipo-2, mapa Google, pagos, navegación, legal

### Proyectos en la grilla
| Proyecto | Imagen |
|---|---|
| Poroma, Tarapacá | `/images/poroma-img.jpg` |
| Panadería San Bernardo | `/images/panaderia-san-bernardo.jpg` |
| Casa Carlos Alvarado, Las Condes | `/images/casa-carlos-alvarado.jpg` |
| Coscaya, Huara | `/images/proyecto-coscaya.jpg` |
| Caleta Los Bronces, Atacama | `/images/proyecto-caleta-los-bronces.jpg` |
| Universidad de Talca | `/images/proyecto-talca.jpg` |
| Río Ibáñez, Aysén | `/images/proyecto-rio-ibanez.jpg` |
| Lonquimay, Araucanía | `/images/proyecto-lonquimay.jpg` |
| Puerto Carmen, Quellón | `/images/proyecto-quellon.jpg` |

### Formulario de contacto (`/api/contact`)
- Campos Persona natural: nombre, email, teléfono, mensaje
- Campos Empresa: empresa/razón social, nombre de contacto, teléfono, email, mensaje
- Envío via Resend al operador

### Paleta de colores de marca
```
#389fe0  — azul primario (CTAs, acentos, barras de progreso)
#1d65c5  — azul oscuro (hover, fondos de sección)
#ade1ed  — azul claro (badges, textos secundarios en oscuro)
#70caca  — teal (decorativo)
#b0cedd  — gris azulado (bordes, fondos suaves)
#dde3e9  — gris claro (fondos, backgrounds)
#010101  — casi negro (nav, footer, textos principales)
#ffffff  — blanco
```

### Identidad visual del simulador
- Nav con fondo `#b0cedd` y logo `logotipo.png`
- Fondo general `#f4f8fb`
- Todos los colores verdes reemplazados por azules de marca
- ProgressBar en `#389fe0` / `#1d65c5`
- Favicon: `app/icon.png` (logotipo-2.png)

---

## Páginas públicas adicionales

| Ruta | Descripción |
|---|---|
| `/net-billing` | Explicación del Net Billing con diagrama SVG animado (toggle día/noche) y marco regulatorio |
| `/terminos` | Términos y condiciones (Ley 19.496, 19.799, 21.719, 17.336) — incluye sección de condiciones del simulador |
| `/privacidad` | Política de privacidad (Ley 21.719 completa: 7 derechos, bases legales, Agencia de Datos) |
| `/devoluciones` | Política de devoluciones (Ley 19.496, 21.398, 21.521, SERNAC, plazos legales) |

---

## Advertencias conocidas

- Sin advertencias activas.

---

## Pendientes y próximos pasos

### ✅ Completado en sesión 17 (4 junio 2026) — Rediseño visual

- [x] **Home acortado** — quitadas AboutUs, Solutions, Projects, SimulatorCTA, FinalCTA del home
- [x] **Páginas independientes** — `/soluciones`, `/proyectos`, `/nosotros`, `/contacto`
- [x] **Navbar compartido y responsive** — `components/landing/Navbar.tsx` (variantes transparent/solid, menú móvil)
- [x] **Componente `Reveal`** — fade-in al scroll con IntersectionObserver (respeta reduced-motion)
- [x] **Set de íconos SVG** — `components/landing/icons.tsx`, reemplazaron emojis en todo el sitio
- [x] **Pase de elegancia** — tipografía, tarjetas premium, animaciones, gradientes en todas las secciones del home
- [x] **Banner de marcas** — marquee con scroll infinito + logos reales (LONGi, Jinko, Livoltek, SMA)
- [x] **Sección Soluciones rediseñada** — 4 servicios del brochure (incl. Eólica y Consultoría)
- [x] **Misión/Visión en /nosotros** — textos del brochure
- [x] **Cifras actualizadas** — +25 localidades, 100% soluciones a medida (quitado "25 años garantizados")
- [x] **CTAs unificados** — "Simula tu proyecto" / "Simulador" en navbar
- [x] **Simulador alineado** — header, paso 1, hero/KPIs/CTA del paso 7, fix de colores verdes no-semánticos
- [ ] **PENDIENTE:** emojis de avisos condicionales del Paso 7 del simulador (ver media prioridad)
- [ ] **PENDIENTE:** logos oficiales de Huawei, Canadian Solar, Victron, Pylontech, Dyness (hoy usan favicons)
- [ ] **PENDIENTE:** commit + push de todos los cambios de la sesión 17 para desplegar a Vercel

### ✅ Completado en sesiones 14-15 (1 junio 2026)

- [x] **Sistema de gestión de IVA en costos** — implementado campo `con_iva` en `project_costs` con formulario de doble campo automático (sin IVA ↔ con IVA) para cálculo bidireccional
- [x] **Migración SQL con campo con_iva** — `supabase/project_costs_con_iva.sql` ejecutado: agregado `con_iva BOOLEAN NOT NULL DEFAULT true`, actualización de registros existentes
- [x] **Migración SQL costo_referencia_sin_iva** — `supabase/project_purchases_cantidad.sql` ejecutado: campo para costos de referencia en compras
- [x] **Formulario automático de costos en ProjectDetail.tsx** — campos duales "Sin IVA" y "Con IVA" con sincronización automática, detección del campo activo por valor, prevención de bucles infinitos
- [x] **Fix cuenta corriente con IVA** — corrección completa de visualización: costos adicionales según campo `con_iva`, compras con IVA automático (`* 1.19`), subtotales consistentes
- [x] **Fix detección items libres en QuoteEditor** — cambio de `costo_proveedor_clp === 0` a `product_id === null` para correcta identificación de items libres
- [x] **Fix cálculo margen cotizaciones** — corrección de `margenPesos` para items libres usando precio neto versus costo de referencia
- [x] **Tipos actualizados** — `ProjectCost` incluye `con_iva: boolean`, `ProjectPurchase` incluye `costo_referencia_sin_iva: number | null` en `lib/db/projects.ts`
- [x] **Función importCostsAsPurchases** — creada en `actions.ts` para importar costos de referencia como compras, botón agregado en interfaz (**pendiente debug**)
- [x] **Problemas IVA solucionados** — items libres muestran costos, IVA se calcula correctamente, subtotales consistentes, cuenta corriente con IVA

**SQL ejecutado esta sesión:**
```sql
ALTER TABLE project_costs ADD COLUMN IF NOT EXISTS con_iva BOOLEAN DEFAULT true;
UPDATE project_costs SET con_iva = true WHERE con_iva IS NULL;
ALTER TABLE project_costs ALTER COLUMN con_iva SET NOT NULL;
ALTER TABLE project_purchases ADD COLUMN IF NOT EXISTS costo_referencia_sin_iva NUMERIC;
```

### ✅ Completado en sesión 16 (2 junio 2026)

- [x] **Eliminación de proyectos con selección múltiple** — función `deleteProject()` y `deleteMultipleProjects()` en `actions.ts`, componente `ProjectsTable.tsx` con checkboxes y barra de acciones, confirmaciones y estados de loading
- [x] **Fix crítico items libres en cotizaciones** — error de sintaxis `\` → `/` en cálculo de margen (QuoteEditor.tsx línea 288) que impedía agregar items libres
- [x] **Fix crítico backend items libres** — comentario mal formateado en `actions.ts` línea 117 que causaba error de servidor al procesar items libres
- [x] **Corrección guardado de costos de referencia** — items libres ahora guardan el `costo_proveedor_clp` real en lugar de 0, permitiendo cálculo correcto de margen
- [x] **Visualización de margen en items libres** — items libres ahora muestran margen porcentual calculado `((precio-costo)/costo)×100` en lugar de "—"
- [x] **Debugging error 404 en cotizaciones** — problema temporal después de reinicio de servidor resuelto, creación de cotizaciones operativa
- [x] **Verificación sistema de pagos** — confirmado que los pagos se registran correctamente CON IVA incluido según flujo de negocio
- [x] **Items libres 100% funcionales** — usuario puede agregar items libres con costos y precios reales, margen se calcula y muestra correctamente (ej: -8.0% para caso de pérdida documentada)

### ✅ Completado en sesión 13 (20 mayo 2026)

- [x] **Fix Tailwind CSS / Turbopack** — error `Can't resolve 'tailwindcss' in 'Documentos'` causado por bug de Turbopack que resolvía desde el directorio padre. Solución: Next.js actualizado a 16.2.6 + `resolveAlias: { tailwindcss: path.resolve(...) }` en `next.config.ts`.
- [x] **Fix sidebar post-login** — sidebar no aparecía inmediatamente al entrar. Causa: `router.push` hace soft navigation sin recargar el layout. Fix: `window.location.href = '/admin/leads'` (hard reload) en `app/admin/login/page.tsx`.
- [x] **Recuperación de contraseña admin** — flujo completo: formulario `/admin/forgot-password`, API `POST /api/admin/forgot-password` (genera token con 1h de expiración, envía email via Resend), página `/admin/reset-password?token=...`, API `POST /api/admin/reset-password` (valida token, hashea nueva contraseña, limpia token). Rutas agregadas a `PUBLIC_ADMIN` en `proxy.ts`. SQL: `ALTER TABLE users ADD COLUMN reset_token text; ADD COLUMN reset_token_expires timestamptz;`
- [x] **Cuenta protegida** — `danilo.canessa@gmail.com` no puede ser eliminada ni desactivada por otros usuarios. Protección en `app/admin/users/actions.ts` (constante `PROTECTED_EMAIL`) y badge "🔒 protegido" en `UsersManager.tsx`.
- [x] **Último acceso en usuarios** — columna "Último acceso" en tabla de usuarios con fecha relativa. La fecha se registra automáticamente al hacer login (`app/api/admin/login/route.ts` actualiza `last_login_at`). SQL: `ALTER TABLE users ADD COLUMN last_login_at timestamptz;`
- [x] **Flujo cotización sin paso redundante** — al crear nueva cotización ya no hay que hacer clic en "Nueva cotización" dos veces. Al seleccionar cliente desde la lista, se redirige directamente al editor. Implementado con `?from=quotes` en `/admin/clients` + `ClientsManager` con `fromQuotes` prop que activa clic de fila completa.
- [x] **Formulario de cotización más ancho** — `max-w-6xl` → `max-w-screen-2xl` en `QuoteEditor.tsx`.
- [x] **Formulario de proyectos más ancho** — `max-w-5xl` → `max-w-screen-2xl` en `ProjectDetail.tsx` (4 instancias).
- [x] **Separador de miles en "Costo neto"** — campo cambiado de `type="number"` a `type="text"` con `Intl.NumberFormat('es-CL')` para mostrar miles y `.replace(/\D/g, '')` para parsear. Aplicado en ambos campos de costo neto en `QuoteEditor.tsx`.
- [x] **Fix ítems libres en cotización (bug 1 — margen_pct NOT NULL)** — columna `quote_items.margen_pct NUMERIC NOT NULL DEFAULT 30` rechazaba `null`. Fix: `margen_pct: directPriceIva > 0 ? 0 : margen` en `upsertQuoteItem` (`app/admin/quotes/actions.ts`).
- [x] **Fix ítems libres en cotización (bug 2 — precio 0 en display)** — `ItemRow` en `QuoteEditor.tsx` recalculaba precio desde `calcItem(costo=0, margen=0)` dando 0. Fix: detecta `isFreeItem` (`costo=0 && margen=0`), usa `item.unit_price_clp` directamente para `freeNeto`, y en save envía `unit_price_direct = freeNeto * 1.19`. El campo de edición del precio neto también usa `freeNeto` para ítems libres.

**SQL ejecutado esta sesión en Supabase:**
```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expires timestamptz;
```

### ✅ Completado en sesión 11 (9 mayo 2026)

- [x] **Recuperación de acceso admin** — contraseña del usuario `danilo.canessa@gmail.com` reseteada via SQL en Supabase. Técnica: dollar-quoting (`$h$...$h$`) para evitar que los `$` del hash bcrypt confundan al parser de PostgreSQL. Contraseña temporal: `password` — **cambiar desde `/admin/users`**.

### ✅ Completado en sesión 10 (30 abril 2026)

- [x] **Vercel configurado** — proyecto vinculado (`vercel link`), 6 variables de entorno cargadas (`RESEND_API_KEY`, `LEAD_RECIPIENT_EMAIL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_SECRET`, `JWT_SECRET`). URL producción: `https://mercado-energy.vercel.app`
- [x] **Fix importación Excel — tipo integer** — `Math.round()` aplicado a `costo_proveedor_clp`, `base_price_clp` e `installation_price_clp` en `ProductImporter.tsx`. Excel introduce decimales por precisión flotante (ej: `434356.149...`) que Supabase rechaza en columnas `integer`
- [x] **Campo Proveedor en productos** — nuevo campo `proveedor text` (nullable) en: interfaz `Product`, formulario modal, tabla (debajo del SKU), `createProduct`/`updateProduct` en `actions.ts`, `ImportRow` y mapeo de columnas en `ProductImporter` (aliases: `proveedor`, `supplier`, `marca`, `fabricante`). SQL: `ALTER TABLE products ADD COLUMN IF NOT EXISTS proveedor text`
- [x] **Fix constraint category** — `products_category_check` actualizada en Supabase para incluir `'ac'` (Aire Acondicionado), que existía en la app pero no en la constraint de la BD

### ✅ Completado en sesión 9 (26 abril 2026)

- [x] **Asignar vendedor a lead** — campo `assigned_to UUID` en tabla `leads`. Dropdown "Vendedor:" en header de LeadCRM (se guarda automáticamente al cambiar). Nombre del vendedor visible en la lista de leads (columna Cliente, en azul) y en tarjetas Kanban (badge azul)
- [x] **Vista Kanban de leads** — `components/admin/LeadsKanban.tsx`. 5 columnas (Nuevo/Contactado/Cotizado/Ganado/Perdido). Drag & drop con HTML5 DnD — `moveLeadToStatus()` server action actualiza estado y registra historial. Toggle "≡ Lista / ⊞ Kanban" en filtros de `/admin/leads`. Tarjetas muestran vendedor, follow_up_date y ahorro/mes
- [x] **Recordatorios de seguimiento** — campo `follow_up_date DATE` en tabla `leads`. Selector de fecha "Próximo contacto:" en header de LeadCRM. `min` = hoy (bloquea fechas pasadas). Badge rojo si vencido / ámbar si futuro en lista y Kanban. Filtro "⚠ Seguimiento pendiente" en leads (toggle activo = filter `follow_up_date <= hoy AND status != won/lost`)
- [x] **Dashboard seguimientos pendientes** — sección ámbar en `/admin` entre KPIs y grilla. Aparece solo cuando hay leads con `follow_up_date <= hoy`. Grilla de hasta 8 leads con fecha destacada (rojo si pasada, ámbar si hoy). Enlace "Ver todos →" a la lista filtrada. Respeta filtro de usuario activo
- [x] **SQL ejecutado** — `supabase/leads_followup.sql` con ambas columnas nuevas en `leads`

### ✅ Completado en sesión 8 (25 abril 2026)

- [x] **Fase 3 CRM — Detalle de lead** — `app/admin/leads/[id]/page.tsx` + `LeadCRM.tsx`: 4 tabs (simulación, cotizaciones, notas, historial). Header con selector de estado, banner verde "Venta cerrada" cuando status=`won`
- [x] **Notas de lead** — tabla `lead_notes` (SQL: `supabase/lead_crm.sql`). Formulario con tipo (nota/llamada/email/visita/reunión/otro) + textarea. Timeline con iconos. Actualización optimista
- [x] **Historial de estado** — tabla `lead_status_history`. Se registra automáticamente cada cambio de estado. Tab "Historial" muestra from→to con timestamps
- [x] **"Convertir a cliente"** — botón aparece solo cuando `lead.status === 'won'`. Si ya tiene cliente muestra "Ver cliente →". Fix NOT NULL en `clients.nombre` con fallback `name ?? contact_name ?? email`
- [x] **Cotización desde simulación** — botón "⚡ Crear desde simulación" en tab cotizaciones del lead. Lee `scenarios_json.A` o fallback `kit_size_kwp`/`kit_price_clp`. Pre-carga `quote_items` con margen 30%
- [x] **Auto-sync lead status desde cotización** — `updateQuoteStatus` en `quotes/actions.ts`: cuando cotización se acepta → lead pasa a `won`; cuando se rechaza → lead pasa a `lost`. Registra en `lead_status_history`
- [x] **Módulo de proyectos** — flujo completo: `app/admin/projects/` (lista + detalle). SQL: `supabase/projects.sql` (tablas `project_items` y `project_costs`)
- [x] **Proyecto desde cotización** — botón "🏗️ Crear proyecto" en QuoteEditor cuando `status === 'accepted'`. Copia ítems de la cotización a `project_items`. Resuelve `client_id` desde lead si no está en cotización directamente
- [x] **Protección duplicados de proyecto** — 1 cotización = 1 proyecto. Si ya existe, botón cambia a "🏗️ Ver proyecto →". Server action redirige al existente sin crear nuevo
- [x] **ProjectDetail** — KPIs financieros (ingresos, costo base, costos adicionales, utilidad bruta, margen). 4 tabs: Resumen (form editable), Ítems (tabla editable inline), Costos adicionales (agregar/eliminar), Cotización original (read-only)
- [x] **Tab Proyectos en ClientDetail** — `getProjectsByClient()` en `lib/db/projects.ts`. Lista de proyectos con nombre, número de cotización, fecha inicio y badge de estado
- [x] **AdminSidebar** — "🏗️ Proyectos" agregado a sección CRM
- [x] **Labels de estados de cotización** — "Marcar enviada/aceptada" → "Enviada" / "Aceptada" / "Rechazada"

### ✅ Completado en sesión 7

- [x] **Fix dropdown cotizador** — removido `overflow-hidden` del card padre; dropdown ahora tiene scroll (`max-h-60 overflow-y-auto`) y flota sobre todo (`z-[200]`)
- [x] **Ítem libre en cotizador** — toggle "Desde catálogo" / "Ítem libre" con 6 botones de acceso rápido y campo de precio directo con IVA. Action `upsertQuoteItem` soporta `unit_price_direct` y fix de `margen=0`
- [x] **Importación masiva Excel/CSV** — `ProductImporter.tsx` con drag-drop, detección automática de columnas, mapeo configurable, preview, upsert por SKU. Plantilla descargable. Página `/admin/products/import`
- [x] **Flujo lead → cotización** — botón "+ Nueva cotización" en drawer del lead crea cotización pre-rellena, actualiza status a `quoted` y redirige al editor. Sección de cotizaciones existentes en el drawer con links directos. Indicador de cantidad de cotizaciones en la tabla de leads

### ✅ Completado en sesión 6

- [x] **Auth multi-usuario** — JWT con `jose` + bcrypt. `proxy.ts`, `login/route.ts` y `login/page.tsx` actualizados
- [x] **SQL migration_fase2.sql** — tablas `users`, `clients`, `installations`, `client_contacts`, `activities`, `projects` + ALTER `leads`, `products`, `quotes`, `quote_items`
- [x] **lib/types.ts** — nuevos tipos: `AdminUser`, `Client`, `Installation`, `ClientContact`, `Activity`, `Project`. `Quote` y `QuoteItem` extendidos
- [x] **DB helpers** — `lib/db/users.ts`, `lib/db/clients.ts`, `lib/db/quotes.ts` actualizado
- [x] **AdminSidebar** — secciones CRM (Leads, Clientes, Cotizaciones), Configuración, Sistema (Usuarios solo para admin). Muestra nombre y rol del usuario
- [x] **Módulo usuarios `/admin/users`** — CRUD completo, cambio de contraseña, protección del último admin
- [x] **Módulo clientes `/admin/clients`** — lista con búsqueda, detalle con tabs (info, instalaciones, actividades, cotizaciones), crear/editar, agregar instalaciones y actividades
- [x] **Conversión lead → cliente** — `convertLeadToClient()` crea cliente + primera instalación desde datos del lead
- [x] **Módulo cotizaciones `/admin/quotes`** — lista con filtros, editor completo con tabla de ítems (columnas internas de margen vs columnas de cliente), totales en tiempo real, gestión de estados
- [x] **PDF cotización** — `lib/pdf/QuotePDF.tsx` con `@react-pdf/renderer` server-side. Route `/api/admin/quotes/[id]/pdf`
- [x] **Productos actualizados** — nuevos campos `stock`, `costo_proveedor_clp`, `margen_pct` en tabla y modal

### ✅ Completado en sesión 5

- [x] **Fix proxy.ts** — `middleware.ts` → `proxy.ts`, función `middleware` → `proxy` (Next.js 16)
- [x] **SQL ejecutado** — tablas `config_parameters` y `products` operativas en Supabase
- [x] **Backoffice Fase 1 operativo** — `/admin/config` y `/admin/products` funcionando con datos reales
- [x] **Formateo CLP en ConfigTable** — `$` y separador de miles para parámetros `_clp`
- [x] **Tablas Fase 2 creadas** — `quotes` + `quote_items` en Supabase con autonumeración
- [x] **`@react-pdf/renderer` instalado**
- [x] **Tipos Quote/QuoteItem/QuoteStatus** — en `lib/types.ts`
- [x] **DB helper quotes** — `lib/db/quotes.ts` con `getQuotes`, `getQuote`, `getQuoteByToken`

### ✅ Completado en sesión 4

- [x] **Backoffice Fase 1 completo** — config_parameters, products, admin layout, simulador wired
- [x] **Regla 1: escenario óptimo automático** — si payback A > 12 años y B < 10 años → recomendar B
- [x] **PDF empresa completo** — Potencia contratada y tensión de suministro (sesión 3)

### 🟡 Próximo — Media prioridad

- [ ] **INMEDIATO: Fix función importCostsAsPurchases** — debuggear por qué los costos de referencia de items libres en cotizaciones no se importan como compras en proyectos (flujo completo para probar listo)
- [ ] **Precio de kWh dinámico por distribuidora/tarifa** — hoy usa $220 fijo cuando no hay monto en la boleta
- [ ] **Notificaciones por email** — avisar al admin cuando un lead nuevo llega o un proyecto cambia de estado
- [ ] **Métricas de conversión en dashboard** — tasa de conversión lead→cotización→proyecto, tiempo promedio por etapa
- [ ] **Pulir avisos del Paso 7 (Resultados) del simulador** — reemplazar los emojis de las cajas de recomendación condicionales (⚠️ 🔋 ⚙️ 💡 ❓ ℹ️ 🔴 ⚡) por íconos SVG de `components/landing/icons.tsx`, para coherencia con el rediseño elegante. Requiere correr el wizard completo con datos válidos para verificar visualmente cada aviso (no se pudo capturar en headless). Ya están hechos: header, paso 1, hero/KPIs/CTA del paso 7 y el auto eléctrico (🚗 → IconCar).

### ⚪ Baja prioridad / futuro

- [ ] **Múltiples tarifas en resultados** — comparar qué tarifa conviene según perfil de demanda
- [ ] **Modelo horario para BT4.x/AT** — integrar precios por bloque horario con batería
- [ ] **Ajuste de consumo AA por zona climática** — norte vs. sur tienen perfiles distintos
- [ ] **PMGD/PMG para empresas > 300 kW** — marco regulatorio diferente al net billing

---

## Flujo de datos resumido

```
StepCustomerType      → customerCategory ('natural' | 'business')
StepContact           → contact { regionId, email, ... }
StepSupply            → supply {
                          amperajeA,             ← solo residencial
                          potenciaContratadaKW,  ← solo empresa
                          tensionSuministro,     ← solo empresa
                          propertyType,
                          hasExistingSolar
                        }
StepBills             → consumptionProfile { bills[], averageMonthlyKWh, ... }
                      → supply.distribuidora + supply.tarifa (vía onUpdateSupply)
StepBillReview        → (solo visualización — confirma y avanza)
StepFutureConsumption → futureConsumption { airConditioners, waterHeater, evCharger,
                         totalAdditionalMonthlyKWh }
StepResults           → buildBaseInput() → empalmeMaxKW según tipo de cliente
                      → calcThreeScenarios(baseInput, batteryCount)   ← residencial
                      → calcThreeScenarios(futureInput, batteryCount)  ← si hay adiciones
                      → runBusinessSimulation(input)                   ← empresa
                      → calcEVCharger() con balance energético real
                      → POST /api/leads si el usuario hace clic en CTA
                      → PDFDownloadButton genera informe (residencial o empresa)
```

---

---

## Backoffice — Arquitectura y decisiones (sesión 4)

### Auth admin
Cookie `admin_token` comparada contra `ADMIN_SECRET` en `proxy.ts` (renombrado desde `middleware.ts` en sesión 5, requerido por Next.js 16) y en Server Components. Simple y funcional para un solo admin. No usa Supabase Auth (se deja para cuando haya múltiples usuarios).

### Patrón de config dinámica

```
DB config_parameters (15 parámetros)
  → getSimConfig() en lib/db/config.ts
    → SimulatorConfig (typed)
      → app/simulator/page.tsx (Server Component) lo inyecta
        → SimulatorClient recibe como prop
          → StepResults recibe como prop
            → buildBaseInput() popula SimulatorInput con overrides
              → calculations.ts lee override ?? constante_ts
```

Si la DB falla → graceful fallback a `constants.ts`. El simulador nunca se rompe.

### Patrón de catálogo dinámico

```
DB products (tabla solar_kit, is_active=true)
  → getResidentialCatalog() en lib/db/catalog.ts
    → SolarKit[] (misma interfaz que constants.ts)
      → app/simulator/page.tsx lo inyecta junto con config
        → StepResults lo pasa a calcThreeScenarios(input, count, catalog)
          → selectKits(empalmeMaxKW, catalog ?? KIT_CATALOG)
```

### Tablas Supabase (sesión 4)

| Tabla | Descripción |
|---|---|
| `leads` | Leads del simulador |
| `config_parameters` | 15 parámetros del simulador editables desde `/admin/config` |
| `products` | Catálogo de kits y componentes, editables desde `/admin/products` |
| `quotes` | Cabecera de cotización — número auto (`COT-YYYY-NNN`), estado, cliente, totales, token público |
| `quote_items` | Líneas de cotización — producto del catálogo o ítem libre, cantidad, precio, descuento |

**Tablas Fase 3 (sesiones 8–9):**

| Tabla | Descripción |
|---|---|
| `lead_notes` | Notas sobre leads (tipo, contenido, fecha) |
| `lead_status_history` | Auditoría de cambios de estado del lead |
| `project_payments` | Pagos recibidos por proyecto (monto, fecha, método, referencia) |

**Columnas agregadas en sesión 9:**

| Tabla | Columna | Descripción |
|---|---|---|
| `leads` | `follow_up_date DATE` | Fecha de próximo contacto programado |
| `leads` | `assigned_to UUID → users` | Vendedor asignado al lead |

**Columnas agregadas en sesión 10:**

| Tabla | Columna | Descripción |
|---|---|---|
| `products` | `proveedor text` | Nombre del proveedor/fabricante del producto |

---

## Comandos útiles

```bash
# Desarrollo local
npm run dev          # http://localhost:3000

# Verificar tipos
npx tsc --noEmit

# Deploy
git push origin main  # Vercel despliega automáticamente

# Variables de entorno necesarias (.env.local y en Vercel)
RESEND_API_KEY=...
LEAD_RECIPIENT_EMAIL=danilo.canessa@gmail.com
ANTHROPIC_API_KEY=...   # Si no está, OCR funciona en mock mode
```
