# Feature Specification: Nombre (Underway) y licencia del software

**Feature Branch**: `010-nombre-licencia`

**Created**: 2026-12-19

**Status**: Draft

**Input**: "Dar al software su nombre, Underway, y una licencia, para poder publicarlo después como open
source. El cliente sigue viendo 'Avances · Astel'. El CLI pasa a ser `underway`. El repo pasará a
llamarse `dvlprlat/underway`; lo renombra el dueño."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Quien llega al repo entiende qué es y qué puede hacer con él (Priority: P1)

Un desarrollador abre el repo y en la primera página lee que se llama Underway, qué problema resuelve,
para quién es, cómo montar su propia instancia y bajo qué licencia puede usarlo.

**Why this priority**: sin nombre, presentación ni licencia no se puede publicar; es el objetivo del spec.

**Independent Test**: abrir el repo sin contexto previo y responder, solo con la página inicial y sus
enlaces: qué es, para quién, qué necesito para montarlo y si puedo usarlo.

**Acceptance Scenarios**:

1. **Given** la raíz del repo, **When** alguien la abre, **Then** encuentra una presentación con el nombre
   Underway y un archivo de licencia MIT con su titular.
2. **Given** la presentación, **When** quiere montar una instancia, **Then** encuentra la lista completa de
   lo que debe cambiar (incluida la marca que ven sus clientes) y enlaces a las guías que ya existen.

---

### User Story 2 - El CLI se presenta como `underway` sin romper lo que ya funciona (Priority: P1)

Quien administra el portal o adopta el método con token ve `underway` en la ayuda del CLI. Los repos que
ya copiaron el CLI no cambian nada y siguen reportando su avance.

**Why this priority**: es la parte que podría romper a proyectos en marcha.

**Independent Test**: pedir la ayuda del CLI y ver `underway`; enviar avance con la copia anterior del CLI
y recibir la misma respuesta que antes.

**Acceptance Scenarios**:

1. **Given** el CLI nuevo, **When** se corre sin comando, **Then** la ayuda nombra `underway`.
2. **Given** un repo con la copia anterior del CLI, su workflow, `AVANCES_TOKEN` y `AVANCES_URL`, **When**
   hace push, **Then** el avance llega igual que antes, sin tocar ese repo.
3. **Given** ese mismo repo, **When** reemplaza su copia del CLI por la nueva en la misma ruta, **Then**
   funciona sin cambiar el workflow ni los secretos.

---

### User Story 3 - El dueño renombra el repo sin sorpresas (Priority: P2)

El dueño sigue una lista de pasos en orden, con la comprobación de cada uno, y al final el repo se llama
`dvlprlat/underway` y los despliegues siguen funcionando.

**Why this priority**: lo hace una sola vez y después del merge, pero un descuido cortaría los despliegues.

**Independent Test**: seguir la lista y completar cada comprobación.

**Acceptance Scenarios**:

1. **Given** el spec integrado, **When** el dueño sigue la lista, **Then** un cambio en `main` se despliega
   desde el repo renombrado.
2. **Given** que los despliegues no siguen solos tras renombrar, **When** llega a ese paso, **Then** la
   lista dice cómo reconectar y con qué valores.

### Edge Cases

- El cliente entra al portal o recibe un correo: sigue viendo "Avances · Astel"; "Underway" no aparece.
- Un error del portal lo lee un repo con la copia anterior del CLI: el mensaje le sirve igual.
- El CLI copiado a otro repo viaja solo, sin el archivo de licencia: los avisos de licencia van dentro.
- Documentos históricos (specs, handoffs, bitácora) dicen "avances" y el nombre viejo del repo: se quedan así.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El repo MUST tener en la raíz la licencia MIT, con la línea
  "Copyright (c) 2026 Mauricio Victoria".
- **FR-002**: El repo MUST tener en la raíz una presentación en español: qué es, para quién, cómo funciona,
  cómo probarlo en local, cómo montar una instancia, enlaces a las guías existentes y licencia.
- **FR-003**: La guía de instancia MUST listar todos los valores propios de Astel que otra persona debe
  cambiar, incluidos la marca y la dirección del portal en los repos que reportan con token.
- **FR-012**: La plantilla de workflow para repos nuevos MUST traer escrita la dirección del portal, con la
  indicación de cambiarla, para que el avance de otra instancia no llegue por descuido al portal de Astel.
- **FR-004**: El CLI MUST llamarse `underway` en su ayuda, sus mensajes y su cabecera, con versión nueva.
- **FR-005**: Los comandos, opciones, variables `AVANCES_*`, códigos de salida, formato de envío y
  `.avances.yml` MUST NOT cambiar.
- **FR-006**: Los repos que ya usan el método con token MUST seguir funcionando sin tocarlos, y poder
  actualizar su copia del CLI sin cambiar workflow ni secretos.
- **FR-007**: El archivo del CLI que se copia a otros repos MUST incluir su aviso de licencia y los de las
  librerías de terceros que contiene.
- **FR-008**: Las pantallas y los correos MUST seguir mostrando "Avances · Astel" (T33).
- **FR-009**: Los documentos vigentes (instrucciones para agentes, constitución, especificación técnica y
  guías) MUST usar el nombre Underway donde hablan del software. Specs, handoffs y bitácora ya escritos
  MUST NOT reescribirse.
- **FR-010**: El dueño MUST tener una lista ordenada para renombrar el repo, con cómo verificar cada paso y
  qué hacer si falla.
- **FR-011**: El dominio, el Worker, la base de datos, los bindings y los datos de producción MUST NOT cambiar.

## Success Criteria *(mandatory)*

- **SC-001**: Una persona ajena al proyecto responde en menos de 5 minutos, solo con la página inicial del
  repo, qué es, para quién, qué necesita para montarlo y bajo qué licencia.
- **SC-002**: 0 repos existentes necesitan cambios; un envío con la copia anterior del CLI se acepta.
- **SC-003**: 0 cambios de texto en las pantallas del cliente y en los correos.
- **SC-004**: El primer cambio integrado tras renombrar el repo llega a producción.

## Clarifications

### Session 2026-12-19

- Q: ¿A nombre de quién va el copyright en el archivo LICENSE? → A: Mauricio Victoria (persona, no la marca).

## Assumptions

- La presentación va en español: es el único idioma del proyecto (el segundo idioma queda fuera).
- El renombrado del repo ocurre después del merge de este spec.
- La marca se sigue cambiando editando textos; hacerla configurable no es parte de este spec.

## Out of Scope

Hacer público el repo y revisar su historial, publicar en npm, logotipo, dominio nuevo, segundo idioma.
