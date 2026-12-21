# Maquetas de 013

Referencia visual, no código para copiar: usan `style="…"`, que la política de seguridad del portal bloquea (los correos sí
llevan estilos en línea, como los de 011). Se abren con doble clic. Datos ficticios y marca neutra (T153): tu portal muestra
la tuya y, en los correos, el logo PNG de `BRAND_EMAIL_LOGO_PNG` (aquí va el SVG neutro).

Todas son nuevas y están **por aprobar**.

| Archivo | Qué es |
|---|---|
| `correo-avance.html` | Correo con una etapa terminada, una parte suelta y, en "Qué cambió", una bajada, una fecha movida y una parte que salió del plan |
| `correo-bajada.html` | Correo que sale solo porque el avance bajó 5 puntos o más |
| `correo-terminado.html` | Correo del proyecto terminado |
| `baja.html` | Lo que abre "Dejar de recibir estos correos", sin entrar al portal |
| `baja-lista.html` | Después de pulsar uno de los dos botones |
| `baja-invalida.html` | Enlace alterado, viejo o de alguien que ya no es del proyecto |
| `correos.html` | Página "Correos" del portal (con sesión): qué proyectos te mandan correos |
| `correos-todos.html` | La misma, con baja de todos los proyectos |
| `admin-ajustes.html`, `admin-ajustes-apagados.html` | Ajustes del proyecto con la sección nueva, encendida y apagada |
| `admin-personas.html` | Personas: quién recibe, quién se dio de baja, último envío y un envío fallido |
| `admin-nuevo-3.html` | Paso 3 del alta con la casilla "Mandar correos de avance" |

El asunto de cada correo va escrito arriba de él. Ancho de 1080 px en páginas, como 012; correos de 480 px. Se regeneran
con `python3 generar.py` (lee el CSS de `../../012-admin-guiada/maquetas/generar-admin.py`). `dm.woff2` es DM Sans (SIL OFL
1.1, © The DM Sans Project Authors).
