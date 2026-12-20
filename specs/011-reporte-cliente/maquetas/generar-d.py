# Genera cliente-d.html (proyecto corto) y cliente-d-largo.html. Datos ficticios.
ST={'f':('Terminado','var(--cyan)'),'e':('En desarrollo','var(--violet)'),'d':('En definición','none'),'p':('Planeado','none'),'i':('Por iniciar','none')}
dot=lambda k,t=None:f'<span class="dot" style="background:{ST[k][1]}"></span>{t or ST[k][0]}'
bar=lambda d,n,c='':f'<span class="bar{" ok" if n and d==n else ""} {c}"><i style="width:{100*d//n if n else 0}%"></i></span>'
pl=lambda n,s,p:f'{n} {s if n==1 else p}'
CSS='''.cab{position:sticky;top:0;z-index:2;background:var(--paper);border-bottom:2px solid var(--ink)}.ci{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:32px;align-items:center;padding-top:18px;padding-bottom:12px}.ci h1{font-size:1.625rem}.pr{display:grid;grid-template-columns:auto 1fr;gap:4px 18px;align-items:center}.pr>b{font-size:2.25rem;font-weight:600;letter-spacing:-.03em;grid-row:span 2;line-height:1}.tabs{display:flex;gap:28px}.tabs a{padding:8px 0 10px;min-height:44px;color:var(--ink);text-decoration:none}.tabs a[aria-current]{font-weight:600;box-shadow:inset 0 -4px var(--violet)}.cols{display:grid;grid-template-columns:1fr 1fr;gap:0 48px}.cu{padding-top:8px;padding-bottom:40px}h1{font-size:1.875rem}.mt{display:flex;justify-content:space-between;gap:20px;align-items:end;padding-bottom:18px;border-bottom:2px solid var(--ink)}.mt>p{text-align:right}h2{font-size:1.1875rem;font-weight:600;letter-spacing:-.01em;margin:40px 0 10px}
.dot{display:inline-block;width:12px;height:12px;border:1.5px solid var(--ink);border-radius:3px;margin-right:8px;vertical-align:-1px}.bar{display:block}
.sum{display:grid;grid-template-columns:auto 1fr;gap:6px 24px;align-items:center;margin-top:26px}.sum>b{font-size:2.25rem;font-weight:600;letter-spacing:-.03em;grid-row:span 2}.pz{display:flex;gap:2px;height:22px;margin:28px 0 8px}.pz i{border:1.5px solid var(--ink);border-radius:4px}.sp{display:inline-block;width:14px}strong{font-weight:600}.fa{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin:26px 0 0}.fa dt{color:var(--muted);font-size:.875rem}.fa dd{margin:0;font-weight:600}
.l{list-style:none;padding:0;border-top:1px solid var(--ink)}.l>li{display:grid;gap:4px 20px;padding:10px 0;border-bottom:1px solid var(--rule);align-items:center}.two>li{grid-template-columns:1fr auto}.now>li{grid-template-columns:1fr 160px 76px}.l small{display:block;font-size:.875rem;color:var(--muted)}.r{text-align:right}
svg{width:100%;height:auto;display:block;margin-top:6px}
.et{border-bottom:1px solid var(--ink)}.et:first-of-type{border-top:1px solid var(--ink)}.et>summary{display:grid;grid-template-columns:16px minmax(0,1fr) 132px 92px 52px;gap:4px 16px;align-items:center;padding:13px 0;min-height:0;color:inherit;font-weight:400;list-style:none}.et>summary::-webkit-details-marker{display:none}.et>summary::before{content:"";width:8px;height:8px;border:solid var(--vink);border-width:0 2px 2px 0;transform:rotate(-45deg)}.et[open]>summary::before{transform:rotate(45deg)}.et>summary:hover b{text-decoration:underline}.et b{font-weight:600}.et .fe{display:block;color:var(--muted);font-size:.875rem}
.et ul.ps{list-style:none;padding:0 0 14px 32px}.ps>li{display:grid;grid-template-columns:minmax(0,1fr) 132px 92px 52px;gap:4px 16px;padding:8px 0;border-top:1px solid var(--rule)}.ps details ul{font-size:.9375rem}
h3{font-size:.9375rem;font-weight:600;letter-spacing:0;margin:18px 0 4px}.nt{margin-top:28px}
@media print{.top,.tabs{display:none}.cab{position:static}body{background:#fff}.et::details-content{content-visibility:visible;block-size:auto}.et>summary::before{display:none}.et,li{break-inside:avoid-page}*{print-color-adjust:exact}}
@media(max-width:760px){.ci{grid-template-columns:1fr;gap:8px;padding-top:10px;padding-bottom:4px}.ci h1{font-size:1.1875rem}.ci .cl{display:none}.pr>b{font-size:1.75rem}.pr p{font-size:.8125rem}.tabs{gap:22px}.cols{grid-template-columns:1fr}.fa{grid-template-columns:1fr;gap:0;margin-top:18px}.fa div{display:flex;justify-content:space-between;gap:12px;padding:5px 0}.fa dd{text-align:right}.now>li{grid-template-columns:1fr 76px}.now .bar{grid-row:2;grid-column:1}.et>summary{grid-template-columns:16px 1fr auto}.et>summary .e{grid-column:2;font-size:.875rem}.et>summary .t{display:none}.et>summary .r{grid-row:1;grid-column:3}.et ul.ps{padding-left:0}.ps>li{grid-template-columns:1fr auto auto;font-size:.9375rem}.ps>li>:first-child{grid-column:1/-1}.two>li{grid-template-columns:1fr}.two .r{text-align:left}.ch{margin:0 -18px;overflow:hidden}}'''
def chart(pts):
    W,H,L,B,T=820,190,40,26,16; n=len(pts); X=lambda i:L+i*(W-L-56)/(n-1); Y=lambda v:T+(100-v)*(H-T-B)/100
    o=''.join(f'<path d="M{L},{Y(v):.0f}H{W-56}" stroke="#D8D3DF"/><text x="{L-8}" y="{Y(v)+4:.0f}" text-anchor="end">{v}%</text>' for v in (0,50,100))
    step=max(1,round(n/7))
    o+=''.join(f'<text x="{X(i):.0f}" y="{H-6}" text-anchor="middle">{d}</text>' for i,(d,v,_) in enumerate(pts) if (n-1-i)%step==0)
    o+=f'<polyline points="{" ".join(f"{X(i):.1f},{Y(v):.1f}" for i,(d,v,_) in enumerate(pts))}" fill="none" stroke="#5B2FD1" stroke-width="2" stroke-linejoin="round"/>'
    for i,(d,v,note) in enumerate(pts):
        if note:o+=f'<circle cx="{X(i):.0f}" cy="{Y(v):.0f}" r="4.5" fill="#FFFEFB" stroke="#5B2FD1" stroke-width="2"/><text x="{X(i):.0f}" y="{Y(v)+22:.0f}" text-anchor="start" fill="#121015">{note}</text>'
        o+=f'<circle cx="{X(i):.0f}" cy="{Y(v):.0f}" r="13" fill="transparent"><title>Semana del {d}: {v}%</title></circle>'
    o+=f'<circle cx="{X(n-1):.0f}" cy="{Y(pts[-1][1]):.0f}" r="4.5" fill="#5B2FD1"/><text x="{X(n-1)+10:.0f}" y="{Y(pts[-1][1])+5:.0f}" font-size="15" font-weight="600" fill="#121015">{pts[-1][1]}%</text>'
    return f'<div class="ch"><svg viewBox="0 0 {W} {H}" role="img" aria-label="Avance por semana: de {pts[0][1]}% a {pts[-1][1]}%" font-family="DM Sans" font-size="13" fill="#5E5868">{o}</svg></div>'
def build(f,titulo,cliente,stages,pend,facts,pts,changes,mas):
    P=[(s,p) for s in stages for p in s[2]]; cnt=[p for _,p in P if p[1] in 'fe']; D=sum(p[2] for p in cnt);T=sum(p[3] for p in cnt)
    k=lambda c:sum(p[1] in c for _,p in P); corto=len(P)<=12; et=''
    for n,fe,ps in stages:
        c=[p for p in ps if p[1] in 'fe'];d=sum(p[2] for p in c);t=sum(p[3] for p in c)
        s='f' if all(p[1]=='f' for p in ps) else 'e' if c else 'i'
        li=''.join(f'<li><div>{x}{" <span class=tag>Técnico</span>" if len(r)>0 and r[0]=="T" else ""}{"<details class=s><summary>Ver las "+str(tt)+" tareas</summary><ul><li>Primera tarea: terminada</li><li>Segunda tarea: pendiente</li></ul></details>" if a=="e" and not (r and r[0]=="T") else ""}</div><span class="s">{dot(a)}</span><span class="s">{f"{dd} de {tt}" if tt else ""}</span><span class="s r">{f"{100*dd//tt}%" if tt else ""}</span></li>' for x,a,dd,tt,*r in ps)
        et+=f'<details class="et"{" open" if corto or s=="e" else ""}><summary><span></span><span><b>{n}</b><span class="fe">{fe} · {pl(len(ps),"parte","partes")}</span></span><span class="s e">{dot(s,"Por empezar" if s=="i" else None)}</span><span class="s t">{f"{d} de {t}" if t else ""}</span><b class="r">{f"{100*d//t}%" if t else ""}</b></summary><ul class="ps">{li}</ul></details>'
    et=et.replace('<summary><span></span><span><b>','<summary><span><b>')
    now=''.join(f'<li><span>{p[0]}<small>{s[0]}</small></span>{bar(p[2],p[3])}<span class="s r">{p[2]} de {p[3]}</span></li>' for s,p in P if p[1]=='e')
    ch=''.join(f'<h3>{w}</h3><ul class="l" style="border-color:var(--rule)">{"".join(f"<li>{x}</li>" for x in xs)}</ul>' for w,xs in changes)
    base=f[:-5]; parts=f'''<div class="pz" role="img" aria-label="{k("f")} terminadas, {k("e")} en desarrollo, {k("dpi")} por empezar">{"".join(f'<i style="flex:{k(c)};background:{v}"></i>' for c,v in (("f","var(--cyan)"),("e","var(--violet)"),("dpi","var(--paper)")) if k(c))}</div><p class="s">Las {len(P)} partes del proyecto: {dot("f",pl(k("f"),"terminada","terminadas"))} <span class="sp"></span> {dot("e",str(k("e"))+" en desarrollo")} <span class="sp"></span> {dot("i",str(k("dpi"))+" por empezar")}</p>'''
    res=f'''{parts}<dl class="fa">{"".join(f"<div><dt>{a}</dt><dd>{b}</dd></div>" for a,b in facts)}</dl><div class="cols"><section><h2>Pendiente de tu parte</h2><ul class="l two">{"".join(f'<li><span>{a}<small>{b}</small></span></li>' for a,b in pend)}</ul></section><section><h2>En qué estamos trabajando</h2><ul class="l now">{now}</ul></section></div>'''
    vistas=[('','Resumen',res),('-etapas','Etapas',f'<h2>Etapas del proyecto</h2>{et}'),('-historial','Historial',f'<h2>Avance por semana</h2>{chart(pts)}<h2>Cambios</h2>{ch}<p style="margin-top:16px"><a href="#">{mas}</a></p>')]
    for suf,nom,cuerpo in vistas:
        tabs=''.join(f'<a href="{base}{x}.html"{" aria-current=page" if x==suf else ""}>{y}</a>' for x,y,_ in vistas)
        open(base+suf+'.html','w').write(f'''<!doctype html><html lang="es-MX"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>{titulo}: {nom}</title><link rel="stylesheet" href="base.css"><style>{CSS}@media(min-width:761px){{.now>li{{grid-template-columns:1fr 110px 60px}}}}body{{background:var(--paper)}}.w{{max-width:1080px}}</style><header class="top" style="background:var(--ground)"><div class="w"><img src="logo.svg" alt="Underway"><nav><a href="#">Imprimir completo</a><a href="#">Cerrar sesión</a></nav></div></header>
<div class="cab"><div class="w ci"><div><h1>{titulo}</h1><p class="m s cl">{cliente}. Actualizado el 19 de diciembre, 16:20</p></div><div class="pr"><b>{100*D//T}%</b>{bar(D,T)}<p class="s">{D} de {T} tareas, sin contar {k("dpi")} partes por empezar</p></div></div><nav class="w tabs" aria-label="Secciones del reporte">{tabs}</nav></div>
<main class="w cu">{cuerpo}<p class="m s nt">El porcentaje cuenta las tareas terminadas de las partes en desarrollo o terminadas. Puede bajar si se agregan tareas.</p></main></html>''')
    print(f,f'{D}/{T} = {100*D//T}%',len(P),'partes'); assert pts[-1][1]==100*D//T
build('cliente-d.html','Tienda en línea','Café Tres Ríos',[
('Base del sitio','20 de diciembre de 2026, antes 5 de diciembre',[('Catálogo de productos','f',5,5),('Preparar el servidor y la base de datos','e',3,4,'T')]),
('Venta en línea','Fecha por definir',[('Carrito de compras','e',5,10),('Pagos con tarjeta','e',3,10),('Envíos a domicilio','d',0,0)]),
('Después del lanzamiento','15 de febrero de 2027',[('Reportes de ventas','p',0,0),('Aplicación para el teléfono','i',0,0)])],
[('Logotipo en alta resolución','desde el 28 de noviembre'),('Fotos de los productos del catálogo','desde el 4 de diciembre')],
[('Próxima fecha','Base del sitio, 20 de diciembre'),('Últimos 7 días','6 tareas terminadas'),('Alcance, últimos 7 días','4 tareas más y 2 menos')],
[('16 nov',0,''),('23 nov',15,''),('30 nov',26,''),('7 dic',37,''),('14 dic',55,'')],
[('Semana del 14 de diciembre',['Carrito de compras: se agregaron 4 tareas','Pagos con tarjeta: se quitaron 2 tareas','Catálogo de productos: terminado']),('Semana del 7 de diciembre',['Base del sitio: la fecha pasó del 5 al 20 de diciembre'])],'Ver los cambios anteriores')
F=lambda xs:[(n,'f',t,t,*r) for n,t,*r in xs]
build('cliente-d-largo.html','Plataforma de citas y expedientes','Clínica Norte',[
('Arranque','Terminada en junio de 2026',F([('Servidor y base de datos',14,'T'),('Entrada segura para el personal',12),('Sucursales y consultorios',9)])),
('Agenda','Terminada en julio de 2026',F([('Calendario por médico',16),('Crear y mover citas',14),('Horarios y días festivos',8),('Lista de espera',7)])),
('Citas en línea','Terminada en agosto de 2026',F([('Página para reservar',15),('Confirmación por correo',6),('Cancelar y reprogramar',9),('Recordatorios por WhatsApp',11)])),
('Pacientes','Terminada en septiembre de 2026',F([('Registro de pacientes',12),('Importar los datos anteriores',18,'T'),('Buscar y unir duplicados',10)])),
('Expediente clínico','15 de enero de 2027, antes 18 de diciembre',[('Notas de consulta','f',16,16),('Historia clínica','f',13,13),('Recetas con firma','e',9,14),('Estudios y archivos','e',6,12),('Permisos por especialidad','e',4,11)]),
('Cobros y facturas','12 de febrero de 2027',[('Cobro en recepción','f',10,10),('Pago en línea','e',5,13),('Facturación electrónica','e',2,17),('Cortes de caja','p',0,0)]),
('Reportes','12 de marzo de 2027',[('Ocupación por médico','p',0,0),('Ingresos por sucursal','p',0,0),('Pacientes que no llegaron','d',0,0)]),
('Portal del paciente','9 de abril de 2027',[('Entrada del paciente','d',0,0),('Consultar citas y recetas','i',0,0),('Descargar estudios','i',0,0),('Actualizar sus datos','i',0,0)]),
('Segunda sucursal','Fecha por definir',[('Alta de la sucursal','i',0,0),('Capacitación del personal','i',0,0),('Traslado de agendas','i',0,0)])],
[('Cédulas profesionales de los médicos','desde el 1 de diciembre'),('Certificado para facturar','desde el 10 de diciembre')],
[('Próxima fecha','Expediente clínico, 15 de enero'),('Últimos 7 días','12 tareas terminadas'),('Alcance, últimos 7 días','17 tareas más')],
[('21 sep',96,''),('28 sep',100,''),('5 oct',71,'Empieza Expediente clínico: 66 tareas más'),('12 oct',74,''),('19 oct',77,''),('26 oct',80,''),('2 nov',83,''),('9 nov',86,''),('16 nov',78,'Empieza Cobros: 23 tareas más'),('23 nov',82,''),('30 nov',84,''),('7 dic',86,''),('14 dic',84,'')],
[('Semana del 14 de diciembre',['Facturación electrónica: empezó, con 17 tareas','Cobro en recepción: terminado']),('Semana del 7 de diciembre',['Expediente clínico: la fecha pasó del 18 de diciembre al 15 de enero','Historia clínica: terminada'])],'Ver los 46 cambios anteriores')
