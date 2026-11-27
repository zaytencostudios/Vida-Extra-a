# Vida Extraña

Un juego de **Zaytenco Studios**.

Simulación de vida multijugador para navegador, con pixel art isométrico 2.5D y ambientación moderna. Este repositorio contiene el cliente (Phaser 3 + Vite), el servidor (Node.js + Express + Socket.IO) y un módulo compartido con la lógica que usan ambos.

> **Versión 1.0.0 · Zaytenco Studios.** Una ciudad de 64 manzanas, personajes chibi, 800 vecinos, cuentas con guardado en la nube, construcción de casas, necesidades y estados de ánimo, trabajos, ladrones y policía, tiendas, banco, facturas, negocios, autobús y taxi, teléfono, y relaciones hasta el matrimonio. Multijugador en línea con código de invitación. La sección [Estado del proyecto](#estado-del-proyecto) indica qué está terminado y qué falta.

---

## Jugar en línea

Hay dos formas de publicar el juego (las dos gratuitas):

| Dónde | Qué ofrece | Dirección |
| --- | --- | --- |
| **GitHub Pages** | El juego (en solitario, cuentas en la nube y, si hay servidor, también en línea) | `https://zaytencostudios.github.io/Vida-Extra-a/` |
| **Render** | El servidor multijugador (y también sirve el juego) | `https://vida-extrana.onrender.com` (o el nombre que te dé Render) |

### GitHub Pages (automático)

`.github/workflows/pages.yml` compila el cliente, pasa las pruebas y lo publica cada vez que se sube código a `main`.
Para activarlo (una sola vez): **Settings → Pages → Build and deployment → Source: «GitHub Actions»**.

Variables opcionales en **Settings → Secrets and variables → Actions → Variables** (después, vuelve a lanzar el flujo en la pestaña *Actions*):

| Variable | Valor |
| --- | --- |
| `VITE_SUPABASE_URL` | URL del proyecto de Supabase (cuentas en la nube) |
| `VITE_SUPABASE_ANON_KEY` | Clave *anon public* de Supabase (es pública por diseño) |
| `VITE_API_URL` | Dirección del servidor de Render (multijugador) |

Nunca pongas ahí la clave *service_role*.

### Multijugador en Render

1. Prepara Supabase (sección [Cuentas y guardado en la nube](#cuentas-y-guardado-en-la-nube-supabase)), incluida la migración `002_multijugador.sql`.
2. En [render.com](https://render.com) (entrando con GitHub): **New → Blueprint** → elige este repositorio. Render lee `render.yaml`.
3. Rellena las variables que pide: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. `CLIENT_ORIGIN` ya viene con la dirección de GitHub Pages.
4. Cuando termine el despliegue, copia la dirección del servicio y ponla como variable `VITE_API_URL` en GitHub (tabla de arriba).

El plan gratuito de Render se duerme tras 15 minutos sin jugadores: la primera conexión tarda alrededor de un minuto (el juego muestra «Despertando el servidor…»).

Sin Supabase, el servidor también funciona: admite jugadores sin cuenta y guarda los mundos en memoria (se pierden al reiniciarse). Sirve para probar.

## Ejecutar en Linux

### Requisitos

- **Node.js 20 o superior** (probado con Node 22) y npm.
  - Con [nvm](https://github.com/nvm-sh/nvm): `nvm install 22 && nvm use 22`
  - En Debian/Ubuntu: `sudo apt install nodejs npm` (comprueba la versión con `node -v`).
- Un navegador moderno con WebGL: Chrome, Chromium, Firefox o Edge. También funciona en Windows y macOS.

### 1. Instalar dependencias

```bash
cd vida-extrana
npm install
```

npm instala las dependencias de los tres paquetes (`client`, `server` y `shared`) porque el proyecto usa *npm workspaces*.

### 2. Configurar las variables de entorno (opcional)

```bash
cp .env.example .env
```

Sin variables de Supabase el juego funciona en **modo invitado** (guardado en el navegador). Para activar las cuentas en la nube sigue la sección [Cuentas y guardado en la nube](#cuentas-y-guardado-en-la-nube-supabase).

### 3. Modo desarrollo

Abre dos terminales:

```bash
# Terminal 1 · cliente con recarga en caliente (http://localhost:5173)
npm run dev
```

```bash
# Terminal 2 · servidor (http://localhost:3001). En la Fase 1 es opcional.
npm run dev:server
```

Después abre **http://localhost:5173** en el navegador. Vite redirige `/api` y `/socket.io` al servidor. Como Vite escucha en todas las interfaces, también puedes abrir el juego desde otro equipo de tu red local con la dirección que muestra la terminal (`Network: http://192.168.x.x:5173`).

### 4. Modo producción

```bash
npm run build      # compila el cliente en client/dist
npm start          # el servidor sirve el juego en http://localhost:3001
```

### 5. Pruebas

```bash
npm test
```

Hay 39 pruebas automáticas (Vitest):

- proyección isométrica y las 8 direcciones;
- determinismo de la ciudad y ausencia de objetos solapados;
- que todas las puertas de los edificios sean alcanzables;
- la búsqueda de rutas A\*;
- las colisiones;
- que el tráfico funcione durante dos minutos simulados sin atascos;
- el catálogo de peinados y ropa;
- la construcción: casas prefabricadas sin solapes y con todas las habitaciones accesibles, paredes que bloquean y puertas que no, y que ningún terreno en venta pise un edificio;
- las validaciones de cuenta y los mensajes de error;
- la sincronización con la nube entre dos dispositivos: subida, descarga, conflictos, borrados, importación de mundos de invitado y que otro usuario no pueda ver tus mundos (con un simulador de Supabase).

Además, las reglas de seguridad de la base de datos se prueban en un PostgreSQL real y desechable (requiere PostgreSQL 14 o superior instalado):

```bash
npm run test:db
```

---

## Controles

| Acción | Tecla por defecto |
| --- | --- |
| Moverse (8 direcciones) | `W` `A` `S` `D` o flechas |
| Correr | `Shift` |
| Interactuar (hablar, sentarse, entrar a trabajar, asaltar, detener a un ladrón) | `E` |
| Caminar hasta un punto (búsqueda de rutas) | Clic izquierdo sobre el terreno |
| Zoom | Rueda del ratón, `+` y `−` |
| Mover la cámara libremente | Arrastrar con el botón derecho o central |
| Volver a centrar la cámara | `Espacio` |
| Mapa (al hacer clic en él, el personaje camina hasta ese punto) | `M` o clic en el minimapa |
| Saludar, bailar, hablar | `1`, `2`, `3` |
| Menú de pausa | `Esc` |
| Trabajo (empleo actual, ascensos y bolsa de trabajo) | `J` |
| Inventario | `I` |
| Teléfono (banco, facturas, negocios, taxi, contactos, tienda en línea) | `P` |
| Relaciones | `H` |
| Elegir opción en menús y diálogos | `1`–`9` |
| Música: activar o silenciar | `N` (o el botón de la nota en la barra inferior y en el menú principal) |
| Construir en tu terreno / panel de propiedades | `B` |
| Girar mueble · deshacer · eliminar (en construcción) | `R` · `Ctrl+Z` · `Supr` |
| Chat | `Enter` (avisa de que llega con el multijugador) |

Puedes cambiar todas las teclas en **Configuración → Controles**. Los cambios se guardan en el navegador.

### En celular y tableta

El juego detecta las pantallas táctiles y muestra controles propios:

| Acción | Gesto |
| --- | --- |
| Moverse | Joystick (abajo a la izquierda); empújalo hasta el borde para correr |
| Caminar hasta un punto o hablar con un vecino | Tocar el suelo o al vecino |
| Interactuar (la tecla E) | Botón naranja **E** (abajo a la derecha) o tocar el aviso en pantalla |
| Mover la cámara | Arrastrar con un dedo |
| Zoom | Pellizcar con dos dedos |
| Saludar, bailar, hablar, centrar la cámara, pantalla completa | Botones redondos junto al botón E |
| Inventario, trabajo, construir, relaciones, teléfono, mapa, pausa | Barra inferior |

Se juega mejor con el teléfono en horizontal.

**Modo ligero** (automático en celulares, tabletas y equipos con 4 GB de memoria o menos; se puede forzar con `?ligero=1` o desactivar con `?ligero=0`): 320 vecinos en lugar de 800, 28 aspectos de vecinos en vez de 96, menos coches y colores de coche, edificios lejanos liberados de la memoria (se regeneran al acercarse), sombras del suelo a media resolución y menos sectores cargados alrededor de la cámara. Reduce la memoria gráfica de unos 320 MB a unos 140 MB y evita que el navegador del teléfono cierre la pestaña. Ajustes en `client/src/systems/Touch.js`. La interfaz respeta las zonas seguras de los teléfonos con muesca.

---

## Estado del proyecto

### ✅ Terminado (Fase 1)

**Motor isométrico**
- Proyección 2:1 con baldosas de 64×32 px.
- Ordenación por profundidad, con corrección para que personajes y objetos queden bien colocados frente a los edificios grandes.
- Carga por sectores de 16×16 baldosas: el suelo, las sombras y los objetos se crean y se liberan según lo que ve la cámara.

**Arte procedural original**
- Un raycaster ortográfico propio (`client/src/art/raycaster.js`) modela en 3D y rasteriza en pixel art:
  - 13 tipos de edificio, con techos a dos aguas o planos, ventanas, balcones, toldos y rótulos escritos con una fuente bitmap propia;
  - árboles, mobiliario urbano y 6 modelos de vehículo en 8 direcciones.
- Los suelos (césped, aceras con bordillo, asfalto con líneas y pasos de cebra, plazas, agua, arena, aparcamientos, parterres, cancha y campo) se pintan píxel a píxel.
- El arte se genera en Web Workers mientras se muestra una barra de progreso.
- No se usan recursos de terceros, y cualquier sprite se puede sustituir por un PNG (ver [Sustituir sprites](#sustituir-sprites-por-arte-propio)).

**Personajes chibi por capas** (`client/src/art/characterArt.js`)
- Pixel art 2D dibujado píxel a píxel con las proporciones del diseño de referencia: unos 22 px de alto, cabeza y pelo de 17×15 px, cuerpo de 7 px de ancho, ojos de 1×2 px y mejillas sonrosadas.
- 5 vistas dibujadas (frente, ¾ frente, perfil, ¾ espalda y espalda); las otras 3 direcciones se obtienen por espejo.
- Género (mujer u hombre): cambia el catálogo de peinados y detalles de la cara (pestañas y labios).
- **113 peinados** (60 de mujer y 53 de hombre) generados por combinación de largo, flequillo, volumen, recogido, adornos y laterales rapados (`client/src/art/hairStyles.js`), cada uno con nombre y miniatura en el editor.
- **Armario** (`client/src/art/wardrobe.js`): 10 prendas iniciales gratuitas y 15 más con precio que aparecen bloqueadas en el editor; se comprarán en la tienda «Moda Urbana» con la economía de la fase 6 (`grantClothing()` en `SaveSystem.js` ya registra las compras).
- Capas: piel (7 tonos), ojos, ropa con 4 estampados, calzado y 7 accesorios (gafas, gorra, gorro de lana, lazo, audífonos, mochila y bufanda).
- Animaciones: reposo con parpadeo, caminar, correr, sentarse (con las piernas colgando del banco), saludar, hablar y bailar.

**Movimiento y colisiones**
- Movimiento con WASD relativo a la pantalla, con colisión círculo-cuadrícula que desliza contra las paredes.
- Clic para ir a un punto: A\* en 8 direcciones con suavizado de la ruta.
- Los coches bloquean el paso al jugador.

**Ciudad de Villa Aurora** (250×250 baldosas, 64 manzanas, 160 edificios)
- Colonias residenciales de varios tipos: casas con jardín, colonias populares de casas pequeñas, residencias de lujo con alberca y condominios de torres.
- Distritos de rascacielos, dos grandes plazas cívicas con monumento y fuentes, dos megacentros comerciales, mercados con puestos, centros cívicos (policía y biblioteca), hotel, bancos y farmacias.
- 14 terrenos a la venta repartidos por la ciudad.
- Los edificios lejanos se generan al acercarse, para que el arranque siga siendo rápido.
- Departamentos, oficinas, escuela, hospital con helipuerto, gimnasio, supermercado con aparcamiento, centro comercial, cine, cafeterías, restaurantes, panadería y tienda de ropa.
- Parque con estanque, fuente y juegos infantiles; plaza con paradas de autobús; unidad deportiva.
- Calles con semáforos, farolas, árboles y papeleras.

**Vida en la ciudad**
- Tráfico determinista con circulación por la derecha: los coches giran en las intersecciones, mantienen la distancia y ceden el paso a los peatones.
- Peatones con rutinas: pasean, se sientan en bancos, conversan entre sí y entran y salen de los edificios.
- **800 vecinos** repartidos por la ciudad (más gente en el centro, las plazas y los centros comerciales). Cada uno tiene nombre único, oficio, personalidad (alegre, tímido, gruñón, curioso, soñador o deportista), edad y barrio (`client/src/systems/NpcSocial.js`). Hay 96 aspectos distintos; la cantidad se ajusta con `NPC_COUNT` y `NPC_LOOKS` en `shared/src/constants.js`.
- **Nivel de detalle:** los vecinos fuera de cámara siguen su rutina, pero no se dibujan ni se animan y se actualizan por turnos. Las rutas usan A* ponderado. Así, 800 vecinos cuestan unos 3 ms por fotograma.
- **Hablar con los vecinos:** acércate y pulsa `E` (o haz clic sobre uno). En el diálogo puedes charlar, preguntar por un lugar (con «Llévame» para ir caminando), contar un chiste o despedirte; las respuestas dependen de su personalidad, la hora y el clima. Teclas `1`–`9` para elegir y `Esc` para salir.
- **Amistad** por vecino (desconocido → conocido → amigo → mejor amigo), guardada en cada mundo. Las relaciones completas llegan en la fase 7.
- Etiquetas de nombre al acercarte y bocadillos de texto cuando los vecinos conversan entre sí.

**Ciclo de día y noche**
- Reloj del mundo con día de la semana.
- La iluminación ambiental cambia de forma continua.
- Al anochecer se encienden las ventanas, los rótulos, las farolas (con charco de luz) y los faros de los coches.
- Las sombras proyectadas son coherentes con el sol.

**Clima**
- Despejado, nublado, lluvia, tormenta con relámpagos y niebla.
- Sombras de nubes que se desplazan por el suelo y transiciones suaves entre climas.

**Cámara**
- Seguimiento suave y zoom por pasos (1×–4×) hacia el cursor.
- Arrastre libre y límites del mapa.
- La cámara se ajusta al píxel físico para evitar temblores.
- Los edificios y árboles que tapan al jugador se vuelven semitransparentes.

**Menú principal**
- Se superpone a la ciudad animada al atardecer, con tráfico y peatones, y una cámara cinematográfica.
- *Continuar partida* y *Mis mundos* (jugar o eliminar) funcionan.
- *Crear mundo* funciona como mundo local: las opciones de red se muestran bloqueadas hasta la Fase 2.
- También funcionan *Personalizar personaje*, *Configuración* y *Créditos*.
- *Unirse a un mundo* indica que llega en la Fase 2.

**Editor de personaje**
- Nombre y apellido.
- Altura, complexión y silueta.
- Tono de piel, cabello y su color, ojos, ropa, calzado y accesorios.
- Vista previa animada que se puede girar.

**HUD compacto**
- Retrato, nombre y barrio actual.
- Hora, día, clima y temperatura.
- Minimapa isométrico y mapa grande con distritos, donde un clic lleva al personaje a ese lugar.
- Barra de herramientas, gestos e indicador de interacción.

**Guardado**
- Posición, hora, clima, tiempo jugado y amistad con los vecinos.
- Autoguardado cada 30 s, al pausar y al cerrar la pestaña.
- Siempre se guarda primero en el navegador; con cuenta, además se sube a la nube.

**Configuración**
- Teclas reasignables.
- Duración del día, zoom inicial, sombras, efectos de clima y contador de FPS.

**Servidor**
- Express sirve el cliente compilado y expone `/api/health` y `/api/info`.
- Acepta conexiones Socket.IO de diagnóstico.
- Genera el mismo mapa que el cliente, gracias al generador determinista compartido.

### ✅ Terminado (Fase 3): cuentas y guardado persistente

**Cuentas** (Supabase Auth, correo y contraseña)
- Crear cuenta con nombre de usuario único, iniciar sesión, cerrar sesión y recuperar la contraseña por correo.
- Validación en español (usuario de 3–20 caracteres; contraseña de 8 o más con letras y números) y mensajes de error traducidos.
- Panel «Mi cuenta»: nombre visible, cambio de contraseña, estado de sincronización, «Sincronizar ahora» y eliminar la cuenta (con confirmación escribiendo tu usuario).
- Modo invitado: se puede jugar sin cuenta; al registrarte, el juego ofrece pasar tus mundos de invitado a la cuenta.

**Guardado en la nube** (PostgreSQL de Supabase)
- Personaje, mundos (posición, hora, clima, tiempo jugado, amistades) y armario se guardan en tu cuenta y aparecen en cualquier dispositivo.
- Funciona sin conexión: todo se guarda primero en el navegador y se sube al recuperar Internet, con reintentos.
- Conflictos entre dispositivos: gana la versión más reciente; lo que guardas durante una sincronización nunca se pierde.
- Borrar un mundo se propaga a tus otros dispositivos.
- Indicador de estado en el menú y en el HUD: «En la nube», «Sincronizando…», «Cambios por subir» o «Sin conexión».

**Seguridad**
- Seguridad por filas (RLS) en todas las tablas: cada jugador sólo lee y modifica sus datos; los mundos sólo los ven sus miembros; sólo el dueño o un administrador los editan; nadie puede cambiar el dueño ni regalarse ropa.
- El navegador sólo usa la clave pública `anon`. La clave de servicio vive únicamente en el servidor (eliminar cuenta).
- Tablas ya preparadas para la Fase 2: miembros de mundo con roles (dueño, administrador, miembro) y estado de cada jugador por mundo.

### ✅ Terminado (Fase 4): construcción, muebles e interiores

- **Dinero inicial** configurable al crear el mundo (§ 5 000 a § 100 000), visible en el HUD.
- **Comprar terrenos**: acércate a un cartel de «Se vende» y pulsa `E`, o abre el panel de propiedades con `B`.
- **Modo construcción** (`B` dentro de tu terreno) con cuadrícula isométrica y vista previa verde/roja antes de colocar:
  - paredes y vallas arrastrando entre dos puntos; puertas y ventanas sobre cualquier borde;
  - 13 suelos (madera, mármol, alfombras, baldosa…, césped y alberca) arrastrando un rectángulo;
  - pintura de paredes en 12 colores;
  - 32 muebles y objetos de jardín (sala, cocina, baño, recámara, jardín), algunos en varios colores; `R` gira;
  - mover (gratis), eliminar (recuperas el 80 %) y deshacer (`Ctrl+Z`);
  - 3 casas prefabricadas: estudio, casa familiar con cuatro habitaciones y jardín con alberca.
- **Interiores explorables**: las paredes delanteras se recortan solas al entrar en tu casa (o eliges altas, recortadas o bajas en el modo construcción).
- Las paredes y los muebles **bloquean el paso** (teclado y búsqueda de rutas); las puertas se cruzan.
- Te puedes **sentar** en sofás, sillones, sillas, inodoro y camastros con `E`. Las lámparas, ventanas, pantallas y burós se iluminan de noche.
- **Compartir una propiedad** con otros jugadores por su nombre de usuario (requiere cuenta). Tendrá efecto al jugar juntos en el multijugador.
- Todo se guarda con el mundo, en el navegador y en la nube.

Limitación: los edificios de la ciudad (tiendas, oficinas…) siguen siendo sólo exteriores; tener interiores es parte de la Fase 6 (tiendas y trabajos).

### ✅ Interiores de los edificios y exámenes de trabajo

- **Se puede entrar a los edificios** de la ciudad (pulsa `E` en la puerta): cafeterías, panaderías, restaurantes, supermercados, mercados, farmacias, tiendas de ropa, centros comerciales, bancos, comisarías, hospitales, escuelas, oficinas, gimnasios, cines, hoteles y bibliotecas. Cada uno tiene su sala con muebles propios (estanterías, cajas registradoras, butacas y pantalla de cine, caminadoras, camillas, percheros, pupitres, cajeros automáticos…), **personal** detrás del mostrador y **clientes** que pasean o se sientan.
- **Dentro se hace todo:** en el mostrador se compra, se usan los servicios (banco, hotel, consulta, cine, gimnasio…), se pide trabajo, se entra a trabajar y, si eres ladrón, se **asalta la caja**. Además puedes sentarte a comer en las mesas, ver la película en las butacas, correr en las caminadoras, ducharte en el gimnasio, tumbarte en una camilla, leer en la biblioteca, tomar una clase o usar los baños y el cajero automático.
- Se sale caminando por la puerta. Con la policía detrás no puedes esconderte en un edificio, y tras un asalto sales corriendo.
- Mientras estás dentro, la ciudad deja de dibujarse (ahorra batería), pero el reloj, las necesidades y el multijugador siguen funcionando; los demás jugadores no te ven.
- **Exámenes de trabajo:** los empleos legales piden aprobar un examen de **5 preguntas** sobre el oficio (hay que acertar **4**). Se hace desde la bolsa de trabajo (`J`) o pidiendo trabajo en el mostrador del lugar. Si suspendes, puedes repetirlo al día siguiente. Los cajeros y empleados de banco tienen además una cuenta de cambio.
- Código: `shared/src/interiors.js` (planos de los interiores, con pruebas de que nada se solapa y todo es accesible), `shared/src/exams.js` (preguntas), `client/src/scenes/InteriorScene.js` y `openExam` en `client/src/ui/CareerUI.js`.

### ✅ Muebles de la casa

- **Toca un mueble** (o acércate y pulsa `E`) para usarlo: tu personaje camina hasta él y te muestra lo que puedes hacer. Si tienes varios muebles al lado (ducha e inodoro, estufa y refrigerador…), el menú junta las opciones de todos.
- Sentarte en el inodoro te deja **usar el baño**. Sentado en un sofá o sillón aparecen sus acciones (siesta, leer…).
- Usos: cama (dormir, siesta), sofá (siesta), sillón (leer, siesta), camastro (siesta), regadera, tina, inodoro, lavabo, fregadero, refrigerador, estufa, encimera y mesa (comer, cocinar), asador, tele, computadora, librero y **ropero (cambiarse de ropa)**.

### ✅ Minijuegos de los trabajos

- Durante el turno aparece el botón **⭐ Tarea** (una al empezar y otra cada 2 horas, hasta 3 por turno). Cada tarea es un minijuego de unos segundos por ronda; cuanto mejor lo hagas, más **dinero extra** (hasta 1,5 horas de sueldo por tarea). Mientras juegas, el reloj va a velocidad normal.
- Un minijuego por trabajo:
  - **Barista**: preparar pedidos (ingredientes en orden).
  - **Panadero**: hornear en su punto (parar la aguja en la zona dorada).
  - **Cajero**: dar el cambio.
  - **Dependiente**: colocar cada prenda en su sección.
  - **Cocinero**: memorizar la receta y repetirla.
  - **Programador**: encontrar la línea con el bug.
  - **Empleado de banco**: contar billetes.
  - **Profesor**: corregir exámenes.
  - **Médico**: elegir el tratamiento.
  - **Policía**: identificar al sospechoso.
  - **Ladrón**: forzar la caja fuerte antes de cada asalto (el botín va de ×0,6 a ×1,3).
- Se juega con el ratón, el dedo o el teclado (números `1`–`4`, `Espacio`). Con más nivel en el trabajo, algunos son más difíciles.
- Código: `shared/src/minigames.js` (rondas y pagos, con pruebas en `tests/minigames.test.js`) y `client/src/ui/Minigames.js`.

### ✅ Cárcel, fianzas y familias

- **Cárcel de Villa Aurora:** al ser arrestado entras en ella (junto a la comisaría) y empiezas en tu celda. Hay celdas con camas e inodoros, comedor, patio, **presos con uniforme naranja** con los que puedes hablar y **guardias**. Puedes caminar por dentro, pero la puerta está cerrada hasta que cumplas la condena o pagues la fianza. En la cárcel no puedes usar el móvil, el mapa ni el modo construcción.
- **Fianza:** la pagas tú (panel de arriba o mostrador del guardia) o **pides ayuda**: tus amigos vecinos y tu pareja pueden pagarla (según cómo os llevéis, una vez por condena) y, en línea, los demás jugadores reciben un aviso para pagarla. También se puede pagar desde la lista de jugadores o visitando la cárcel (comisaría → «Visitar la cárcel» → guardia).
- **Parejas entre jugadores en línea** (con aceptación de la otra persona): pareja (hace falta romance: coquetear, besar…), **pedir matrimonio con un anillo de compromiso** (centro comercial o tienda en línea; se gasta al aceptar), **boda** (§ 2.000) y **bebés** (hasta 4, cada pocos días). También se puede terminar la relación. Las parejas y los hijos se guardan en el mundo y se ven en la lista de jugadores.
- **Hijos:** también con una pareja vecina con la que estés casado («Tener un bebé»). Viven en tu casa: cuando estás allí aparecen y pasean (bebés, niños y adolescentes según los días que tengan) y puedes **jugar con ellos** (`E`). Se listan en el panel de Relaciones.
- Código: `shared/src/family.js`, plano `jail` en `shared/src/interiors.js`, eventos `rel:*` y `bail:*` en `server/src/multiplayer.js`, `client/src/systems/Family.js`.

### ✅ Terminado (Fase 2): multijugador

- **Mundos en línea** («Crear mundo» → *Mundo en línea*): código de invitación (`ABCD-2345`), **enlace de invitación** (`?unirse=CÓDIGO`), contraseña opcional, máximo de jugadores (2–16) y permisos de construcción. «Unirse a un mundo» con código y contraseña; «Mis mundos» lista también los mundos en línea.
- **Roles:** dueño, administradores (los nombra el dueño desde la lista de jugadores) e invitados.
- **Sincronización:** el servidor recibe tu posición 10 veces por segundo, la **valida** (no se puede atravesar edificios ni moverse más rápido que corriendo) y envía instantáneas a los demás, que te ven moverse con **interpolación** suave. Viajes en autobús, taxi, cárcel u hospital se comprueban aparte.
- **Reloj y clima compartidos** (los marca el servidor). Dormir, trabajar o la cárcel aceleran el tiempo sólo para ti.
- **Chat del mundo** (`Enter` o el botón de chat) con burbujas sobre los personajes y límite contra el spam.
- **Lista de jugadores** (botón arriba en el centro) con el código, botones para copiar o compartir el enlace y el estado de la conexión.
- **Construcción compartida:** los terrenos y las casas son de quien los compra; los demás los ven en tiempo real pero no pueden cambiarlos (salvo si los compartes).
- **Interacciones entre jugadores** (toca a otro jugador o pulsa `E` a su lado): saludar, chocar los cinco, abrazar, bailar juntos, coquetear y besar, **con aceptación** (el otro ve «Aceptar / Rechazar»), y **transferencias de dinero**.
- **Reconexión automática** si se corta la conexión, y si entras con la misma cuenta desde otro dispositivo se cierra la sesión anterior.
- Cada jugador guarda sus datos (dinero, necesidades, inventario, trabajo, relaciones) en el servidor, con su cuenta.
- Código: `server/src/multiplayer.js` (salas), `server/src/store.js` (Supabase o memoria), `shared/src/net.js` (reglas compartidas), `client/src/systems/Net.js` y `client/src/systems/Multiplayer.js`. Pruebas: `tests/multiplayer.test.js` (dos clientes reales) y `supabase/tests/020_multijugador_test.sql`.

### ✅ Música

- **Banda sonora original** compuesta en tiempo real con Web Audio (`client/src/systems/Music.js`): no usa archivos ni música de terceros.
- **Cambia según el momento:** menú (soñadora), día (lo-fi relajado), noche (tranquila), lluvia (serena, sin batería) y **persecución policial** (tensa y rápida). Pasa de un ambiente a otro con un fundido al empezar el compás.
- Acordes, bajo, batería suave, reverberación y una melodía que se genera por frases (A A B A) y se renueva cada 16 compases.
- **Se puede quitar o bajar:** Configuración → Sonido (interruptor y volumen), tecla `N`, o el botón de la nota en la barra inferior y en el menú principal. Silenciada no consume batería: el audio se suspende. También se pausa cuando cambias de pestaña.

### ✅ Terminado (Fase 5): necesidades, estados de ánimo, inventario e interacciones

- **8 necesidades** (hambre, sed, energía, higiene, diversión, social, baño y salud) que bajan con el tiempo de juego, más rápido al correr o trabajar y más despacio al dormir. Se ven abajo a la izquierda (se pueden plegar).
- **Estado de ánimo** según la peor necesidad: radiante, feliz, bien, hambriento, agotado, aburrido, solo, enfermo… Influye en el sueldo de cada turno (de −20 % a +15 %) y en si los vecinos aceptan tus interacciones.
- **Consecuencias:** con la energía a 0 te desmayas y duermes donde estés; con la vejiga a 0, accidente (higiene a 0); con la salud a 0, la ambulancia te lleva al hospital (§ 500). Muy cansado caminas más lento.
- **Muebles de tu casa con actividades** (pulsa `E` junto a ellos): cama (dormir hasta llenar la energía o siesta), regadera y tina, inodoro, lavabo y fregadero (lavarse, beber agua), refrigerador (bocadillo), estufa (cocinar), asador, televisión, computadora y librero. Mientras duran, el tiempo pasa más rápido y puedes parar cuando quieras.
- **Actividades en la ciudad:** gimnasio (ejercicio), hospital (consulta), cine, hotel, biblioteca, baños de cafeterías, restaurantes y centros comerciales, fuentes (beber), columpios y toboganes, canchas de básquet.
- **Inventario** (`I`, 16 huecos de hasta 10 unidades): comida, bebida, medicina, libros y regalos. Se come y se bebe desde el inventario.
- Lógica en `shared/src/needs.js` y `shared/src/items.js`; cliente en `systems/Life.js` y `ui/LifeUI.js`.

### ✅ Terminado (Fase 6): economía, tiendas, facturas, negocios, transporte y teléfono

- **Tiendas** en cafeterías, panaderías, restaurantes, supermercados, mercados, farmacias, centros comerciales, librerías, kioscos, puestos callejeros y máquinas expendedoras. Puedes comprar para llevar o **comer en el local**.
- **Tienda de ropa:** compra las 15 prendas de pago y cámbiate en el **probador**.
- **Banco** (teléfono o ventanilla del banco): depositar y retirar, interés diario del 0,2 % y movimientos. El dinero del banco está a salvo de las multas.
- **Facturas semanales** cada lunes por tus propiedades (luz según aparatos y lámparas, agua según baño y cocina, internet si tienes tele o computadora, predial según el valor). Tienes 3 días para pagar; después hay un 10 % de recargo por día y, a los 5 días de retraso, **te cortan la luz** (sin tele, computadora, estufa ni refrigerador).
- **Negocios propios:** compra cafeterías, panaderías, restaurantes, tiendas, farmacias, mercados, gimnasios, supermercados, cines u hoteles de la ciudad. Depositan ganancias en tu cuenta cada día; se pueden mejorar (3 niveles, +30 % por nivel) o vender.
- **Transporte público:** 32 paradas de autobús por toda la ciudad (pasaje § 12, el reloj avanza según la distancia) y **taxi** a cualquier punto del mapa desde el teléfono.
- **Teléfono** (`P`): banco, facturas, negocios, contactos, taxi, autobús, tienda en línea (entrega inmediata al inventario, § 25 de envío) y trabajo.
- **Transferencias:** puedes dar dinero a tus vecinos desde la conversación. Las transferencias entre jugadores llegan con el multijugador (Fase 2).
- Lógica en `shared/src/economy.js`; cliente en `systems/Economy.js` y `ui/PhoneUI.js`.

### ✅ Terminado (Fase 7): relaciones

- **Amistad** (desconocido → conocido → amigo → mejor amigo) y **romance** (0–100) con cada vecino, más el estado de pareja: **novios → prometidos → casados**.
- **Interacciones con aceptación mutua** («Interactuar…» en la conversación): chocar los cinco, abrazar, coquetear, tomar de la mano y besar. El vecino acepta o rechaza según la amistad, el romance, su personalidad (los tímidos y los gruñones son más difíciles, los soñadores más románticos), la hora y **tu estado de ánimo**. Un rechazo baja la relación.
- **Pasos de pareja:** pedir que sea tu pareja, pedir matrimonio (hace falta un **anillo**, § 5 000 en el centro comercial), celebrar la boda (§ 2 000) y terminar la relación. Si tienes pareja y coqueteas con otra persona, tu pareja se entera. Si pasáis 3 días sin veros ni llamaros, el romance se enfría.
- **Actividades juntos:** invita a un vecino a pasear, tomar un café, comer, ir al cine, entrenar o a una cita. Te acompaña por la ciudad (también en autobús y taxi) y, en la puerta del lugar, hacéis la actividad juntos.
- **Regalos** (flores, bombones, peluches, perfume…) y dinero. Los regalos románticos suben el romance.
- **Llamadas y quedadas** desde los contactos del teléfono: llamar sube tu necesidad social; «Quedar» hace que el vecino venga a buscarte.
- **Vivir en pareja:** al casarte, tu pareja vive en tu casa. Cuando entras, la encuentras allí y te sientes menos solo.
- **Panel de relaciones** (`H`) con barras de amistad y romance y botones para llamar, quedar y ubicar a cada persona.
- Lógica en `shared/src/relations.js`; cliente en `systems/Relations.js`.

### ✅ Terminado (adelanto de la Fase 6): trabajos, ladrones, policía y cárcel

- **Bolsa de trabajo** (`J` o el botón del maletín): 10 empleos legales (barista, panadero, cajero, dependiente de moda, cocinero, programador, empleado de banco, profesor, médico y policía), cada uno con su edificio en la ciudad, horario diario y **4 niveles** con sueldo creciente (de § 40/h a § 230/h).
- **Turnos de trabajo:** ve a la puerta de tu lugar de trabajo en tu horario y pulsa `E`. Entras al edificio, el tiempo pasa rápido y cobras por hora; completar el turno da un 10 % extra. Puedes salir antes y cobrar lo trabajado. Cada turno completo cuenta para **ascender**.
- **Carrera de ladrón** (ilegal, 4 niveles: carterista → ladrón de tiendas → atracador → cerebro criminal):
  - **Robar carteras** desde el diálogo con un vecino.
  - **Asaltar tiendas** (supermercado, mercado, farmacia, ropa, cafetería, panadería, restaurante) y **bancos**: quédate junto a la puerta hasta que se llene la barra. El banco hace saltar la alarma al empezar y exige el nivel 2. Cada sitio queda en alerta unos días.
  - El botín crece con el nivel y los golpes salen más rápido.
- **Policía:** 30 agentes uniformados patrullan la ciudad. Al delinquir ganas **estrellas de búsqueda** (1 a 5, visibles en el HUD). Los agentes te persiguen corriendo y llegan refuerzos. Si te alejas de ellos, pierdes estrellas poco a poco.
- **Cárcel:** si te atrapan, pagas una multa y cumples una condena según tus estrellas (el tiempo pasa rápido). Puedes salir antes pagando la **fianza**. La policía no contrata a nadie arrestado en los últimos 3 días.
- **Ladrones entre los vecinos:** 1 de cada 50 vecinos es un ladrón (sudadera, gorro y antifaz). De vez en cuando roba a otro vecino y huye corriendo («¡Al ladrón!»). Los agentes cercanos lo persiguen y lo arrestan, y el ladrón desaparece un rato en el calabozo. En el minimapa salen en rojo los ladrones y en azul los agentes.
- **Tú también puedes atraparlos:** alcanza a un ladrón en huida y pulsa `E` (§ 100 de recompensa, o § 300+ si eres policía). Como policía, además, puedes **pedir la identificación** a los vecinos y destapar a ladrones.
- La lógica está en `shared/src/careers.js`, con pruebas en `tests/careers.test.js`. En el cliente: `systems/Careers.js` (turnos, asaltos, cárcel), `systems/Police.js` (agentes, persecuciones, ladrones vecinos) y `ui/CareerUI.js`. Se guarda con el mundo (`career` y `crime`) en el navegador y en la nube.

Pendiente para más adelante: coches patrulla.

### ⏳ Pendiente (por fases)

| Fase | Contenido | Estado |
| --- | --- | --- |
| 2 | Mundos privados en el servidor, códigos y enlaces de invitación, contraseña, sincronización de posiciones y animaciones, interpolación de jugadores remotos, chat del mundo, lista de jugadores, reconexión automática | ✅ Terminada (ver «Multijugador») |
| 5 | Necesidades, estados emocionales, inventario e interacciones con objetos | ✅ Terminada |
| 6 | Economía, trabajos y salarios, tiendas, facturas, transferencias, negocios propios, transporte público y teléfono virtual | ✅ Terminada (transferencias entre jugadores con la Fase 2) |
| 7 | Relaciones (de desconocidos a casados), actividades compartidas, interacciones físicas con aceptación mutua | ✅ Terminada (con vecinos; entre jugadores con la Fase 2) |
| 8 | Optimización (atlas de texturas para reducir *draw calls*, caché del arte generado en IndexedDB), seguridad, pruebas de extremo a extremo y publicación | Pendiente |

El botón de chat sólo funciona en los mundos en línea.

---

## Estructura del proyecto

```
vida-extrana/
├── client/                    Cliente web (Phaser 3 + Vite)
│   ├── index.html
│   ├── vite.config.js
│   ├── public/assets/manifest.json   Sustitución de sprites por PNG propios
│   ├── dev/                   Galerías de arte para desarrollo (/dev/art.html, /dev/chars.html, /dev/props.html)
│   └── src/
│       ├── main.js            Configuración de Phaser
│       ├── art/               Generación procedural de pixel art
│       │   ├── raycaster.js       Raycaster isométrico (cajas, prismas, elipsoides, cápsulas, cilindros)
│       │   ├── groundArt.js       Baldosas de suelo
│       │   ├── buildingArt.js     Edificios
│       │   ├── propArt.js         Vegetación, mobiliario y vehículos
│       │   ├── characterArt.js    Personajes por capas, poses y animaciones
│       │   ├── pixelFont.js       Fuente bitmap 5×7 para rótulos
│       │   ├── art.worker.js      Worker de generación
│       │   └── ArtService.js      Pool de workers, registro de texturas y sustituciones
│       ├── world/WorldRenderer.js Sectores, suelo, sombras, objetos, profundidad, luces y oclusión
│       ├── entities/          Character (base), Player
│       ├── systems/           Ajustes, entrada, reloj, iluminación, clima, cámara, tráfico, peatones, vecinos
│       │   ├── SaveSystem.js      Caché local por cuenta (o invitado) y cambios pendientes
│       │   ├── Sync.js            Sincronización local ↔ nube y resolución de conflictos
│       │   └── Cloud.js           Cuentas y acceso a Supabase
│       ├── dev/fakeSupabase.js    Simulador de Supabase para desarrollo y pruebas
│       ├── scenes/            BootScene (carga) y WorldScene (menú y juego)
│       ├── ui/                Menú principal, HUD, editor, ajustes, pausa, notificaciones
│       └── styles/main.css
├── supabase/
│   ├── migrations/001_fase3_cuentas.sql   Tablas, disparadores y reglas de seguridad (RLS)
│   └── tests/                 Pruebas de seguridad en PostgreSQL (npm run test:db)
├── server/                    Servidor Node.js (Express + Socket.IO)
│   └── src/index.js
├── shared/                    Lógica común cliente/servidor (sin dependencias gráficas)
│   └── src/
│       ├── constants.js       Tamaños, tipos de suelo, velocidades
│       ├── iso.js             Conversión cuadrícula ↔ pantalla, direcciones
│       ├── mapgen.js          Generador determinista de la ciudad
│       ├── pathfinding.js     A* con montículo binario y suavizado de rutas
│       ├── collision.js       Colisión círculo-cuadrícula
│       ├── traffic.js         Simulación de tráfico por carriles
│       └── rng.js             PRNG y ruido
├── tests/shared.test.js
├── .env.example
└── package.json               Workspaces y scripts
```

### Decisiones de arquitectura

- **La lógica compartida vive en `shared/`.** El mapa, las colisiones, la búsqueda de rutas y el tráfico no dependen de Phaser. Así, el servidor de la Fase 2 podrá validar movimientos y simular el tráfico con exactamente el mismo código que el cliente.
- **El arte es procedural y se puede sustituir.** Cada sprite tiene una clave estable (por ejemplo `building:house` o `prop:bench`). `ArtService` busca primero un PNG en `manifest.json` y, si no lo encuentra, lo genera en un worker.
- **La iluminación usa tinte por sprite.** No se aplica una capa global oscura; cada sprite se tiñe. Así, las ventanas encendidas y las farolas (capas aditivas) respetan la oclusión entre objetos.
- **Las claves privadas no llegan al cliente.** Sólo las variables con prefijo `VITE_` se exponen al navegador. La clave de servicio de Supabase se usará únicamente en el servidor.

---

## Cuentas y guardado en la nube (Supabase)

Supabase tiene un plan gratuito que basta para este juego (no pide tarjeta). Pasos:

1. Crea una cuenta en [supabase.com](https://supabase.com) y un proyecto nuevo (elige la región más cercana).
2. En el proyecto, abre **SQL Editor**, pega el contenido de `supabase/migrations/001_fase3_cuentas.sql` y pulsa **Run**. Después haz lo mismo con `supabase/migrations/002_multijugador.sql`. Crean las tablas, los disparadores y las reglas de seguridad, y se pueden ejecutar más de una vez sin problema.
3. En **Authentication → URL Configuration**, pon en *Site URL* la dirección donde se juega (por ejemplo `https://zaytencostudios.github.io/Vida-Extra-a/`) y añade en *Redirect URLs* todas las direcciones desde las que se juega (GitHub Pages, Render y `http://localhost:5173` para desarrollo). Los enlaces de confirmación y de recuperar contraseña vuelven ahí.
4. (Opcional) En **Authentication → Providers → Email** decide si quieres exigir la confirmación por correo. Si la desactivas, la cuenta se puede usar al instante.
5. En **Project Settings → API** copia los valores al archivo `.env` de la raíz del proyecto:

   ```bash
   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
   VITE_SUPABASE_ANON_KEY=la-clave-anon-public
   SUPABASE_URL=https://tu-proyecto.supabase.co        # sólo servidor
   SUPABASE_SERVICE_ROLE_KEY=la-clave-service_role   # sólo servidor: mundos en línea y eliminar cuentas
   ```

6. Reinicia `npm run dev` (o vuelve a ejecutar `npm run build`). El botón de cuenta aparece arriba a la derecha del menú principal.

La clave `anon` es pública por diseño: la protección la dan las reglas de seguridad de la base de datos. La clave `service_role` **nunca** debe llevar el prefijo `VITE_` ni subirse al repositorio (`.env` ya está en `.gitignore`).

**Probar sin un proyecto de Supabase:** en modo desarrollo abre `http://localhost:5173/?cloud=fake`. Usa un simulador local de Supabase con las mismas reglas de acceso, guardado en el navegador. Sirve para probar el registro, el inicio de sesión y la sincronización entre «dispositivos» (borra la caché del juego en la consola y vuelve a iniciar sesión). No se incluye en la versión de producción.

## Sustituir sprites por arte propio

1. Copia tu PNG en `client/public/assets/` (por ejemplo `client/public/assets/props/banco.png`).
2. Añade una entrada en `client/public/assets/manifest.json`:

```json
{
  "overrides": {
    "prop:bench": { "file": "props/banco.png", "originX": 32, "originY": 40 }
  }
}
```

`originX` y `originY` indican el píxel de la imagen que corresponde a la esquina superior de la huella del objeto. En los vehículos, corresponden al centro.

Las claves disponibles son `building:<tipo>`, `tree:<tipo>`, `prop:<tipo>` y `vehicle:<modelo>`. Los tipos posibles están en `shared/src/mapgen.js` y en `client/src/art/propArt.js`.

---

## Limitaciones conocidas

- **Rendimiento.**
  - Cada edificio usa su propia textura, así que hay varios cientos de *draw calls*. En equipos con GPU va con fluidez, pero en navegadores sin aceleración gráfica (renderizado por software) los FPS bajan mucho.
  - La lógica del juego cuesta alrededor de 1 ms por fotograma (medido).
  - Los atlas de texturas están previstos para la Fase 8.
- **Primera carga.** El arte de toda la ciudad se genera al arrancar: unos segundos, según los núcleos de la CPU. En la Fase 8 se guardará en caché en IndexedDB.
- **Efectos de sonido.** Hay música, pero todavía no hay efectos de sonido (pasos, coches, puertas).
- **Economía validada a medias.** En los mundos en línea el servidor valida el movimiento, los terrenos y las transferencias, pero el dinero de cada jugador, sus compras y sus necesidades se calculan en su navegador. La ropa comprada en tienda se guarda en el dispositivo.
- **Vecinos en línea.** En un mundo en línea cada jugador simula los vecinos, el tráfico y la policía en su navegador (con la misma semilla y la misma hora, así que se parecen, pero no son idénticos).
- **Interiores.** Los edificios tienen interior, pero las casas y los edificios de departamentos de los vecinos no se pueden visitar. Trabajar o dormir se muestran con un panel.
