import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as core from './index.ts';

describe('API pública de @avances/core (contracts/core-api.md)', () => {
	it('exporta todo lo del contrato', () => {
		for (const name of [
			'newId',
			'slugFromName',
			'slugCandidates',
			'avancesConfigSchema',
			'formatIssues',
			'checkCoverage',
			'specEntries',
			'parseTasks',
			'cleanTaskText',
			'cleanPhase',
			'MAX_TASK_TEXT',
			'MAX_PHASE',
			'SPEC_STATUSES',
			'deriveSpecStatus',
			'readSpec',
			'ingestPayloadSchema',
			'SCHEMA_VERSION',
			'specProgress',
			'stageProgress',
			'projectProgress',
			'percentOf',
			'diffSpec',
			'diffStageDates',
			'projectStatusChange',
			'INGEST_TOKEN_PATTERN',
			'createIngestToken',
			'hashIngestToken',
			'ADMIN_ERROR_CODES',
			'DISPLAY_NAME_MAX_LENGTH',
			'PROJECT_STATUS_VALUES',
			'clientSlugSchema',
			'displayNameSchema',
			'projectStatusValueSchema',
			'createClientBodySchema',
			'renameBodySchema',
			'createProjectBodySchema',
			'updateProjectBodySchema',
			'memberBodySchema',
			'emptyBodySchema',
			'parseAvancesYaml',
			'declaredIdsOf',
			'CONFIG_FILE',
			'toPayloadSpec'
		]) {
			expect(core, name).toHaveProperty(name);
		}
		expect(core.MAX_TASK_TEXT).toBe(500);
		expect(core.MAX_PHASE).toBe(300);
		expect(core.SCHEMA_VERSION).toBe(1);
	});

	it('ningún módulo de src/ (salvo pruebas) usa Buffer, process ni node:', () => {
		const dir = new URL('./', import.meta.url);
		const sources = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
		expect(sources.length).toBeGreaterThan(10);
		for (const file of sources) {
			const code = readFileSync(new URL(file, dir), 'utf8');
			expect(code, file).not.toMatch(/\bBuffer\b|\bprocess\.|from 'node:/);
		}
	});
});
