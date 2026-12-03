# Boxik

Las instrucciones del proyecto están en AGENTS.md y valen completas para Claude:

@AGENTS.md

## Solo para Claude Code

- Antes de afirmar que algo está terminado, verificalo en el código o con una prueba. Los informes de `docs/phases/` son históricos, no evidencia del estado actual.
- Antes de usar Docker o `supabase`, confirmá el `project_id` de la carpeta actual: en la misma máquina corren stacks de otros proyectos.
- Para revisar permisos o políticas vigentes, consultá la base local (`pg_policies`, `role_permissions`) antes que la documentación.
