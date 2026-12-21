// Pasos 2, 3 y final del alta guiada: `/admin/nuevo/[slug]` (spec 012, T027; contracts/rutas.md).
import { displayNameSchema, projectSlugSchema, slugFromName } from '@avances/core';
import { error, fail, redirect } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { m } from '#lib/paraglide/messages.js';
import { generarToken } from '#lib/server/admin/actions/keys.js';
import {
	actualizarRepos,
	createConnectRepoAction,
	releerRepo
} from '#lib/server/admin/actions/repo.js';
import { loadProjectFacts } from '#lib/server/admin/facts.js';
import { inviteFromPage, listMembers } from '#lib/server/admin/members.js';
import { changeProjectSlug, UNTOUCHED } from '#lib/server/admin/onboarding.js';
import {
	adminAction,
	adminDeps,
	readFields,
	type AdminActionFailure,
	type AdminActionSuccess
} from '#lib/server/admin/page.js';
import { currentStep, doneSteps } from '#lib/server/admin/steps.js';
import { listTokens } from '#lib/server/admin/tokens.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import { isValidProjectSlug } from '#lib/server/auth/normalize.js';
import { projects } from '#lib/server/db/schema.js';
import { loadGithubSection } from '#lib/server/github/section.js';
import { parseStoredConfig } from '#lib/server/ingest/plan.js';
import {
	disableNotifications,
	enableNotifications,
	loadNotificationSettings
} from '#lib/server/notifications/settings.js';
import { getGithubDeps } from '#lib/server/platform.js';
import { findProjectAccess } from '#lib/server/projects.js';
import type { Actions, PageServerLoad } from './$types.js';

export const csr = false;

export const load: PageServerLoad = async (event) => {
	// Primera línea obligatoria (R2).
	const admin = requireAdmin(event);
	const { slug } = event.params;
	if (!isValidProjectSlug(slug)) {
		error(404, 'Not found');
	}

	const deps = adminDeps();
	const project = await findProjectAccess(deps.db, admin, slug);
	if (!project) {
		error(404, 'Not found');
	}

	const now = deps.now();
	const [factsList, github, tokens, members, untouchedRows, configRows, notificationSettings] =
		await Promise.all([
			loadProjectFacts(deps.db, now, { projectId: project.id }),
			loadGithubSection(getGithubDeps(), project.id, project.slug),
			listTokens(deps, slug),
			listMembers(deps, slug),
			deps.db
				.select({ id: projects.id })
				.from(projects)
				.where(and(eq(projects.id, project.id), UNTOUCHED))
				.limit(1),
			deps.db
				.select({ configJson: projects.configJson })
				.from(projects)
				.where(eq(projects.id, project.id))
				.limit(1),
			loadNotificationSettings(deps.db, project.id)
		]);

	const parsedConfig = parseStoredConfig(configRows[0]?.configJson ?? null);
	const partsCount = parsedConfig
		? parsedConfig.etapas.reduce((sum, etapa) => sum + etapa.specs.length, 0)
		: 0;

	const facts = factsList[0];
	if (!facts) {
		error(404, 'Not found');
	}

	const done = doneSteps(facts);
	const requested = event.url.searchParams.get('paso');
	const step = currentStep(facts, requested);

	const resumed = event.url.searchParams.get('retomado') === '1';
	const rawIgnored = event.url.searchParams.get('direccion');
	const ignoredSlug =
		rawIgnored && projectSlugSchema.safeParse(rawIgnored).success && rawIgnored !== project.slug
			? rawIgnored
			: null;

	const originPrefix = `${deps.origin.replace(/^https?:\/\//, '').replace(/\/$/, '')}/p/`;

	return {
		project: {
			id: project.id,
			slug: project.slug,
			name: project.name,
			clientName: project.clientName
		},
		originPrefix,
		slugFromProjectName: slugFromName(project.name) === project.slug,
		canChangeSlug: untouchedRows.length > 0,
		step,
		done,
		resumed,
		ignoredSlug,
		hasProgress: facts.progress !== null,
		partsCount,
		activeKeysCount: facts.activeKeys.count,
		github,
		tokens,
		members: members.map((member) => ({
			email: member.email,
			verified: member.verified,
			isAdmin: member.isAdmin
		})),
		notificationsEnabled: notificationSettings.enabled,
		now
	};
};

export const actions: Actions = {
	corregir: adminAction('corregir', async (event, { deps, setValues, setProject }) => {
		const form = await event.request.formData();
		const fields = readFields(form, ['projectId', 'name', 'slug'] as const);
		setValues({ name: fields.name, slug: fields.slug });

		const parsedName = displayNameSchema.safeParse(fields.name);
		if (!parsedName.success) {
			return fail(400, {
				action: 'corregir',
				ok: false,
				message: m.admin_field_name(),
				errors: { name: m.admin_field_name() },
				values: { name: fields.name, slug: fields.slug }
			} satisfies AdminActionFailure);
		}

		const res = await changeProjectSlug(deps, event.params.slug ?? '', {
			slug: fields.slug.trim(),
			name: parsedName.data,
			projectId: fields.projectId.trim() || undefined
		});
		setProject(res.slug);
		redirect(303, `/admin/nuevo/${res.slug}`);
	}),
	conectarRepo: createConnectRepoAction({
		redirectOnCleanRead: (slug) => `/admin/nuevo/${slug}?paso=cliente`
	}),
	actualizarRepos,
	releerRepo,
	generarToken,
	invitar: adminAction('invitar', async (event, { admin, deps, setValues }) => {
		const form = await event.request.formData();
		const fields = readFields(form, ['email'] as const);
		const step3Emails = form.get('correosPresente') === '1';
		setValues(
			step3Emails
				? { ...fields, mandarCorreos: form.get('mandarCorreos') === '1' ? '1' : '0' }
				: fields
		);

		const slug = event.params.slug ?? '';
		const res = await inviteFromPage(deps, admin.id, slug, fields.email);

		// Paso 3 incluye la casilla «Mandar correos de avance» (contracts/rutas.md, T022).
		if (step3Emails) {
			const project = await findProjectAccess(deps.db, admin, slug);
			if (project) {
				const wantEnabled = form.get('mandarCorreos') === '1';
				const current = await loadNotificationSettings(deps.db, project.id);
				if (wantEnabled && !current.enabled) {
					await enableNotifications(deps.db, project.id, {
						changedBy: admin.id,
						now: deps.now()
					});
				} else if (!wantEnabled && current.enabled) {
					await disableNotifications(deps.db, project.id, {
						changedBy: admin.id,
						now: deps.now()
					});
				}
			}
		}

		if (!res.membershipCreated) {
			return {
				action: 'invitar',
				ok: true,
				message: m.admin_invite_already_member({ email: res.email })
			} satisfies AdminActionSuccess;
		}

		if (res.notified) {
			return {
				action: 'invitar',
				ok: true,
				alert: false,
				message: m.admin_invite_ok({ email: res.email })
			} satisfies AdminActionSuccess;
		}

		return {
			action: 'invitar',
			ok: true,
			alert: true,
			message: m.admin_invite_notify_failed({ email: res.email, origin: deps.origin })
		} satisfies AdminActionSuccess;
	})
};
