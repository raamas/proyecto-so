-- ============================================================================
-- Se ejecuta UNA sola vez, cuando el volumen de PostgreSQL está vacío.
-- La extensión pg_stat_statements requiere que shared_preload_libraries ya
-- esté configurado en el comando del contenedor (ver docker-compose.yml).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

-- Vista de ayuda para el diagnóstico de consultas (opcional).
COMMENT ON EXTENSION pg_stat_statements IS
  'Estadísticas de ejecución de SQL usadas en el laboratorio de estrés';
