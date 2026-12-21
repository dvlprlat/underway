# Maquetas de 013 (correos de avance). Datos ficticios y marca neutra (T153). Correr aquí: python3 generar.py
# Las páginas usan el estilo de 012 (se lee su CSS de ../../012-admin-guiada/maquetas/generar-admin.py); los correos, el de
# las plantillas de 011 (tablas y estilos en línea).
import re

CSS = re.search(r"CSS='''(.*?)'''", open('../../012-admin-guiada/maquetas/generar-admin.py', encoding='utf-8').read(), re.S).group(1)
CSS += '.ck{display:flex;gap:12px;align-items:flex-start;margin-top:18px;font-weight:600}.ck input{width:20px;height:20px;accent-color:var(--vink);margin-top:2px;flex:none}.ck small{display:block;font-weight:400;color:var(--muted);font-size:.875rem}.solo{max-width:600px;margin:56px auto}.solo h1{font-size:2rem;margin-bottom:14px}.stk{display:grid;gap:12px;margin-top:22px;justify-items:start}'


def pag(f, t, nav, cuerpo, cls='', menu=True):
    cur = lambda k: ' aria-current="page"' if k == nav else ''
    if nav in ('p', 'a'):
        links = f'<a href="#"{cur("p")}>Proyectos</a><a href="#"{cur("a")}>Administradores</a><a href="correos.html">Correos</a><a href="#">Cerrar sesión</a>'
    else:
        links = f'<a href="#">Mis proyectos</a><a href="correos.html"{cur("c")}>Correos</a><a href="#">Cerrar sesión</a>'
    nav_html = f'<nav aria-label="Portal">{links}</nav>' if menu else ''
    h = f'<header class="top"><div class="w"><img src="logo.svg" alt="Underway">{nav_html}</div></header>'
    open(f, 'w', encoding='utf-8').write(
        f'<!doctype html><html lang="es-MX"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<meta name="robots" content="noindex"><title>{t}</title><link rel="stylesheet" href="base.css"><style>{CSS}</style>{h}'
        f'<main class="w {cls}">{cuerpo}</main></html>\n')


def per(mail, d, b='', tag=''):
    return f'<div class="pe"><span><b style="font-weight:600">{mail}</b> {tag}<br><span class="m s">{d}</span></span><span class="bs">{b}</span></div>'


def proy(f, tab, cuerpo, aviso=''):
    T = [('Resumen', '#'), ('Personas', 'admin-personas.html'), ('Repositorio', '#'), ('Ajustes', 'admin-ajustes.html')]
    tabs = ''.join(f'<a href="{h}"{" aria-current=page" if n == tab else ""}>{n}</a>' for n, h in T)
    pag(f, f'Tienda en línea, {tab}', 'p',
        f'<div class="hd p"><div><p class="m"><a href="#">Proyectos</a> / Café Tres Ríos</p><h1>Tienda en línea</h1></div>'
        f'<a class="btn sec" href="#">Ver como cliente</a></div><nav class="tabs" aria-label="Secciones del proyecto">{tabs}</nav>'
        f'{aviso}{cuerpo}<div style="height:48px"></div>')


# ---------- Administración ----------

CORREOS_ON = ('<section class="box"><h2>Correos de avance</h2><p><b>Encendidos.</b> Las personas con acceso reciben un correo a '
              'las 8:00 los días con novedades: algo terminó, cambió una fecha o el avance bajó.</p><p class="h">Cada persona '
              'puede darse de baja desde el correo. Tú ves en Personas quién los recibe.</p><div class="act">'
              '<button type="button" class="btn sec">Apagar los correos</button></div></section>')
CORREOS_OFF = ('<section class="box"><h2>Correos de avance</h2><p><b>Apagados.</b> Nadie recibe correos de avance de este '
               'proyecto.</p><p class="h">Al encenderlos, el primer correo cuenta solo lo que pase desde hoy.</p><div class="act">'
               '<button type="button" class="btn">Encender los correos</button></div></section>')
AJ = ('<div class="one"><section class="box"><h2>Nombre</h2><label for="n">Nombre del proyecto</label><input id="n" type="text" '
      'value="Tienda en línea"><p class="h">Es lo que ve tu cliente.</p><div class="act"><button type="button" class="btn">Guardar '
      'nombre</button></div></section><section class="box"><h2>Dirección</h2><code class="b">avances.example.com/p/tienda-en-linea'
      '</code><p class="h">Ya no se puede cambiar: el repo y tu cliente la usan.</p></section><section class="box"><h2>Cliente</h2>'
      '<p>Café Tres Ríos</p><p class="s" style="margin-top:6px"><a href="#">Cambiar el nombre del cliente</a></p></section>'
      '{correos}<section class="box"><h2>Terminar el proyecto</h2><p>Tu cliente verá «Terminado» y la fecha de hoy. El avance se '
      'sigue recibiendo y puedes reabrirlo.</p><div class="act"><button type="button" class="btn sec">Marcar como terminado'
      '</button></div></section><details><summary>Borrar el avance guardado de una parte</summary></details></div>')
proy('admin-ajustes.html', 'Ajustes', AJ.format(correos=CORREOS_ON))
proy('admin-ajustes-apagados.html', 'Ajustes', AJ.format(correos=CORREOS_OFF),
     '<div class="al ok" role="status"><span>Apagaste los correos de avance de Tienda en línea.</span></div>')

Q = '<button type="button" class="btn dg sm">Quitar</button>'
V = '<button type="button" class="btn sec sm">Volver a invitar</button>'
proy('admin-personas.html', 'Personas',
     '<div class="two"><section class="box"><h2>Tienen acceso</h2><p class="m s" style="margin:-4px 0 14px">Último correo de '
     'avance: hoy a las 8:00, a 2 personas.</p>'
     + per('compras@example.com', 'Aún no entra. Invitación del 13 de diciembre.<br>Recibe los correos de avance.', V + Q)
     + per('direccion@example.com', 'Ya entró. Invitación del 2 de diciembre.<br>Se dio de baja de los correos el 9 de diciembre.', Q)
     + per('equipo@example.com', 'Ya entró. Invitación del 1 de diciembre.<br>Recibe los correos de avance.', Q,
           '<span class="tag">Administra el portal</span>')
     + '</section><section class="box"><h2>Invitar a alguien</h2><form><label for="e">Correo electrónico</label><input id="e" '
     'type="email" placeholder="nombre@empresa.com"><p class="h">Recibe un correo y entra con un código, sin contraseña. Solo ve '
     'este proyecto.</p><button type="button" class="btn" style="margin-top:14px">Enviar invitación</button></form></section></div>',
     '<div class="al"><span><b>No se pudo enviar el correo de avance del 15 de diciembre</b> a compras@example.com. Se intentó 3 '
     'veces. Revisa que la dirección esté bien escrita.</span></div>')

# Paso 3 del alta, con la casilla
def paso(n, est, t, c):
    return f'<section class="st"><div class="l"><span class="n {est}">{n}</span></div><div class="c"><h2>{t}</h2>{c}</div></section>'


L1 = '<p><b>Tienda en línea</b>, de Café Tres Ríos</p><p class="m s">Dirección: avances.example.com/p/tienda-en-linea.</p>'
L2 = '<p><b>cafe-tres-rios/tienda-web</b></p><p class="m s">Conectado. Se leyeron 7 partes.</p>'
pag('admin-nuevo-3.html', 'Nuevo proyecto, paso 3', 'p',
    '<div class="hd"><h1>Nuevo proyecto</h1></div>' + paso(1, 'ok', 'Cliente y nombre', L1) + paso(2, 'ok', 'Conecta el repo', L2)
    + paso(3, 'on', 'Invita a tu cliente', '<p class="m">Recibe un correo y entra con un código, sin contraseña.</p><form class="box">'
           '<label for="m">Correo de tu cliente</label><input id="m" type="email" placeholder="nombre@empresa.com"><p class="h">Solo '
           'verá este proyecto.</p><label class="ck"><input type="checkbox" checked><span>Mandar correos de avance<small>Un correo '
           'al día como máximo, solo con novedades. Cada persona puede darse de baja.</small></span></label><div class="act">'
           '<a class="btn" href="#">Enviar invitación</a></div></form><p class="s" style="margin-top:14px"><a href="#">Hacerlo '
           'después</a></p>'), 'n2')

# ---------- Persona ----------

def fila(n, c, estado, boton=''):
    return per(n + ' <span class="m" style="font-weight:400">· ' + c + '</span>', estado, boton)


INTRO = ('<div class="hd"><h1>Correos de avance</h1></div><p style="max-width:640px">Te escribimos a lo más una vez al día, a las '
         '8:00, cuando un proyecto tuyo termina algo, cambia una fecha o su avance baja. Darte de baja no te quita el acceso.</p>')
DEJ = '<button type="button" class="btn sec sm">Dejar de recibirlos</button>'
VOL = '<button type="button" class="btn sm">Volver a recibirlos</button>'
pag('correos.html', 'Correos de avance', 'c',
    INTRO + '<div class="one"><section class="box">'
    + fila('Tienda en línea', 'Café Tres Ríos', 'Los recibes', DEJ)
    + fila('Portal de citas', 'Clínica Norte', 'No los recibes desde el 9 de diciembre', VOL)
    + fila('Inventario', 'Refacciones Sur', 'Este proyecto no manda correos de avance')
    + '</section></div><div style="height:48px"></div>')
pag('correos-todos.html', 'Correos de avance, sin ninguno', 'c',
    INTRO + '<div class="al" style="max-width:720px"><span><b>No recibes correos de avance de ningún proyecto.</b> Te diste de baja '
    'de todos el 9 de diciembre.</span>' + VOL + '</div><div class="one"><section class="box">'
    + fila('Tienda en línea', 'Café Tres Ríos', 'No los recibes', VOL)
    + fila('Portal de citas', 'Clínica Norte', 'No los recibes', VOL)
    + fila('Inventario', 'Refacciones Sur', 'Este proyecto no manda correos de avance')
    + '</section></div><div style="height:48px"></div>')

pag('baja.html', 'Dejar de recibir correos', '', '<div class="box solo"><h1>¿Dejar de recibir los correos de avance de Tienda en '
    'línea?</h1><p>Seguirás pudiendo entrar a Underway y ver el avance cuando quieras.</p><form class="stk"><a class="btn" '
    'href="baja-lista.html">Dejar de recibirlos</a><a class="btn sec" href="baja-lista.html">Dejar de recibirlos de todos mis '
    'proyectos</a></form></div>', menu=False)
pag('baja-lista.html', 'Listo', '', '<div class="box solo" role="status"><h1>Listo</h1><p>Ya no recibirás correos de avance de '
    'Tienda en línea.</p><p class="m" style="margin-top:12px">Si cambias de opinión, entra al portal y elige «Correos».</p><p '
    'class="act"><a href="correos.html">Elegir qué correos recibo</a></p></div>', menu=False)
pag('baja-invalida.html', 'Enlace no válido', '', '<div class="box solo"><h1>Este enlace ya no sirve</h1><p>Para elegir qué '
    'correos recibes, entra al portal.</p><p class="act"><a class="btn" href="#">Entrar al portal</a></p></div>', menu=False)

# ---------- Correos (tablas y estilos en línea, como templates.ts) ----------
F = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
INK, MUT, RULE, VINK, VIO, GROUND, PAPER, BAND = '#121015', '#5E5868', '#D8D3DF', '#5B2FD1', '#9B6DFF', '#F3F1F5', '#FFFEFB', '#ECE8F0'


def barra(p):
    if p == 0:
        return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="10" bgcolor="{PAPER}" style="border:1.5px solid {INK};border-radius:99px;font-size:0;line-height:0">&nbsp;</td></tr></table>'
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1.5px solid {INK};border-radius:99px">'
            f'<tr><td width="{p}%" height="10" bgcolor="{VIO}" style="font-size:0;line-height:0">&nbsp;</td>'
            f'<td height="10" bgcolor="{PAPER}" style="font-size:0;line-height:0">&nbsp;</td></tr></table>')


def avance(p, hechas, total, antes=None):
    a = f' <span style="color:{MUT};font-size:15px">Antes: {antes} %</span>' if antes is not None else ''
    return (f'<p style="margin:0 0 6px;font-size:36px;line-height:44px;font-weight:700">{p} %{a}</p>{barra(p)}'
            f'<p style="margin:8px 0 24px;font-size:15px;color:{MUT}">{hechas} de {total} tareas</p>')


def h2(t):
    return f'<h2 style="margin:0 0 8px;font-size:16px;line-height:24px;font-weight:700">{t}</h2>'


def lista(items):
    return ''.join(f'<p style="margin:0 0 8px">{i}</p>' for i in items)


def correo(f, asunto, h1, cuerpo):
    pie = (f'<p style="margin:16px 0 0;font:13px/20px {F};color:{MUT};max-width:480px">Recibes este correo porque tienes acceso a Tienda '
           f'en línea en Underway. Llega a lo más una vez al día, solo cuando hay novedades.<br><a href="baja.html" '
           f'style="color:{MUT}">Dejar de recibir estos correos</a> · <a href="correos.html" style="color:{MUT}">Elegir qué correos '
           f'recibo</a></p>')
    boton = (f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:8px"><tr><td bgcolor="{VINK}" '
             f'style="border-radius:99px;padding:12px 24px"><a href="#" style="color:#ffffff;font-weight:600;text-decoration:none">'
             f'Ver el reporte</a></td></tr></table><p style="margin:20px 0 0;font-size:14px;line-height:21px;color:{MUT}">Si el botón '
             f'no funciona, copia esta dirección en tu navegador: https://avances.example.com/p/tienda-en-linea</p>')
    open(f, 'w', encoding='utf-8').write(
        f'<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<meta name="color-scheme" content="light"><title>{asunto}</title><body style="margin:0;padding:0;background:{GROUND}">'
        f'<!-- Asunto: {asunto} -->'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="{GROUND}"><tr><td align="center" style="padding:24px 12px">'
        f'<p style="margin:0 0 10px;font:600 13px {F};color:{MUT}">Asunto: {asunto}</p>'
        f'<table role="presentation" width="480" cellpadding="0" cellspacing="0" bgcolor="{PAPER}" style="width:100%;max-width:480px;border:1px solid {RULE};font-family:{F};color:{INK}">'
        f'<tr><td style="padding:20px 28px;border-bottom:2px solid {INK}"><img src="logo.svg" alt="Underway" width="140" style="display:block;border:0"></td></tr>'
        f'<tr><td style="padding:28px;font-size:16px;line-height:24px"><p style="margin:0 0 6px;font-size:14px;color:{MUT}">Tienda en línea · Café Tres Ríos</p>'
        f'<h1 style="margin:0 0 6px;font-size:22px;line-height:30px">{h1}</h1>'
        f'{cuerpo}{boton}</td></tr></table>{pie}</td></tr></table></body></html>\n')


def nov(d):
    return f'<p style="margin:0 0 20px;font-size:15px;color:{MUT}">Novedades del {d}.</p>'


TEC = f' <span style="color:{MUT}">(Técnico)</span>'
correo('correo-avance.html', 'Tienda en línea: terminó la etapa Base del sitio', 'Terminó la etapa Base del sitio',
       nov('martes 15 de diciembre') + avance(64, 128, 200, 70)
       + h2('Qué terminó') + lista(['<b>Etapa Base del sitio</b><br>Preparar el servidor' + TEC + '<br>Catálogo de productos<br>Diseño de la tienda',
                                    'Carrito de compras'])
       + '<div style="height:12px"></div>' + h2('Qué cambió')
       + lista(['El avance bajó de 70 % a 64 %. Se agregaron 32 tareas al plan.',
                'El porcentaje se calcula sobre todas las tareas: bajó porque el plan creció, no porque se deshiciera trabajo.',
                'La fecha de Tienda abierta cambió del 20 de diciembre al 10 de enero.',
                'Cupones salió del plan (8 tareas).'])
       + f'<p style="margin:12px 0 24px">Se terminaron 18 tareas desde el 7 de diciembre.</p>')
correo('correo-bajada.html', 'Tienda en línea: el avance bajó a 74 %', 'El avance bajó de 80 % a 74 %',
       nov('jueves 17 de diciembre') + avance(74, 148, 200, 80) + h2('Qué cambió')
       + lista(['Se agregaron 30 tareas al plan.',
                'El porcentaje se calcula sobre todas las tareas: bajó porque el plan creció, no porque se deshiciera trabajo.'])
       + f'<p style="margin:12px 0 24px">Se terminaron 4 tareas desde el 15 de diciembre.</p>')
correo('correo-terminado.html', 'Tienda en línea: el proyecto terminó', 'Terminamos Tienda en línea',
       nov('viernes 22 de enero') + avance(100, 214, 214, 96) + h2('Qué terminó')
       + lista(['Se cerró el 22 de enero con 214 de 214 tareas.', '<b>Etapa Tienda abierta</b><br>Pagos con tarjeta<br>Envíos a domicilio'])
       + f'<p style="margin:12px 0 24px">Se terminaron 9 tareas desde el 18 de enero.</p>')
