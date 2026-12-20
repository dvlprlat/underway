# Maquetas de 012

Referencia visual, no código para copiar: usan `style="…"`, que la política de seguridad del portal bloquea. Se abren con
doble clic; los enlaces entre ellas funcionan. Datos ficticios y marca neutra (T153): tu portal muestra la tuya.

| Archivo | Qué es | Estado |
|---|---|---|
| `admin-inicio.html` | Inicio: atención, al corriente, terminados | Te gustó; se agregan "y 1 aviso más" y "Clientes" |
| `admin-nuevo.html` | Alta, paso 2 | Te gustó; se agrega "Ver otros 14 repos" |
| `admin-proyecto.html` | Proyecto, Resumen | Te gustó |
| `admin-inicio-vacio.html` | Sin proyectos | Por aprobar |
| `admin-nuevo-1.html`, `-error`, `-cambiar` | Alta, paso 1, con errores y al corregirlo | Por aprobar |
| `admin-nuevo-2-sin-repos.html`, `admin-nuevo-2-error.html` | Paso 2 sin repos, y con un archivo faltante | Por aprobar |
| `admin-nuevo-3.html`, `admin-nuevo-listo.html` | Paso 3 y final | Por aprobar |
| `admin-proyecto-vacio.html` | Resumen sin avance, con dos avisos | Por aprobar |
| `admin-personas.html` | Personas, tras volver a invitar | Por aprobar |
| `admin-repositorio.html`, `admin-repositorio-llave.html` | Repositorio con error, y llave de envío recién creada | Por aprobar |
| `admin-ajustes.html`, `admin-confirmar.html` | Ajustes y confirmación de una acción que corta algo | Por aprobar |
| `admin-clientes.html`, `admin-administradores.html` | Listas que se usan poco | Por aprobar |

Ancho de 1080 px, como el reporte de 011 (las originales medían 1160). Una página que no existe usa la de 011.
Se regeneran con `python3 generar-admin.py`. `dm.woff2` es DM Sans (SIL OFL 1.1, © The DM Sans Project Authors).
