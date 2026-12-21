# Política de seguridad

> Read in English: [SECURITY.md](SECURITY.md)

## Reportar una vulnerabilidad

**No abras un issue ni un pull request público** con los detalles de una vulnerabilidad.

Usa el reporte privado de GitHub:

1. Entra a la pestaña **Security** de este repo.
2. Pulsa **Report a vulnerability**.
3. Describe qué encontraste, cómo reproducirlo y qué impacto crees que tiene. Si puedes, indica en qué
   versión o commit lo viste.

Puedes escribir en español o en inglés. Solo tú y quien mantiene el proyecto ven el reporte. Si el botón no aparece, abre un issue **sin
detalles** que diga que quieres reportar algo de seguridad, y se te indicará otro camino.

Underway lo mantiene una sola persona, así que no hay plazos garantizados de respuesta; el reporte se
revisa en cuanto se pueda. Cuando haya arreglo, se publica en una nueva versión.

## Qué versión recibe arreglos

Solo la **última versión publicada** en este repo (la rama `main`). Las versiones anteriores no reciben
arreglos: actualiza copiando la versión nueva.

## Qué cuenta

Lo que ayuda a proteger a los clientes de quien monta una instancia, por ejemplo:

- Entrar a un proyecto ajeno, o ver o guardar texto de tareas que el portal debería descartar.
- Saltarse el registro cerrado (recibir un código sin ser invitado) o la autenticación del admin.
- Que un token de ingesta o un repo conectado escriba en un proyecto que no es suyo.
- Filtrar secretos (llaves, tokens) o datos de un cliente.

Esto aplica al código de este repo, no a la instancia de ningún tercero.
