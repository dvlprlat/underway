// Las páginas y acciones de `/admin` que existen (spec 012, contracts/rutas.md). La usan la prueba de
// frontera (`boundary.test.ts`), que la compara con los archivos que descubre, y `e2e/origen.ts`, que
// envía cada acción desde otro sitio. Toda ruta o acción nueva se agrega aquí.
//
// Solo datos, sin alias ni `$app`: `tsx` la importa tal cual.

/** Objetos reales de la base de prueba, para que una acción sin frontera de verdad hiciera algo. */
export interface SeedIds {
	/** Correo de una persona con acceso al proyecto `demo` que no ha entrado. */
	member: string;
	tokenId: string;
	specId: string;
	repoId: string;
	clientSlug: string;
}

export interface AdminAction {
	name: string;
	/** Se confirma en dos pasos (T81): sin `confirmar=si` no cambia nada. */
	confirm?: true;
	/** Campos con los que la acción haría su trabajo. */
	fields: (ids: SeedIds) => Record<string, string>;
}

export interface AdminRoute {
	/** Con `[slug]` si es de un proyecto. */
	route: string;
	actions: AdminAction[];
}

export const ADMIN_ROUTES: AdminRoute[] = [
	{
		route: '/admin',
		actions: []
	},
	{
		route: '/admin/proyectos/[slug]',
		actions: [
			{ name: 'invitar', fields: () => ({ email: 'nueva@example.com' }) },
			{ name: 'reenviarInvitacion', fields: ({ member }) => ({ email: member }) }
		]
	},
	{
		route: '/admin/proyectos/[slug]/personas',
		actions: [
			{ name: 'invitar', fields: () => ({ email: 'nueva@example.com' }) },
			{ name: 'reenviarInvitacion', fields: ({ member }) => ({ email: member }) },
			{ name: 'quitarMiembro', confirm: true, fields: ({ member }) => ({ email: member }) }
		]
	},
	{
		route: '/admin/proyectos/[slug]/repositorio',
		actions: [
			{ name: 'conectarRepo', fields: ({ repoId }) => ({ repoId }) },
			{ name: 'actualizarRepos', fields: () => ({}) },
			{ name: 'releerRepo', fields: () => ({}) },
			{ name: 'desconectarRepo', confirm: true, fields: () => ({}) },
			{ name: 'generarToken', fields: () => ({}) },
			{ name: 'revocarToken', confirm: true, fields: ({ tokenId }) => ({ tokenId }) }
		]
	},
	{
		route: '/admin/proyectos/[slug]/ajustes',
		actions: [
			{ name: 'renombrarProyecto', fields: () => ({ name: 'Otro nombre' }) },
			{ name: 'cambiarDireccion', fields: () => ({ slug: 'nueva-direccion' }) },
			{ name: 'cambiarEstado', fields: () => ({ status: 'finished' }) },
			{ name: 'reiniciarSpec', confirm: true, fields: ({ specId }) => ({ specId }) },
			{ name: 'correos-encender', fields: () => ({}) },
			{ name: 'correos-apagar', fields: () => ({}) }
		]
	},
	{
		route: '/admin/clientes',
		actions: [
			{ name: 'crearCliente', fields: () => ({ slug: 'nuevo-cli', name: 'Cliente nuevo' }) },
			{
				name: 'renombrarCliente',
				fields: ({ clientSlug }) => ({ slug: clientSlug, name: 'Otro nombre' })
			}
		]
	},
	{
		route: '/admin/administradores',
		actions: []
	},
	{
		route: '/admin/nuevo',
		actions: [
			{
				name: 'crear',
				fields: ({ clientSlug }) => ({
					clientMode: 'existing',
					clientSlug,
					name: 'Proyecto guiado'
				})
			}
		]
	},
	{
		route: '/admin/nuevo/[slug]',
		actions: [
			{
				name: 'corregir',
				fields: () => ({ name: 'Proyecto corregido', slug: 'proyecto-corregido' })
			},
			{ name: 'conectarRepo', fields: ({ repoId }) => ({ repoId }) },
			{ name: 'actualizarRepos', fields: () => ({}) },
			{ name: 'releerRepo', fields: () => ({}) },
			{ name: 'generarToken', fields: () => ({}) },
			{ name: 'invitar', fields: () => ({ email: 'nueva@example.com' }) }
		]
	}
];
