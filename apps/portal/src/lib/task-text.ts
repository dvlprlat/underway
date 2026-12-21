// Texto de una tarea tal como se muestra (spec 014, data-model.md, "Textos guardados que se traducen al
// mostrarse"). La ingesta guarda `EMPTY_TASK_TEXT` ("Tarea técnica") cuando la tarea no trae texto; ese
// es el único texto del portal que llega a la base. Se guarda igual que siempre y se traduce al mostrarse,
// así también el que ya estaba guardado sale en el idioma de la instancia. El resto del texto es contenido
// del repo del cliente y no se toca.
import { EMPTY_TASK_TEXT } from '@avances/core';
import { m } from '#lib/paraglide/messages.js';

export function taskText(text: string): string {
	return text === EMPTY_TASK_TEXT ? m.task_empty_text() : text;
}
