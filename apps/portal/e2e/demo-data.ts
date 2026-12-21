// Datos de ejemplo del proyecto `demo` en la D1 local (research R7, FR-022). Los usan
// `pnpm demo:local` (revisión a mano) y la prueba de navegador. Repetible. Solo toca la base local.
//
// Necesita el portal levantado en 5174 (`pnpm dev --port 5174 --strictPort`), porque el avance entra
// por `/api/ingest` con el CLI, igual que desde el repo de un cliente.
//
// Se envían dos versiones del repo: cómo estaba "antes" y cómo está ahora. De esa diferencia salen
// los avisos de fecha ajustada y de tareas agregadas y quitadas, con fecha de hoy (006, R11).
import { addDays } from '@avances/core';
import { execFileSync } from 'node:child_process';
import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calendarDay } from '../src/lib/calendar.js';
import { d, DEMO_LANG } from './demo-language.js';
import { seedGithubInstallation } from './github-data.js';
import { seedHistoryData } from './history-data.js';

/** Puerto de 004 (acuerdo C4 con 005). */
export const DEMO_URL = 'http://localhost:5174';

const PORTAL_DIR = fileURLToPath(new URL('..', import.meta.url));
/** Con `--idioma en`, el repo de ejemplo con contenido en inglés (spec 014, T017). */
const FIXTURE_SUFFIX = DEMO_LANG === 'en' ? '-en' : '';
const FIXTURE_DIR = path.join(PORTAL_DIR, 'e2e', 'fixtures', `demo-repo${FIXTURE_SUFFIX}`);
/** Solo los archivos que eran distintos: se copian encima de `demo-repo/`. */
const BEFORE_DIR = path.join(PORTAL_DIR, 'e2e', 'fixtures', `demo-repo-antes${FIXTURE_SUFFIX}`);
const CLI = path.join(PORTAL_DIR, '..', '..', 'templates', 'avances.mjs');
const DEMO_TOKEN_FILE = path.join(PORTAL_DIR, '.wrangler', 'tmp', 'demo-ingest-token');

/** `NodeJS.ProcessEnv` aquí exige además los bindings del Worker (worker-configuration.d.ts). */
type Env = Record<string, string | undefined>;

function run(
	command: string,
	args: string[],
	{ cwd = PORTAL_DIR, env = process.env }: { cwd?: string; env?: Env } = {}
): string {
	return execFileSync(command, args, {
		cwd,
		env: env as NodeJS.ProcessEnv,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	});
}

async function assertServerUp(): Promise<void> {
	try {
		await fetch(`${DEMO_URL}/login`, { signal: AbortSignal.timeout(30_000) });
	} catch (cause) {
		throw new Error(
			`El portal no responde en ${DEMO_URL}: levanta pnpm dev --port 5174 --strictPort`,
			{ cause }
		);
	}
}

/** SQL contra la D1 local. */
function executeLocal(sql: string): void {
	run('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'DB', '--local', '--command', sql]);
}

/**
 * Copia el repo de ejemplo (con `overlay` encima, si se pide) a un directorio temporal, lo vuelve un
 * repo de git y envía todo.
 */
function pushFixture(token: string, overlay?: string): string {
	// Sin variables de GitHub Actions, de git ni de otro portal: el envío sale solo de esta copia.
	const env = Object.fromEntries(
		Object.entries(process.env).filter(([name]) => !/^(GITHUB|GIT|AVANCES)_/.test(name))
	);
	const dir = mkdtempSync(path.join(tmpdir(), 'avances-demo-'));
	try {
		cpSync(FIXTURE_DIR, dir, { recursive: true });
		if (overlay) cpSync(overlay, dir, { recursive: true });
		const git = (...args: string[]) =>
			run(
				'git',
				[
					...['-c', 'user.name=demo', '-c', 'user.email=demo@example.com'],
					...['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'],
					...args
				],
				{ cwd: dir, env }
			);
		git('init', '--quiet', '--initial-branch=main');
		git('add', '--all');
		git('commit', '--quiet', '--message', 'Datos de ejemplo');
		return run(process.execPath, [CLI, 'push', '--all'], {
			cwd: dir,
			env: { ...env, AVANCES_URL: DEMO_URL, AVANCES_TOKEN: token }
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

export async function loadDemoData(options: { ayer?: boolean } = {}): Promise<void> {
	await assertServerUp();
	run('pnpm', ['db:migrate:local'], { env: { ...process.env, CI: '1' } });
	// El seed revoca el token anterior y emite uno nuevo en cada corrida.
	const seed = run('pnpm', ['db:seed:local']);
	const token = /Token de ingesta de demo: (\S+)/.exec(seed)?.[1];
	if (!token) throw new Error('El seed no imprimió el token de ingesta de demo.');
	mkdirSync(path.dirname(DEMO_TOKEN_FILE), { recursive: true });
	writeFileSync(DEMO_TOKEN_FILE, token, 'utf8');
	// El seed (compartido con las pruebas, que lo esperan en español) no pisa lo que ya existe: si una corrida
	// anterior fue en otro idioma, los nombres se quedarían en ese. `d()` es la identidad en español.
	executeLocal(
		[
			`UPDATE user SET name = ${q(d('Admin de ejemplo'))} WHERE email = 'admin@example.com'`,
			`UPDATE user SET name = ${q(d('Cliente de ejemplo'))} WHERE email = 'cliente@example.com'`,
			`UPDATE clients SET name = ${q(d('Cliente de ejemplo'))} WHERE slug = 'ejemplo'`,
			`UPDATE projects SET name = ${q(d('Proyecto demo'))} WHERE slug = 'demo'`
		].join('; ')
	);
	// El tope de 3 códigos por hora por correo (T30) haría fallar la cuarta entrada seguida.
	executeLocal("DELETE FROM rate_limit WHERE key LIKE 'avances:%'");
	pushFixture(token, BEFORE_DIR);
	if (options.ayer) {
		// Con los correos de `demo` ya encendidos, la línea base es cómo estaba "antes" y está fechada
		// anteayer: así la corrida de la tarea ve avance real entre la línea base y "ahora" (013, T027).
		setDemoBaselineToBefore();
	}
	// Los eventos de ese primer envío (y los de corridas anteriores) sobran: así cada corrida deja
	// exactamente los avisos de pasar de "antes" a "ahora".
	executeLocal(
		"DELETE FROM events WHERE project_id IN (SELECT id FROM projects WHERE slug = 'demo')"
	);
	console.log(pushFixture(token).trim());
	// Historial de semanas pasadas para `demo`, proyecto `demo-largo` y usuario `varios@example.com` (spec 011).
	seedHistoryData();
	// Repos disponibles para la sección "Repositorio de GitHub" (spec 009); `demo` no se conecta.
	seedGithubInstallation();
	// Proyectos de muestra para el inicio de administración: 6 avisos, 1 al corriente y 1 terminado (spec 012, T032).
	seedAdminHomeData();
	if (options.ayer) {
		backdateDemoProjectDaysToYesterday();
	}
}

/**
 * Fecha como de ayer las filas de hoy de `project_days` del proyecto `demo` (spec 013, T014),
 * para poder disparar el cron local sobre el avance recién enviado (quickstart §3).
 */
export function backdateDemoProjectDaysToYesterday(now: Date = new Date()): void {
	const today = calendarDay(now);
	const yesterday = addDays(today, -1);
	const stmts = [
		`DELETE FROM project_days WHERE project_id IN (SELECT id FROM projects WHERE slug = 'demo') AND day = ${q(yesterday)};`,
		`UPDATE project_days SET day = ${q(yesterday)} WHERE project_id IN (SELECT id FROM projects WHERE slug = 'demo') AND day = ${q(today)};`
	];
	executeLocal(stmts.join(' '));
}

/**
 * Si los correos de `demo` están encendidos, toma como línea base el estado recién enviado ("antes"),
 * fechado anteayer, y borra las corridas y envíos de `demo` para poder disparar la tarea otra vez.
 * Sin correos encendidos no hace nada. Solo se usa con `--ayer` (quickstart §3).
 */
function setDemoBaselineToBefore(now: Date = new Date()): void {
	const today = calendarDay(now);
	const dayBeforeYesterday = addDays(today, -2);
	const demo = "(SELECT id FROM projects WHERE slug = 'demo')";
	executeLocal(
		[
			`UPDATE project_notifications SET baseline_json = (SELECT stages_json FROM project_days WHERE project_id = ${demo} AND day = ${q(today)}), baseline_status = 'active', baseline_day = ${q(dayBeforeYesterday)}, baseline_skip_json = NULL, baseline_at = ${now.getTime()} WHERE project_id = ${demo} AND enabled = 1 AND EXISTS (SELECT 1 FROM project_days WHERE project_id = ${demo} AND day = ${q(today)});`,
			`DELETE FROM notification_runs WHERE project_id = ${demo};`,
			`DELETE FROM notification_deliveries WHERE project_id = ${demo};`
		].join(' ')
	);
}

const ADMIN_DEMO_SLUGS = [
	'aviso-sin-permiso',
	'aviso-lectura',
	'aviso-sin-fuente',
	'aviso-sin-avance',
	'aviso-sin-personas',
	'aviso-no-entra',
	'al-corriente',
	'proyecto-cerrado'
] as const;

const q = (value: string) => `'${value.replaceAll("'", "''")}'`;

function sampleConfigJson(slug: string, specTitle = d('Funcionalidad principal')): string {
	return JSON.stringify({
		proyecto: slug,
		etapas: [
			{
				nombre: d('Primera etapa'),
				specs: [{ id: '001-base', titulo: specTitle, tecnico: false, detalle: true }]
			}
		],
		pendientes_cliente: []
	});
}

function seedAdminHomeData(): void {
	const now = Date.now();
	const day = 86_400_000;
	const slugList = ADMIN_DEMO_SLUGS.map(q).join(', ');
	const disposableProjects = `slug IN (${slugList}) OR slug LIKE 'e2e-proy-%' OR slug LIKE 'proyecto-alta-%' OR slug LIKE 'origen-%'`;
	const stmts: string[] = [
		// Limpia corridas previas de estos proyectos y de corridas E2E/origen pasadas (sin tocar `demo` ni `demo-largo`).
		`DELETE FROM events WHERE project_id IN (SELECT id FROM projects WHERE ${disposableProjects});`,
		`DELETE FROM github_connections WHERE project_id IN (SELECT id FROM projects WHERE ${disposableProjects});`,
		`DELETE FROM ingest_tokens WHERE project_id IN (SELECT id FROM projects WHERE ${disposableProjects});`,
		`DELETE FROM project_members WHERE project_id IN (SELECT id FROM projects WHERE ${disposableProjects});`,
		`DELETE FROM spec_states WHERE project_id IN (SELECT id FROM projects WHERE ${disposableProjects});`,
		`DELETE FROM projects WHERE ${disposableProjects};`,
		`DELETE FROM clients WHERE slug LIKE 'cliente-e2e-%' OR slug LIKE 'cliente-alta-%' OR slug LIKE 'e2e-cli-%' OR slug LIKE 'cliente-sin-js%' OR name = 'Cliente Sin JS';`,
		`DELETE FROM github_repositories WHERE id IN (995001, 995002) OR full_name LIKE 'acme-e2e/repo-%';`,
		// Conserva a lo sumo 1 llave revocada en `demo` para evitar acumulación de corridas repetidas.
		`DELETE FROM ingest_tokens WHERE project_id IN (SELECT id FROM projects WHERE slug = 'demo') AND revoked_at IS NOT NULL AND id NOT IN (SELECT id FROM ingest_tokens WHERE project_id IN (SELECT id FROM projects WHERE slug = 'demo') AND revoked_at IS NOT NULL ORDER BY revoked_at DESC LIMIT 1);`,
		// Clientes (INSERT OR IGNORE evita borrar filas referenciadas por corridas previas)
		`INSERT INTO clients (id, slug, name, created_at) VALUES ('cli-clinica', 'clinica-norte', ${q(d('Clínica Norte'))}, ${now - 30 * day}) ON CONFLICT(slug) DO UPDATE SET name = excluded.name;`,
		`INSERT INTO clients (id, slug, name, created_at) VALUES ('cli-estudio', 'estudio-rio', ${q(d('Estudio Río'))}, ${now - 25 * day}) ON CONFLICT(slug) DO UPDATE SET name = excluded.name;`,
		`INSERT INTO clients (id, slug, name, created_at) VALUES ('cli-logistica', 'logistica-sur', ${q(d('Logística Sur'))}, ${now - 20 * day}) ON CONFLICT(slug) DO UPDATE SET name = excluded.name;`,
		`INSERT INTO clients (id, slug, name, created_at) VALUES ('cli-cafe', 'cafe-tres-rios', ${q(d('Café Tres Ríos'))}, ${now - 15 * day}) ON CONFLICT(slug) DO UPDATE SET name = excluded.name;`,
		`INSERT INTO clients (id, slug, name, created_at) VALUES ('cli-refacciones', 'refacciones-sur', ${q(d('Refacciones Sur'))}, ${now - 10 * day}) ON CONFLICT(slug) DO UPDATE SET name = excluded.name;`,
		`INSERT INTO clients (id, slug, name, created_at) VALUES ('cli-hotel', 'hotel-del-rio', ${q(d('Hotel del Río'))}, ${now - 5 * day}) ON CONFLICT(slug) DO UPDATE SET name = excluded.name;`,
		// Usuarios de muestra
		`INSERT OR IGNORE INTO user (id, name, email, email_verified, is_admin, created_at, updated_at) VALUES ('usr-verificado', '', 'equipo-cliente@example.com', 1, 0, ${now - 20 * day}, ${now - 20 * day});`,
		`UPDATE user SET email_verified = 1 WHERE email = 'equipo-cliente@example.com';`,
		`INSERT OR IGNORE INTO user (id, name, email, email_verified, is_admin, created_at, updated_at) VALUES ('usr-pendiente', '', 'compras-cafe@example.com', 0, 0, ${now - 5 * day}, ${now - 5 * day});`,
		`UPDATE user SET email_verified = 0 WHERE email = 'compras-cafe@example.com';`,
		// Repos para los 2 proyectos conectados con error
		`INSERT OR IGNORE INTO github_repositories (id, installation_id, full_name, available, updated_at) VALUES (995001, 990001, 'clinica-norte/portal-citas', 1, ${now});`,
		`INSERT OR IGNORE INTO github_repositories (id, installation_id, full_name, available, updated_at) VALUES (995002, 990001, 'estudio-rio/sitio-web', 1, ${now});`,

		// 1. no_access
		`INSERT INTO projects (id, client_id, slug, name, status, config_json, config_received_at, created_at) SELECT 'prj-no-access', id, 'aviso-sin-permiso', ${q(d('Portal de citas'))}, 'active', ${q(sampleConfigJson('aviso-sin-permiso'))}, ${now - 3 * day}, ${now - 20 * day} FROM clients WHERE slug = 'clinica-norte';`,
		`INSERT INTO spec_states (project_id, spec_id, status, tasks_total, tasks_done, updated_at) VALUES ('prj-no-access', '001-base', 'in_progress', 100, 62, ${now - 3 * day});`,
		`INSERT INTO project_members (project_id, user_id, created_at) SELECT 'prj-no-access', id, ${now - 15 * day} FROM user WHERE email = 'equipo-cliente@example.com';`,
		`INSERT INTO github_connections (id, project_id, repo_id, owner_id, installation_id, repo_full_name, default_branch, status, needs_full_read, connected_at, last_read_at, last_read_branch, last_read_commit, last_error_code, last_error_at) VALUES ('conn-no-access', 'prj-no-access', 995001, 990000, 990001, 'clinica-norte/portal-citas', 'main', 'no_access', 0, ${now - 15 * day}, ${now - 3 * day}, 'main', 'abc1234', 'no_access', ${now - 2 * day});`,

		// 2. read_failed
		`INSERT INTO projects (id, client_id, slug, name, status, config_json, config_received_at, created_at) SELECT 'prj-read-failed', id, 'aviso-lectura', ${q(d('Sitio corporativo'))}, 'active', ${q(sampleConfigJson('aviso-lectura'))}, ${now - 2 * day}, ${now - 18 * day} FROM clients WHERE slug = 'estudio-rio';`,
		`INSERT INTO spec_states (project_id, spec_id, status, tasks_total, tasks_done, updated_at) VALUES ('prj-read-failed', '001-base', 'in_progress', 20, 9, ${now - 2 * day});`,
		`INSERT INTO project_members (project_id, user_id, created_at) SELECT 'prj-read-failed', id, ${now - 12 * day} FROM user WHERE email = 'equipo-cliente@example.com';`,
		`INSERT INTO github_connections (id, project_id, repo_id, owner_id, installation_id, repo_full_name, default_branch, status, needs_full_read, connected_at, last_read_at, last_read_branch, last_read_commit, last_error_code, last_error_at) VALUES ('conn-read-failed', 'prj-read-failed', 995002, 990000, 990001, 'estudio-rio/sitio-web', 'main', 'active', 1, ${now - 12 * day}, ${now - 2 * day}, 'main', 'def5678', 'config_missing', ${now - day});`,

		// 3. no_source (+ no_people = 2 avisos -> «y 1 aviso más»)
		`INSERT INTO projects (id, client_id, slug, name, status, created_at) SELECT 'prj-no-source', id, 'aviso-sin-fuente', ${q(d('App de entregas'))}, 'active', ${now - 6 * day} FROM clients WHERE slug = 'logistica-sur';`,

		// 4. no_progress
		`INSERT INTO projects (id, client_id, slug, name, status, created_at) SELECT 'prj-no-progress', id, 'aviso-sin-avance', ${q(d('Catálogo mayorista'))}, 'active', ${now - 5 * day} FROM clients WHERE slug = 'logistica-sur';`,
		`INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at) VALUES ('tok-no-progress', 'prj-no-progress', 'hash-no-progress', 'avn_np', ${now - 4 * day});`,
		`INSERT INTO project_members (project_id, user_id, created_at) SELECT 'prj-no-progress', id, ${now - 4 * day} FROM user WHERE email = 'equipo-cliente@example.com';`,

		// 5. no_people
		`INSERT INTO projects (id, client_id, slug, name, status, config_json, config_received_at, created_at) SELECT 'prj-no-people', id, 'aviso-sin-personas', ${q(d('Panel interno'))}, 'active', ${q(sampleConfigJson('aviso-sin-personas'))}, ${now - day}, ${now - 4 * day} FROM clients WHERE slug = 'estudio-rio';`,
		`INSERT INTO spec_states (project_id, spec_id, status, tasks_total, tasks_done, updated_at) VALUES ('prj-no-people', '001-base', 'in_progress', 10, 7, ${now - day});`,
		`INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at) VALUES ('tok-no-people', 'prj-no-people', 'hash-no-people', 'avn_pe', ${now - 4 * day});`,

		// 6. not_entered
		`INSERT INTO projects (id, client_id, slug, name, status, config_json, config_received_at, created_at) SELECT 'prj-not-entered', id, 'aviso-no-entra', ${q(d('Tienda en línea'))}, 'active', ${q(sampleConfigJson('aviso-no-entra'))}, ${now - 3600_000}, ${now - 8 * day} FROM clients WHERE slug = 'cafe-tres-rios';`,
		`INSERT INTO spec_states (project_id, spec_id, status, tasks_total, tasks_done, updated_at) VALUES ('prj-not-entered', '001-base', 'in_progress', 20, 11, ${now - 3600_000});`,
		`INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at) VALUES ('tok-not-entered', 'prj-not-entered', 'hash-not-entered', 'avn_ne', ${now - 8 * day});`,
		`INSERT INTO project_members (project_id, user_id, created_at) SELECT 'prj-not-entered', id, ${now - 5 * day} FROM user WHERE email = 'compras-cafe@example.com';`,

		// Al corriente
		`INSERT INTO projects (id, client_id, slug, name, status, config_json, config_received_at, created_at) SELECT 'prj-al-corriente', id, 'al-corriente', ${q(d('Inventario'))}, 'active', ${q(sampleConfigJson('al-corriente'))}, ${now - 1800_000}, ${now - 10 * day} FROM clients WHERE slug = 'refacciones-sur';`,
		`INSERT INTO spec_states (project_id, spec_id, status, tasks_total, tasks_done, updated_at) VALUES ('prj-al-corriente', '001-base', 'in_progress', 100, 81, ${now - 1800_000});`,
		`INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at) VALUES ('tok-al-corriente', 'prj-al-corriente', 'hash-al-corriente', 'avn_ok', ${now - 10 * day});`,
		`INSERT INTO project_members (project_id, user_id, created_at) SELECT 'prj-al-corriente', id, ${now - 9 * day} FROM user WHERE email = 'equipo-cliente@example.com';`,

		// Terminado
		`INSERT INTO projects (id, client_id, slug, name, status, closed_at, config_json, config_received_at, created_at) SELECT 'prj-cerrado', id, 'proyecto-cerrado', ${q(d('Sitio anterior'))}, 'finished', ${now - 10 * day}, ${q(sampleConfigJson('proyecto-cerrado'))}, ${now - 12 * day}, ${now - 40 * day} FROM clients WHERE slug = 'cafe-tres-rios';`,
		`INSERT INTO spec_states (project_id, spec_id, status, tasks_total, tasks_done, updated_at) VALUES ('prj-cerrado', '001-base', 'done', 12, 12, ${now - 12 * day});`,
		`INSERT INTO project_members (project_id, user_id, created_at) SELECT 'prj-cerrado', id, ${now - 35 * day} FROM user WHERE email = 'equipo-cliente@example.com';`
	];
	executeLocal(stmts.join(' '));
}

/** Limpia los contadores locales de `rate_limit` entre archivos E2E (nunca toca remoto). */
export function clearLocalRateLimit(): void {
	executeLocal("DELETE FROM rate_limit WHERE key LIKE 'avances:%'");
}

/** Borra una cuenta local (y, en cascada, sus membresías), para poder volver a invitarla. */
export function removeLocalUser(email: string): void {
	if (!/^[a-z0-9.+-]+@example\.com$/.test(email)) throw new Error('Solo correos de ejemplo.');
	executeLocal(`DELETE FROM user WHERE email = '${email}'`);
}

/** Reenvía el repo `demo` actual con el CLI (para probar idempotencia SC-006 en E2E). */
export function resendDemoRepo(): string {
	const token = readFileSync(DEMO_TOKEN_FILE, 'utf8').trim();
	return pushFixture(token);
}

const entry = process.argv[1];
if (entry && realpathSync(entry) === fileURLToPath(import.meta.url)) {
	const ayer = process.argv.includes('--ayer');
	await loadDemoData({ ayer });
	console.log(`Datos de ejemplo listos: entra en ${DEMO_URL}/login como cliente@example.com.`);
}
