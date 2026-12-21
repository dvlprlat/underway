// Formularios enviados desde otro sitio (spec 012, T013; quickstart §5, FR-052): cada acción de
// `/admin`, con la sesión de un administrador y `Origin` ajeno, responde 403 y no cambia nada. Solo en
// local y contra `preview`, porque en desarrollo SvelteKit no revisa el origen:
//
//   pnpm db:migrate:local && pnpm build
//   AVANCES_ENV_FILE=.dev.vars.e2e pnpm preview        (4173)
//   pnpm exec tsx e2e/origen.ts                        (en otra terminal)
//
// Sale con código 1 si alguna acción responde otra cosa o si la base cambió. Las acciones salen de la
// misma tabla que la prueba de frontera (`src/routes/admin/route-table.ts`).
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { ADMIN_ROUTES, type SeedIds } from '../src/routes/admin/route-table.js';
import { clearLocalRateLimit } from './demo-data.js';
import { E2E_AVAILABLE, seedGithubConnectionWithError } from './github-data.js';

const PREVIEW_URL = 'http://localhost:4173';
/** En `preview` el portal se reconoce por `paths.origin`, el de producción (vite.config.ts). */
const OWN_ORIGIN = 'https://avances.astel.mx';
const OTHER_ORIGIN = 'https://otro-sitio.example';
const ADMIN_EMAIL = 'admin@example.com';

const PORTAL_DIR = fileURLToPath(new URL('..', import.meta.url));
const EMAIL_DIR = fileURLToPath(new URL('../.wrangler/tmp/email/', import.meta.url));

/** Todo lo que una acción de administración puede tocar. */
const TABLES = [
	'clients',
	'projects',
	'user',
	'project_members',
	'ingest_tokens',
	'spec_states',
	'github_installations',
	'github_repositories',
	'github_connections',
	'project_notifications',
	'notification_optouts',
	'notification_global_optouts',
	'notification_runs',
	'notification_deliveries',
	'rate_limit'
];

function pnpm(args: string[]): string {
	return execFileSync('pnpm', args, {
		cwd: PORTAL_DIR,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	});
}

/** SQL contra la D1 local, la misma que usa `preview`. */
function sql(command: string): { results: unknown[] }[] {
	const out = pnpm([
		'exec',
		'wrangler',
		'd1',
		'execute',
		'DB',
		'--local',
		'--json',
		'--command',
		command
	]);
	return JSON.parse(out.slice(out.indexOf('['))) as { results: unknown[] }[];
}

const databaseState = (): string =>
	JSON.stringify(
		sql(TABLES.map((table) => `SELECT * FROM "${table}";`).join(' ')).map((r) => r.results)
	);

function textEmails(): string[] {
	try {
		return readdirSync(EMAIL_DIR, { recursive: true, encoding: 'utf8' })
			.filter((file) => /(^|\/)email-text\/[^/]+$/.test(file))
			.map((file) => `${EMAIL_DIR}${file}`);
	} catch {
		return []; // Todavía no se ha enviado ningún correo.
	}
}

interface PostOptions {
	origin: string;
	cookie?: string;
}

function post(
	path: string,
	fields: Record<string, string>,
	{ origin, cookie }: PostOptions
): Promise<Response> {
	return fetch(`${PREVIEW_URL}${path}`, {
		method: 'POST',
		redirect: 'manual',
		headers: {
			accept: 'application/json',
			'content-type': 'application/x-www-form-urlencoded',
			origin,
			...(cookie ? { cookie } : {})
		},
		body: new URLSearchParams(fields).toString(),
		signal: AbortSignal.timeout(30_000)
	});
}

/** Entra con el código del correo simulado y devuelve la cabecera `Cookie` de la sesión. */
async function adminCookie(): Promise<string> {
	clearLocalRateLimit();
	const previous = new Set(textEmails());
	await post('/login?/solicitar', { email: ADMIN_EMAIL }, { origin: OWN_ORIGIN });

	const deadline = Date.now() + 30_000;
	let code: string | undefined;
	while (!code && Date.now() < deadline) {
		for (const file of textEmails()) {
			if (!previous.has(file)) code ??= /^\d{6}$/m.exec(readFileSync(file, 'utf8'))?.[0];
		}
		if (!code) await sleep(200);
	}
	if (!code) throw new Error(`No llegó el correo con el código a ${EMAIL_DIR}`);

	const response = await post(
		'/login?/verificar',
		{ email: ADMIN_EMAIL, code },
		{ origin: OWN_ORIGIN }
	);
	const cookie = response.headers
		.getSetCookie()
		.map((line) => line.split(';')[0])
		.join('; ');
	if (!cookie) throw new Error(`No se pudo iniciar sesión (${response.status}).`);
	return cookie;
}

/**
 * Un proyecto propio de esta corrida con una persona, una llave, un avance y un repo conectado: cada
 * acción tiene sobre qué actuar si no se la frenara.
 */
function seed(runId: number): { slug: string; ids: SeedIds } {
	const slug = `origen-${runId}`;
	const projectId = `e2e-${slug}`;
	const ids: SeedIds = {
		member: 'cliente@example.com',
		tokenId: `e2e-llave-${runId}`,
		specId: '001-base',
		repoId: String(E2E_AVAILABLE[0].id),
		clientSlug: 'ejemplo'
	};
	pnpm(['db:seed:local']);
	sql(
		[
			`INSERT INTO projects (id, client_id, slug, name, status, created_at) SELECT '${projectId}', id, '${slug}', 'Origen ${runId}', 'active', ${runId} FROM clients WHERE slug = '${ids.clientSlug}';`,
			`INSERT INTO project_members (project_id, user_id, created_at) SELECT '${projectId}', id, ${runId} FROM user WHERE email = '${ids.member}';`,
			`INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at) VALUES ('${ids.tokenId}', '${projectId}', 'hash-${runId}', 'avn_e2', ${runId});`,
			`INSERT INTO spec_states (project_id, spec_id, status, tasks_total, tasks_done, updated_at) VALUES ('${projectId}', '${ids.specId}', 'done', 1, 1, ${runId});`
		].join(' ')
	);
	seedGithubConnectionWithError(slug, runId);
	return { slug, ids };
}

async function main(): Promise<void> {
	try {
		await fetch(`${PREVIEW_URL}/login`, { signal: AbortSignal.timeout(30_000) });
	} catch (cause) {
		throw new Error(`No responde ${PREVIEW_URL}: levanta pnpm preview (ver la cabecera).`, {
			cause
		});
	}
	const { slug, ids } = seed(Date.now());
	const cookie = await adminCookie();
	const path = (route: string, action: string) => `${route.replace('[slug]', slug)}?/${action}`;

	// La sesión sirve: sin ella, un 403 o la falta de cambios no dirían nada.
	const admin = await fetch(`${PREVIEW_URL}/admin/proyectos/${slug}`, {
		headers: { cookie },
		redirect: 'manual'
	});
	if (admin.status !== 200) throw new Error(`La sesión no entra a /admin (${admin.status}).`);

	const before = databaseState();
	const emails = textEmails().length;
	const failures: string[] = [];
	let total = 0;
	for (const { route, actions } of ADMIN_ROUTES) {
		for (const action of actions) {
			total += 1;
			const response = await post(
				path(route, action.name),
				{ ...action.fields(ids), confirmar: 'si' },
				{ origin: OTHER_ORIGIN, cookie }
			);
			console.log(`${response.status} ${path(route, action.name)}`);
			if (response.status !== 403) {
				failures.push(`${path(route, action.name)} respondió ${response.status}, no 403`);
			}
		}
	}

	// Acciones nuevas fuera de `/admin` (spec 013, T023): `/correos` y `/baja/[token]` siguen protegidas por CSRF.
	const extraActions: { url: string; fields: Record<string, string>; withCookie: boolean }[] = [
		{ url: '/correos?/dejar', fields: { proyecto: slug }, withCookie: true },
		{ url: '/correos?/volver', fields: { proyecto: slug }, withCookie: true },
		{ url: '/correos?/volver-todos', fields: {}, withCookie: true },
		{ url: '/baja/token-origen-e2e?/proyecto', fields: {}, withCookie: false },
		{ url: '/baja/token-origen-e2e?/todos', fields: {}, withCookie: false }
	];
	for (const extra of extraActions) {
		total += 1;
		const response = await post(extra.url, extra.fields, {
			origin: OTHER_ORIGIN,
			...(extra.withCookie ? { cookie } : {})
		});
		console.log(`${response.status} ${extra.url}`);
		if (response.status !== 403) {
			failures.push(`${extra.url} respondió ${response.status}, no 403`);
		}
	}
	if (databaseState() !== before) failures.push('la base cambió');
	if (textEmails().length !== emails) failures.push('se envió un correo');

	// Control: la misma petición desde el origen propio sí actúa, así que el 403 es por el origen y la
	// comparación de la base mira donde debe.
	const control = await post(
		path('/admin/proyectos/[slug]/ajustes', 'renombrarProyecto'),
		{ name: `Control ${slug}` },
		{ origin: OWN_ORIGIN, cookie }
	);
	if (control.status !== 200 || databaseState() === before) {
		failures.push(`el control desde el origen propio no actuó (${control.status})`);
	}

	if (failures.length > 0) {
		console.error(`\nFallos:\n- ${failures.join('\n- ')}`);
		process.exit(1);
	}
	console.log(
		`\n${total} acciones desde ${OTHER_ORIGIN}: todas 403, sin cambios en la base ni correos. Control desde el origen propio: 200.`
	);
}

await main();
